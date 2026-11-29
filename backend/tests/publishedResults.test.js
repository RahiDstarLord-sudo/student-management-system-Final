const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const { getMyResults } = require("../src/controllers/resultController");
const { getPublishedExamResults, gradeForPercentage } = require("../src/utils/publishedExamResults");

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

const published = (over = {}) => ({ course_code: "CSE-102", course_name: "Programming", credits: 3, marks: 45, max_marks: 50, pass_marks: 20, exam_name: "Midterm", semester: "Semester 2", ...over });

test("published exam results use the institutional grade scale on the percentage", () => {
  assert.equal(gradeForPercentage(80).grade, "A+");
  assert.equal(gradeForPercentage(79.99).grade, "A");
  assert.equal(gradeForPercentage(32.9).grade, "F");
  withDb((s, p, cb) => cb(null, [published()]), (calls) => {
    getPublishedExamResults("GC-1", (err, rows) => {
      assert.equal(err, null);
      assert.deepEqual(calls[0].params, ["GC-1"]);
      assert.match(calls[0].sql, /is_published = 1/);
      assert.match(calls[0].sql, /er\.student_id = \?/);
      assert.equal(rows[0].percentage, 90);
      assert.equal(rows[0].grade, "A+");
      assert.equal(rows[0].point, 5);
      assert.equal(rows[0].status, "Pass");
    });
  });
});

test("a mark below the pass mark is reported as Fail", () => {
  withDb((s, p, cb) => cb(null, [published({ marks: 15 })]), () => {
    getPublishedExamResults("GC-1", (err, rows) => assert.equal(rows[0].status, "Fail"));
  });
});

test("my results combine earlier results with published exam results", () => {
  withDb((s, p, cb) => {
    if (/FROM exam_results/.test(s)) return cb(null, [published()]);
    cb(null, [{ course_code: "MAT-101", course_name: "Math", semester: "Semester 1", credit: "3.00", marks: "75.00" }]);
  }, () => {
    const res = createRes();
    getMyResults({ user: { studentId: "GC-1" } }, res);
    assert.equal(res.body.length, 2);
    assert.equal(res.body[0].course_code, "MAT-101");
    assert.equal(res.body[0].grade, "A");
    assert.equal(res.body[1].course_code, "CSE-102");
  });
});

test("an earlier result for the same course and semester is not duplicated", () => {
  withDb((s, p, cb) => {
    if (/FROM exam_results/.test(s)) return cb(null, [published()]);
    cb(null, [{ course_code: "CSE-102", course_name: "Programming", semester: "Semester 2", credit: "3.00", marks: "60.00" }]);
  }, () => {
    const res = createRes();
    getMyResults({ user: { studentId: "GC-1" } }, res);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].marks, 60);
  });
});