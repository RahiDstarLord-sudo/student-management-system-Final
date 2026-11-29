const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const { saveTeacherAttendance } = require("../src/controllers/attendanceController");

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };

function call(body) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    saveTeacherAttendance({ body, teacher: { id: 3 }, user: { id: 9 }, headers: {}, ip: "127.0.0.1" }, res);
  });
}
const records = [{ studentId: "S1", status: "Present" }];

test("teachers cannot record a future date or correct attendance older than 7 days", async () => {
  let touched = false;
  db.promise = () => ({ getConnection: async () => { touched = true; throw new Error("no database in this test"); } });
  assert.equal((await call({ date: daysAgo(-1), teacherCourseId: 1, records })).code, 400);
  const old = await call({ date: daysAgo(8), teacherCourseId: 1, records });
  assert.equal(old.code, 403);
  assert.match(old.body.error, /administrator/);
  assert.equal(touched, false);
});

test("a save for a class and day holds a lock, checks the timetable day and the section roster", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (/GET_LOCK/.test(sql)) return [[{ acquired: 1 }]];
      if (/FROM teacher_courses WHERE id = \?/.test(sql)) return [[{ id: 1 }]];
      if (/SELECT DISTINCT tt\.day_of_week/.test(sql)) return [[{ day_of_week: "Funday" }]];
      return [[]];
    },
  };
  db.promise = () => ({ getConnection: async () => connection });
  const r = await call({ date: daysAgo(0), teacherCourseId: 1, records });
  assert.equal(r.code, 400);
  assert.match(r.body.error, /no class on/);
  assert.match(calls[0].sql, /GET_LOCK/);
  assert.ok(calls.some((c) => /RELEASE_LOCK/.test(c.sql)), "the lock is released");
});

test("the class roster is limited to the assignment's section", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "attendanceController.js"), "utf8");
  assert.match(source, /tc\.section_id IS NULL OR se\.section_id = tc\.section_id/);
  const roster = source.slice(source.indexOf("function getTeacherAttendance"), source.indexOf("async function saveTeacherAttendance"));
  assert.match(roster, /\$\{ROSTER_FROM\}/);
  assert.doesNotMatch(roster, /a\.attendance_session_id IS NULL/);
});
