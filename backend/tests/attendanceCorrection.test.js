const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const { correctAttendanceSession } = require("../src/controllers/attendanceController");

function call(body, sessionId = 5) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    correctAttendanceSession({ body, params: { sessionId }, user: { id: 1 }, headers: {}, ip: "127.0.0.1" }, res);
  });
}

function fakeConnection(state) {
  return {
    beginTransaction: async () => {}, commit: async () => { state.committed = true; }, rollback: async () => { state.rolledBack = true; }, release: () => {},
    query: async (sql, params) => {
      if (/FROM attendance_sessions ses/.test(sql)) return [[{ id: 5, assignmentId: 2, date: "2026-11-16", courseCode: "C" }]];
      if (/SELECT DISTINCT s\.student_id AS studentId/.test(sql)) return [[{ studentId: "S1", name: "A" }]];
      if (/FROM attendance_records ar/.test(sql)) return [[{ id: 70, studentId: "S1", status: "Absent", name: "A" }]];
      if (/^\s*(UPDATE|INSERT)/.test(sql)) { state.writes.push({ sql, params }); return [{ affectedRows: 1 }]; }
      return [[]];
    },
  };
}

test("a correction needs a reason and valid marks", async () => {
  assert.equal((await call({ records: [{ studentId: "S1", status: "Present" }] })).code, 400);
  assert.equal((await call({ records: [{ studentId: "S1", status: "Present" }], reason: "ok" })).code, 400);
  assert.equal((await call({ records: [{ studentId: "S1", status: "Excused" }], reason: "Medical note" })).code, 400);
});

test("only students of the class are corrected, and the change is written once", async () => {
  const state = { writes: [] };
  db.promise = () => ({ getConnection: async () => fakeConnection(state) });
  db.query = (sql, params, cb) => { (typeof params === "function" ? params : cb)(null, []); };
  const outsider = await call({ records: [{ studentId: "S9", status: "Present" }], reason: "Medical note" });
  assert.equal(outsider.code, 400);
  assert.equal(state.writes.length, 0);
  const ok = await call({ records: [{ studentId: "S1", status: "Present" }], reason: "Medical note" });
  assert.equal(ok.code, 200);
  assert.equal(ok.body.corrected, 1);
  assert.deepEqual(state.writes[0].params, ["Present", 70]);
});

test("session listing and correction are administrator routes", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "routes", "attendanceRoutes.js"), "utf8");
  for (const route of ["/attendance/sessions\"", "/attendance/sessions/:sessionId\"", "/attendance/sessions/:sessionId/records\""]) {
    const line = source.split("\n").find((l) => l.includes(route));
    assert.ok(line, route);
    assert.match(line, /requireRole\("admin"\), requirePermission\("attendance\.manage"\)/);
  }
});
