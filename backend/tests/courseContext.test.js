const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const courses = require("../src/controllers/courseController");

// Semester 5 belongs to department 2. Inserts and audit writes succeed.
db.query = (sql, params, cb) => {
  if (typeof params === "function") { cb = params; params = []; }
  if (/FROM semesters WHERE id = \?/.test(sql)) return cb(null, Number(params[0]) === 5 ? [{ department_id: 2 }] : []);
  if (/^\s*SELECT id, course_code/.test(sql)) return cb(null, [{ id: 7, course_code: "C", course_name: "C", teacher: "T", credits: 3, department_id: 2, semester_id: 5 }]);
  return cb(null, { insertId: 7, affectedRows: 1 });
};

function call(handler, body, params = {}) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler({ body, params, user: { id: 1 }, headers: {}, ip: "127.0.0.1" }, res);
  });
}
const base = { courseCode: "CSE-101", courseName: "Programming", teacher: "TBA", credits: 3 };

test("a course cannot use a semester of another department (create and update)", async () => {
  assert.deepEqual(await call(courses.addCourse, { ...base, departmentId: 1, semesterId: 5 }),
    { code: 400, body: { error: "The selected semester belongs to another department" } });
  assert.equal((await call(courses.updateCourse, { ...base, departmentId: 1, semesterId: 5 }, { id: 7 })).code, 400);
});

test("a semester needs its department, and unknown semesters are rejected", async () => {
  assert.equal((await call(courses.addCourse, { ...base, semesterId: 5 })).code, 400);
  assert.deepEqual(await call(courses.addCourse, { ...base, departmentId: 2, semesterId: 99 }),
    { code: 400, body: { error: "Invalid department_id or semester_id" } });
});

test("a matching department and semester, or no semester, is accepted", async () => {
  assert.equal((await call(courses.addCourse, { ...base, departmentId: 2, semesterId: 5 })).code, 201);
  assert.equal((await call(courses.addCourse, { ...base, departmentId: 2 })).code, 201);
  assert.equal((await call(courses.updateCourse, { ...base, departmentId: 2, semesterId: 5 }, { id: 7 })).code, 200);
});