const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const teachers = require("../src/controllers/teacherController");

let current;
let counts;
let writes;
const connection = {
  beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
  query: async (sql, params = []) => {
    if (/FROM teachers WHERE id = \? LIMIT 1 FOR UPDATE/.test(sql)) return [current ? [current] : []];
    if (/FROM departments WHERE id = \?/.test(sql)) return [Number(params[0]) === 4 ? [{ id: 4, department_name: "Electrical", status: "Active" }] : []];
    if (/FROM users WHERE LOWER\(email\)/.test(sql)) return [params[0] === "taken@x.test" ? [{ id: 99 }] : []];
    if (/SELECT COUNT\(\*\) AS n FROM (\w+)/.test(sql)) return [[{ n: counts[sql.match(/FROM (\w+)/)[1]] || 0 }]];
    if (/^\s*(UPDATE|DELETE|INSERT)/.test(sql)) { writes.push({ sql, params }); return [{ affectedRows: 1 }]; }
    return [[]];
  },
};
db.promise = () => ({ getConnection: async () => connection });
db.query = (sql, params, cb) => { (typeof params === "function" ? params : cb)(null, []); };

function call(handler, body, params) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler({ body, params, user: { id: 1, role: "admin" }, headers: {}, ip: "127.0.0.1", get: () => null }, res);
  });
}
const approved = () => ({ id: 5, teacher_id: "GCT-1", user_id: 20, name: "Karim", email: "karim@x.test", phone: null, department: "Computer Science", department_id: 1, designation: "Lecturer", status: "Active", registration_status: "approved" });

test("a status-only change keeps the other fields and the teacher ID cannot change", async () => {
  current = approved(); writes = [];
  assert.equal((await call(teachers.updateTeacher, { status: "Inactive" }, { id: 5 })).code, 200);
  const update = writes.find((w) => /UPDATE teachers/.test(w.sql));
  assert.deepEqual(update.params, ["Karim", "karim@x.test", null, "Computer Science", 1, "Lecturer", "Inactive", 5]);
  assert.equal((await call(teachers.updateTeacher, { teacherId: "OTHER" }, { id: 5 })).code, 400);
});

test("the department comes from the departments table and the login email follows the teacher email", async () => {
  current = approved(); writes = [];
  assert.equal((await call(teachers.updateTeacher, { department: "Free text" }, { id: 5 })).code, 400);
  assert.equal((await call(teachers.updateTeacher, { departmentId: 77 }, { id: 5 })).code, 400);
  assert.equal((await call(teachers.updateTeacher, { email: "taken@x.test" }, { id: 5 })).code, 409);
  writes = [];
  assert.equal((await call(teachers.updateTeacher, { departmentId: 4, email: "new@x.test" }, { id: 5 })).code, 200);
  assert.deepEqual(writes.find((w) => /UPDATE users SET email/.test(w.sql)).params, ["new@x.test", 20]);
  assert.equal(writes.find((w) => /UPDATE teachers/.test(w.sql)).params[3], "Electrical");
});

test("only an approved teacher can be set Active", async () => {
  current = { ...approved(), status: "Inactive", registration_status: "pending" };
  assert.equal((await call(teachers.updateTeacher, { status: "Active" }, { id: 5 })).code, 400);
});

test("a teacher with a login account or history is not deleted", async () => {
  current = approved(); counts = {}; writes = [];
  assert.equal((await call(teachers.deleteTeacher, {}, { id: 5 })).code, 409);
  current = { ...approved(), user_id: null }; counts = { timetable_entries: 2 };
  const r = await call(teachers.deleteTeacher, {}, { id: 5 });
  assert.equal(r.code, 409);
  assert.match(r.body.error, /timetable entries/);
  assert.equal(writes.length, 0);
  counts = {};
  assert.equal((await call(teachers.deleteTeacher, {}, { id: 5 })).code, 200);
  assert.equal(writes.filter((w) => /^\s*DELETE/.test(w.sql)).length, 1);
});

test("availability accepts only real clock times", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "teacherAvailabilityController.js"), "utf8");
  const pattern = new RegExp(source.match(/const CLOCK_TIME = \/(.+)\/;/)[1]);
  for (const ok of ["00:00", "09:30", "23:59", "18:45:00"]) assert.ok(pattern.test(ok), ok);
  for (const bad of ["24:00", "25:00", "09:75", "9:30", "12:00:61"]) assert.ok(!pattern.test(bad), bad);
});

test("each sign-in token is unique, so two sign-ins in one second both get a session", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "authController.js"), "utf8");
  assert.match(source, /jwt\.sign\(\s*\{ id: user\.id, jti: crypto\.randomUUID\(\) \}/);
});
