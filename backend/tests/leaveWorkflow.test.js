const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const { createLeave, cancelMyLeave, updateLeaveStatus } = require("../src/controllers/leaveController");
const { createTeacherLeave, cancelMyTeacherLeave } = require("../src/controllers/teacherLeaveController");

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

const valid = { type: "Sick leave", from: "2026-12-01", to: "2026-12-03", reason: "Medical appointment" };
const studentReq = (body = valid) => ({ user: { id: 50, role: "student", studentId: "GC-1" }, params: { id: "4" }, body });
const teacherReq = (body = valid) => ({ teacher: { id: 7 }, user: { id: 70 }, params: { id: "4" }, body });
const adminReq = (body) => ({ user: { id: 1, role: "admin" }, params: { id: "4" }, body });

test("a student request that overlaps a pending or approved request is refused", () => {
  withDb((s, p, cb) => {
    if (/status IN \('Pending', 'Approved'\)/.test(s)) return cb(null, [{ id: 2, status: "Approved", from_date: "2026-12-02", to_date: "2026-12-05" }]);
    cb(null, { insertId: 9 });
  }, (calls) => {
    const res = createRes();
    createLeave(studentReq(), res);
    assert.equal(res.statusCode, 409);
    assert.match(res.body.error, /approved leave from 2026-12-02 to 2026-12-05/);
    assert.deepEqual(calls[0].params, ["GC-1", "2026-12-03", "2026-12-01"]);
    assert.match(calls[0].sql, /student_id = \? AND status IN/);
    assert.equal(calls.some((c) => /INSERT INTO leave_requests/.test(c.sql)), false);
  });
});

test("a student request with no overlap is stored as Pending", () => {
  withDb((s, p, cb) => {
    if (/status IN \('Pending', 'Approved'\)/.test(s)) return cb(null, []);
    cb(null, { insertId: 9 });
  }, (calls) => {
    const res = createRes();
    createLeave(studentReq(), res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.status, "Pending");
    assert.deepEqual(calls[1].params, ["GC-1", "Sick leave", "2026-12-01", "2026-12-03", "Medical appointment"]);
  });
});

test("a teacher request that overlaps is refused", () => {
  withDb((s, p, cb) => {
    if (/status IN \('Pending', 'Approved'\)/.test(s)) return cb(null, [{ id: 3, status: "Pending", from_date: "2026-12-03", to_date: "2026-12-03" }]);
    cb(null, { insertId: 9 });
  }, (calls) => {
    const res = createRes();
    createTeacherLeave(teacherReq(), res);
    assert.equal(res.statusCode, 409);
    assert.match(calls[0].sql, /teacher_id = \? AND status IN/);
    assert.deepEqual(calls[0].params, [7, "2026-12-03", "2026-12-01"]);
  });
});

test("cancelling keeps the request in the history as Cancelled", () => {
  const handler = (s, p, cb) => {
    if (/^SELECT/.test(s.trim())) return cb(null, [{ id: 4, status: "Pending" }]);
    cb(null, { affectedRows: 1 });
  };
  withDb(handler, (calls) => {
    const res = createRes();
    cancelMyLeave(studentReq({}), res);
    assert.equal(res.body.status, "Cancelled");
    assert.match(calls[1].sql, /UPDATE leave_requests SET status = 'Cancelled', cancelled_at = NOW\(\)/);
    assert.deepEqual(calls[1].params, ["4", "GC-1"]);
  });
  withDb(handler, (calls) => {
    const res = createRes();
    cancelMyTeacherLeave(teacherReq({}), res);
    assert.equal(res.body.status, "Cancelled");
    assert.match(calls[1].sql, /UPDATE leave_requests SET status = 'Cancelled', cancelled_at = NOW\(\)/);
    assert.deepEqual(calls[1].params, ["4", 7]);
  });
  for (const file of ["leaveController.js", "teacherLeaveController.js"]) {
    const source = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", file), "utf8");
    assert.doesNotMatch(source, /DELETE FROM leave_requests/);
  }
});

test("rejecting needs a reason; a decision records the reviewer, note and time", () => {
  withDb((s, p, cb) => cb(null, []), (calls) => {
    for (const body of [{ status: "Rejected" }, { status: "Rejected", note: "no" }, { status: "Approved", note: "x".repeat(501) }, { status: "Cancelled" }]) {
      const res = createRes();
      updateLeaveStatus(adminReq(body), res);
      assert.equal(res.statusCode, 400);
    }
    assert.equal(calls.length, 0);
  });

  withDb((s, p, cb) => {
    if (/FROM leave_requests WHERE id = \? AND status = 'Pending'/.test(s)) {
      return cb(null, [{ id: 4, student_id: "GC-1", teacher_id: null, leave_type: "Sick leave", status: "Pending", from_date: "2026-12-01", to_date: "2026-12-03" }]);
    }
    if (/FROM users WHERE student_id = \?/.test(s)) return cb(null, [{ id: 50 }]);
    cb(null, { affectedRows: 1, insertId: 1 });
  }, (calls) => {
    const res = createRes();
    updateLeaveStatus(adminReq({ status: "Rejected", note: "Exams are scheduled that week" }), res);
    assert.equal(res.body.status, "Rejected");
    const update = calls.find((c) => /^UPDATE leave_requests/.test(c.sql));
    assert.match(update.sql, /reviewed_by = \?, reviewed_at = NOW\(\), review_note = \?/);
    assert.deepEqual(update.params, ["Rejected", 1, "Exams are scheduled that week", "4"]);
    const lookup = calls.find((c) => /FROM users WHERE student_id/.test(c.sql));
    assert.deepEqual(lookup.params, ["GC-1"]);
    const note = calls.find((c) => /INSERT INTO notifications/.test(c.sql));
    assert.equal(note.params[0], 50);
    assert.equal(note.params[1], "Leave request rejected");
    assert.match(note.params[2], /2026-12-01 to 2026-12-03 was rejected\. Note: Exams are scheduled that week/);
    assert.equal(note.params[3], "Leave");
  });

  withDb((s, p, cb) => {
    if (/FROM leave_requests WHERE id = \? AND status = 'Pending'/.test(s)) {
      return cb(null, [{ id: 4, student_id: null, teacher_id: 7, leave_type: "Casual leave", status: "Pending", from_date: "2026-12-01", to_date: "2026-12-01" }]);
    }
    if (/FROM teachers WHERE id = \?/.test(s)) return cb(null, [{ user_id: 70 }]);
    cb(null, { affectedRows: 1, insertId: 1 });
  }, (calls) => {
    const res = createRes();
    updateLeaveStatus(adminReq({ status: "Approved" }), res);
    assert.equal(res.body.status, "Approved");
    const update = calls.find((c) => /^UPDATE leave_requests/.test(c.sql));
    assert.deepEqual(update.params, ["Approved", 1, null, "4"]);
    const note = calls.find((c) => /INSERT INTO notifications/.test(c.sql));
    assert.equal(note.params[0], 70);
    assert.match(note.params[2], /casual leave request for 2026-12-01 was approved\.$/);
  });
});

test("migration 032 is additive and idempotent", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "database", "migrations", "032_leave_review_and_cancel.sql"), "utf8")
    .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  for (const column of ["reviewed_by", "reviewed_at", "review_note", "cancelled_at"]) {
    assert.match(sql, new RegExp("ADD COLUMN IF NOT EXISTS `" + column + "`"));
  }
  assert.match(sql, /FOREIGN KEY IF NOT EXISTS \(`reviewed_by`\) REFERENCES `users`/);
  assert.doesNotMatch(sql, /^\s*(DELETE|DROP|TRUNCATE|UPDATE|INSERT)\b/im);
});
