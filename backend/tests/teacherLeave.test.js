const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const { getMyTeacherLeaves, createTeacherLeave, cancelMyTeacherLeave } = require("../src/controllers/teacherLeaveController");
const { getAllLeaves } = require("../src/controllers/leaveController");

function createRes() {
  return {
    statusCode: 200, body: null,
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}

function withDb(handler, fn) {
  const original = db.query;
  const calls = [];
  db.query = (sql, a, b) => {
    const params = typeof a === "function" ? undefined : a;
    const cb = typeof a === "function" ? a : b;
    calls.push({ sql, params });
    handler(sql, params, cb);
  };
  try { fn(calls); } finally { db.query = original; }
}

const req = (body, extra = {}) => ({ teacher: { id: 7 }, user: { id: 70 }, params: { id: "3" }, body, ...extra });
const valid = { type: "Sick leave", from: "2026-12-01", to: "2026-12-03", reason: "Medical appointment" };

test("teacher leave rejects an invalid type, bad dates and an empty reason", () => {
  withDb((s, p, cb) => cb(null, { insertId: 1 }), (calls) => {
    for (const body of [{ ...valid, type: "Holiday" }, { ...valid, from: "2026-13-40" }, { ...valid, to: "2026-11-01" }, { ...valid, reason: "  " }]) {
      const res = createRes();
      createTeacherLeave(req(body), res);
      assert.equal(res.statusCode, 400);
    }
    assert.equal(calls.length, 0);
  });
});

test("a valid teacher leave request is stored against the signed-in teacher", () => {
  withDb((s, p, cb) => cb(null, /status IN/.test(s) ? [] : { insertId: 9 }), (calls) => {
    const res = createRes();
    createTeacherLeave(req(valid), res);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(calls[1].params, [7, "Sick leave", "2026-12-01", "2026-12-03", "Medical appointment"]);
    assert.match(calls[1].sql, /INSERT INTO leave_requests \(teacher_id/);
  });
});

test("teacher leave list and cancel are limited to the teacher's own pending requests", () => {
  withDb((s, p, cb) => cb(null, []), (calls) => {
    const res = createRes();
    getMyTeacherLeaves(req({}), res);
    assert.deepEqual(calls[0].params, [7]);
    const res2 = createRes();
    cancelMyTeacherLeave(req({}), res2);
    assert.equal(res2.statusCode, 404);
    assert.deepEqual(calls[1].params, ["3", 7]);
    assert.match(calls[1].sql, /teacher_id = \? AND status = 'Pending'/);
  });
});

test("admin leave list shows the teacher's name for teacher requests", () => {
  withDb((s, p, cb) => {
    if (/FROM leave_requests/.test(s)) return cb(null, [
      { id: 1, student_id: "GC-1", teacher_id: null, leave_type: "Other", reason: "r", status: "Pending", from_date: "2026-12-01", to_date: "2026-12-01" },
      { id: 2, student_id: null, teacher_id: 7, leave_type: "Other", reason: "r", status: "Pending", from_date: "2026-12-01", to_date: "2026-12-01" },
    ]);
    if (/FROM students/.test(s)) return cb(null, [{ student_id: "GC-1", name: "Student One" }]);
    if (/FROM teachers/.test(s)) return cb(null, [{ id: 7, name: "Teacher Seven" }]);
    cb(null, []);
  }, () => {
    const res = createRes();
    getAllLeaves({}, res);
    assert.equal(res.body[0].studentName, "Student One");
    assert.equal(res.body[0].requesterType, "student");
    assert.equal(res.body[1].studentName, "Teacher Seven");
    assert.equal(res.body[1].requesterType, "teacher");
  });
});

test("migration 024 is additive and idempotent", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "database", "migrations", "024_teacher_leave_requests.sql"), "utf8")
    .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS leave_requests/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS teacher_id/);
  assert.doesNotMatch(sql, /^\s*(DELETE|DROP|TRUNCATE|UPDATE)\b/im);
});