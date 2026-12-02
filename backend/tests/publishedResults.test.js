const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const db = require("../src/config/db");
const { getMyResults } = require("../src/controllers/resultController");
const { getPublishedExamResults, gradeForPercentage, COURSE_WEIGHTS } = require("../src/utils/publishedExamResults");

function createRes() {
  return {
    statusCode: 200, body: null,
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}

// Routes the three queries: absences (exam_participations), published marks (exam_results), earlier results.
function withDb({ marks = [], absent = [], earlier = [] }, fn) {
  const original = db.query;
  const calls = [];
  db.query = (sql, params, cb) => {
    calls.push({ sql, params });
    if (/FROM exam_participations/.test(sql)) return cb(null, absent);
    if (/FROM exam_results/.test(sql)) return cb(null, marks);
    return cb(null, earlier);
  };
  try { fn(calls); } finally { db.query = original; }
}

const exam = (type, marks, over = {}) => ({
  course_id: 7, course_code: "CSE-102", course_name: "Programming", credits: 3, marks, max_marks: 100, pass_marks: 40,
  exam_name: `${type} 2026`, exam_type: type, academic_year_id: 1, start_date: type === "Final" ? "2026-12-20" : "2026-10-10",
  semester: "Semester 2", absent: 0, ...over,
});
const results = (data) => new Promise((resolve) => {
  withDb(data, () => getPublishedExamResults("GC-1", (err, rows) => { assert.equal(err, null); resolve(rows); }));
});

test("the course mark weights are Quiz 10%, Midterm 30%, Final 50%, Practical 10% (institutional decision)", () => {
  assert.deepEqual(COURSE_WEIGHTS, { Quiz: 0.1, Midterm: 0.3, Final: 0.5, Practical: 0.1 });
  assert.equal(gradeForPercentage(80).grade, "A+");
  assert.equal(gradeForPercentage(79.99).grade, "A");
  assert.equal(gradeForPercentage(32.9).grade, "F");
});

test("Midterm and Final only: their weights scale to 37.5% and 62.5%, one course result in GPA", async () => {
  const rows = await results({ marks: [exam("Midterm", 72), exam("Final", 30)] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].percentage, 45.75);
  assert.equal(rows[0].exam_name, "Midterm 37.5% + Final 62.5%");
  assert.equal(rows[0].grade, "C");
  assert.equal(rows[0].point, 2);
  assert.equal(rows[0].credit, 3);
  assert.equal(rows[0].in_gpa, true);
  assert.equal(rows[0].status, "Pass");
});

test("only published results of the student are read", async () => {
  await new Promise((resolve) => withDb({}, (calls) => getPublishedExamResults("GC-1", () => {
    assert.match(calls[0].sql, /is_published = 1/);
    assert.match(calls[0].sql, /er\.student_id = \?/);
    assert.deepEqual(calls[0].params, ["GC-1"]);
    assert.match(calls[1].sql, /ep\.status = 'Absent'/);
    resolve();
  })));
});

test("a course with only its Midterm published is shown as Final pending and kept out of GPA", async () => {
  const rows = await results({ marks: [exam("Midterm", 45, { max_marks: 50 })] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].percentage, 90);
  assert.equal(rows[0].status, "Final pending");
  assert.equal(rows[0].in_gpa, false);
});

test("a Final without a Midterm result is kept out of GPA", async () => {
  const rows = await results({ marks: [exam("Final", 80)] });
  assert.equal(rows[0].status, "Midterm result missing");
  assert.equal(rows[0].in_gpa, false);
});

test("a student recorded Absent in the Midterm scores 0 for it", async () => {
  const rows = await results({ marks: [exam("Final", 90)], absent: [exam("Midterm", 0, { absent: 1 })] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].percentage, 56.25);
  assert.equal(rows[0].in_gpa, true);
});

test("a weighted mark below the weighted pass mark is Fail", async () => {
  const rows = await results({ marks: [exam("Midterm", 30), exam("Final", 35)] });
  assert.equal(rows[0].status, "Fail");
});

test("all four parts use their full weights", async () => {
  const rows = await results({ marks: [
    exam("Quiz", 9, { max_marks: 10, pass_marks: 4, start_date: "2026-09-01" }),
    exam("Midterm", 60), exam("Final", 70), exam("Practical", 40, { max_marks: 50, pass_marks: 20, start_date: "2026-12-01" }),
  ] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].exam_name, "Quiz 10% + Midterm 30% + Final 50% + Practical 10%");
  assert.equal(rows[0].percentage, 70); // 9 + 18 + 35 + 8
  assert.equal(rows[0].in_gpa, true);
});

test("a Quiz without a Practical scales the remaining weights (Quiz 11.1%, Midterm 33.3%, Final 55.6%)", async () => {
  const rows = await results({ marks: [exam("Quiz", 10, { max_marks: 10, pass_marks: 4, start_date: "2026-09-01" }), exam("Midterm", 50), exam("Final", 50)] });
  assert.equal(rows[0].exam_name, "Quiz 11.1% + Midterm 33.3% + Final 55.6%");
  assert.equal(rows[0].percentage, 55.56);
});

test("a published Supplementary replaces the Final", async () => {
  const rows = await results({ marks: [exam("Midterm", 60), exam("Final", 20), exam("Supplementary", 70, { start_date: "2027-01-15" })] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].exam_name, "Midterm 37.5% + Supplementary 62.5%");
  assert.equal(rows[0].final_percentage, 70);
  assert.equal(rows[0].supplementary, true);
  assert.equal(rows[0].percentage, 66.25);
  assert.equal(rows[0].status, "Pass");
});

test("Quiz or Practical alone never puts a course in GPA", async () => {
  const rows = await results({ marks: [exam("Quiz", 8, { max_marks: 10, pass_marks: 4 }), exam("Midterm", 60)] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "Final pending");
  assert.equal(rows[0].in_gpa, false);
});

test("my results combine earlier results with published course results", () => {
  withDb({
    marks: [exam("Midterm", 45, { max_marks: 50 })],
    earlier: [{ course_code: "MAT-101", course_name: "Math", semester: "Semester 1", credit: "3.00", marks: "75.00" }],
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
  withDb({
    marks: [exam("Midterm", 45, { max_marks: 50 })],
    earlier: [{ course_code: "CSE-102", course_name: "Programming", semester: "Semester 2", credit: "3.00", marks: "60.00" }],
  }, () => {
    const res = createRes();
    getMyResults({ user: { studentId: "GC-1" } }, res);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].marks, 60);
  });
});

test("the student portal leaves rows outside GPA out of GPA, CGPA and credit totals", () => {
  const portal = fs.readFileSync(path.join(__dirname, "..", "..", "frontend", "src", "StudentPortal.jsx"), "utf8");
  assert.match(portal, /return row\.in_gpa === false \? 0 : Number\(row\.credit \|\| 0\);/);
  assert.match(portal, /const credits = rows\.reduce\(\(sum, row\) => sum \+ gpaCredit\(row\), 0\);/);
  assert.doesNotMatch(portal, /sum \+ Number\(row\.credit \|\| 0\)/);
});
