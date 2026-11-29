const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const exams = require("../src/controllers/examinationController");

function call(handler, body, params = {}) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler({ body, params, user: { id: 1 }, headers: {}, ip: "127.0.0.1" }, res);
  });
}

function fakeDb(answer) {
  const calls = [];
  db.promise = () => ({ query: async (sql, params) => { calls.push({ sql, params }); return answer(sql, params); } });
  db.query = (sql, params, cb) => { (typeof params === "function" ? params : cb)(null, []); };
  return calls;
}

const valid = { name: "Midterm", exam_type: "Midterm", status: "Upcoming", academic_year_id: 1, semester_id: 5, start_date: "2026-12-10", end_date: "2026-12-20" };
const scopeAnswer = (sql) => {
  if (/FROM academic_years/.test(sql)) return [[{ id: 1, year_name: "2026-2027", start_date: "2026-01-01", end_date: "2026-12-31" }]];
  if (/FROM semesters WHERE id/.test(sql)) return [[{ id: 5, status: "Active" }]];
  if (/INSERT INTO examinations/.test(sql)) return [{ insertId: 9 }];
  if (/FROM examinations e/.test(sql)) return [[{ id: 9 }]];
  return [[]];
};

test("an examination needs its academic year and semester, and real dates inside the year", async () => {
  fakeDb(scopeAnswer);
  assert.equal((await call(exams.createExamination, { ...valid, academic_year_id: undefined })).code, 400);
  assert.equal((await call(exams.createExamination, { ...valid, start_date: "2026-02-30" })).code, 400);
  assert.match((await call(exams.createExamination, { ...valid, end_date: "2027-01-02" })).body.error, /within the academic year/);
  const calls = fakeDb(scopeAnswer);
  assert.equal((await call(exams.createExamination, valid)).code, 201);
  const insert = calls.find((c) => /INSERT INTO examinations/.test(c.sql));
  assert.deepEqual(insert.params.slice(2, 5), ["2026-2027", 1, 5]);
});

test("an examination with courses is not deleted, and a course must be of the exam's semester", async () => {
  fakeDb((sql) => (/COUNT\(\*\) AS n FROM exam_courses/.test(sql) ? [[{ n: 2 }]] : [[]]));
  assert.equal((await call(exams.deleteExamination, {}, { id: 4 })).code, 409);
  fakeDb((sql) => {
    if (/FROM examinations WHERE id/.test(sql)) return [[{ id: 4, status: "Upcoming", semester_id: 5 }]];
    if (/FROM courses WHERE id/.test(sql)) return [[{ id: 7, course_code: "X", course_name: "X", semester_id: 6 }]];
    return [{ insertId: 1 }];
  });
  assert.equal((await call(exams.assignCourseToExamination, { course_id: 7, max_marks: 100, pass_marks: 33 }, { id: 4 })).code, 400);
});

test("teachers see exam courses of their assignment's year and semester and mark only their sections", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "teacherMarksController.js"), "utf8");
  assert.equal((source.match(/tc\.academic_year_id IS NULL OR e\.academic_year_id IS NULL OR tc\.academic_year_id = e\.academic_year_id/g) || []).length, 2);
  assert.equal((source.match(/tc2\.section_id IS NULL OR tc2\.section_id = en\.section_id/g) || []).length, 2);
  const student = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "studentExaminationController.js"), "utf8");
  assert.match(student, /e\.academic_year_id IS NULL OR e\.academic_year_id = cs\.academic_year_id/);
});
