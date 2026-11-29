const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const teachers = require("../src/controllers/teacherController");

// Semester 5 has section 11 (A, Active) and section 12 (B, Inactive); section 21 belongs to semester 6.
const SECTIONS = { 11: { id: 11, section_code: "A", semester_id: 5, status: "Active" }, 12: { id: 12, section_code: "B", semester_id: 5, status: "Inactive" }, 21: { id: 21, section_code: "C", semester_id: 6, status: "Active" } };
let written;
let current;
const connection = {
  beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
  query: async (sql, params = []) => {
    if (/FROM teachers t/.test(sql)) return [[{ id: 3 }]];
    if (/FROM courses/.test(sql)) return [[{ id: 7, department_id: 2, semester_id: null }]];
    if (/FROM academic_years/.test(sql)) return [[{ id: 1 }]];
    if (/FROM semesters/.test(sql)) return [[{ id: Number(params[0]), department_id: 2 }]];
    if (/FROM sections/.test(sql)) return [SECTIONS[params[0]] ? [SECTIONS[params[0]]] : []];
    if (/FROM teacher_courses WHERE id = \?/.test(sql)) return [current ? [current] : []];
    if (/^\s*SELECT/.test(sql)) return [[]];
    if (/^\s*(INSERT|UPDATE)/.test(sql)) { written = { sql, params }; return [{ insertId: 40, affectedRows: 1 }]; }
    return [[]];
  },
};
db.promise = () => ({ getConnection: async () => connection });
db.query = (sql, params, cb) => { (typeof params === "function" ? params : cb)(null, { insertId: 1 }); };

function call(handler, body, params) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler({ body, params, user: { id: 1, role: "admin" }, headers: {}, ip: "127.0.0.1" }, res);
  });
}
const assign = (body) => call(teachers.assignCourseToTeacher, { course_id: 7, academic_year_id: 1, semester_id: 5, ...body }, { id: 3 });

test("a section must be an active Academic Structure section of the assignment's semester", async () => {
  assert.equal((await assign({ section: "A" })).code, 400);
  assert.equal((await assign({ section_id: 21 })).body.error, "The selected section belongs to another semester");
  assert.equal((await assign({ section_id: 12 })).body.error, "Select an active section");
  assert.equal((await assign({ section_id: 99 })).body.error, "Section not found");
  assert.equal((await call(teachers.assignCourseToTeacher, { course_id: 7, section_id: 11 }, { id: 3 })).code, 400);
});

test("a valid section stores section_id and the section code", async () => {
  written = null;
  const r = await assign({ section_id: 11 });
  assert.equal(r.code, 201);
  assert.equal(r.body.section_id, 11);
  assert.match(written.sql, /section, section_id, status/);
  assert.deepEqual(written.params.slice(4, 6), ["A", 11]);
});

test("update re-checks a kept section against a new semester and keeps older free-text sections", async () => {
  current = { id: 40, teacher_id: 3, course_id: 7, academic_year_id: 1, semester_id: 5, section: "A", section_id: 11, status: "Active" };
  assert.equal((await call(teachers.updateTeacherCourseAssignment, { semester_id: 6 }, { assignmentId: 40 })).code, 400);
  assert.equal((await call(teachers.updateTeacherCourseAssignment, { section: "Z" }, { assignmentId: 40 })).code, 400);
  current = { id: 40, teacher_id: 3, course_id: 7, academic_year_id: 1, semester_id: 5, section: "OLD", section_id: null, status: "Active" };
  written = null;
  assert.equal((await call(teachers.updateTeacherCourseAssignment, { status: "Inactive" }, { assignmentId: 40 })).code, 200);
  assert.deepEqual(written.params.slice(4, 6), ["OLD", null]);
});
