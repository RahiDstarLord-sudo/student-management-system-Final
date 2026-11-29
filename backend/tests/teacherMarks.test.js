const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const { getMyExamCourses, getMyExamCourseStudents, saveMyExamMark } = require("../src/controllers/teacherMarksController");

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
  db.query = (sql, params, cb) => { calls.push({ sql, params }); handler(sql, params, cb); };
  try { fn(calls); } finally { db.query = original; }
}

const req = (extra = {}) => ({ teacher: { id: 7 }, user: { id: 70 }, params: { examCourseId: "11" }, body: { studentId: "GC-1", marks: 50 }, ...extra });
const owned = { exam_course_id: 11, course_id: 4, max_marks: 100, examination_id: 2, exam_status: "Upcoming", is_published: 0 };

test("exam course list is limited to the teacher's own active assignments", () => {
  withDb((s, p, cb) => cb(null, []), (calls) => {
    const res = createRes();
    getMyExamCourses(req(), res);
    assert.deepEqual(calls[0].params, [7]);
    assert.match(calls[0].sql, /tc\.teacher_id = \?/);
    assert.deepEqual(res.body, []);
  });
});

test("saving marks for a course the teacher does not teach returns 404 and writes nothing", () => {
  withDb((s, p, cb) => cb(null, []), (calls) => {
    const res = createRes();
    saveMyExamMark(req(), res);
    assert.equal(res.statusCode, 404);
    assert.equal(calls.length, 1);
  });
});

test("marks above the maximum are rejected", () => {
  withDb((s, p, cb) => cb(null, [owned]), (calls) => {
    const res = createRes();
    saveMyExamMark(req({ body: { studentId: "GC-1", marks: 101 } }), res);
    assert.equal(res.statusCode, 400);
    assert.equal(calls.length, 1);
  });
});

test("marks cannot change after results are published", () => {
  withDb((s, p, cb) => cb(null, [{ ...owned, is_published: 1 }]), () => {
    const res = createRes();
    saveMyExamMark(req(), res);
    assert.equal(res.statusCode, 409);
  });
});

test("a student who is not enrolled in the course is rejected", () => {
  withDb((s, p, cb) => cb(null, /exam_courses ec/.test(s) ? [owned] : []), (calls) => {
    const res = createRes();
    saveMyExamMark(req(), res);
    assert.equal(res.statusCode, 409);
    assert.ok(!calls.some((c) => /INSERT INTO exam_results/.test(c.sql)));
  });
});

test("an eligible student's marks are saved with the teacher's user id", () => {
  withDb((s, p, cb) => {
    if (/exam_courses ec/.test(s)) return cb(null, [owned]);
    if (/FROM course_selections/.test(s)) return cb(null, [{ 1: 1 }]);
    if (/SELECT id, marks FROM exam_results/.test(s)) return cb(null, []);
    cb(null, { affectedRows: 1 });
  }, (calls) => {
    const res = createRes();
    saveMyExamMark(req(), res);
    assert.equal(res.statusCode, 200);
    const insert = calls.find((c) => /INSERT INTO exam_results/.test(c.sql));
    assert.deepEqual(insert.params, [11, "GC-1", 50, 70]);
  });
});

test("student list returns 404 for a course the teacher does not teach", () => {
  withDb((s, p, cb) => cb(null, []), () => {
    const res = createRes();
    getMyExamCourseStudents(req(), res);
    assert.equal(res.statusCode, 404);
  });
});

test("migration 023 deletes the superadmin role only when no user holds it", () => {
  const sql = require("fs").readFileSync(require("path").join(__dirname, "..", "database", "migrations", "023_exam_result_publications_and_role_cleanup.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS exam_result_publications/);
  assert.match(sql, /role_key = 'superadmin'\s+AND NOT EXISTS \(SELECT 1 FROM users WHERE users\.role = 'superadmin'\)/);
  assert.equal((sql.match(/^DELETE FROM/gm) || []).length, 1);
});