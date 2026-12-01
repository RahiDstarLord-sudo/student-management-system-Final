const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { combineCourseResults } = require("../src/utils/publishedExamResults");

const row = (type, marks, extra = {}) => ({
  course_id: 1, course_code: "CSE-101", course_name: "Programming", credits: 3, marks, max_marks: 100, pass_marks: 40,
  exam_name: `${type} exam`, exam_type: type, academic_year_id: 2, start_date: "2026-01-01", semester: "Semester 1", absent: 0, ...extra,
});

test("an Exempted Midterm lets the Final carry its weight, and the course enters GPA", () => {
  const [course] = combineCourseResults([row("Midterm", 0, { exempted: 1 }), row("Final", 80, { start_date: "2026-06-01" })]);
  assert.equal(course.in_gpa, true);
  assert.equal(course.percentage, 80);
  assert.match(course.exam_name, /Final 100% \(Midterm exempted\)/);
});

test("an Exempted Midterm without a Final is still pending", () => {
  const [course] = combineCourseResults([row("Midterm", 0, { exempted: 1 })]);
  assert.equal(course.in_gpa, false);
});

test("an Exempted Final never puts the course in GPA", () => {
  const [course] = combineCourseResults([row("Midterm", 70), row("Final", 0, { exempted: 1, start_date: "2026-06-01" })]);
  assert.equal(course.in_gpa, false);
});

test("several Quizzes are averaged, not only the latest", () => {
  const [course] = combineCourseResults([
    row("Quiz", 60, { exam_name: "Quiz 1" }), row("Quiz", 100, { exam_name: "Quiz 2", start_date: "2026-02-01" }),
    row("Midterm", 70, { start_date: "2026-03-01" }), row("Final", 70, { start_date: "2026-06-01" }),
  ]);
  assert.equal(course.quiz_percentage, 80);
  // Quiz 11.1% x 80 + Midterm 33.3% x 70 + Final 55.6% x 70 = 71.11
  assert.equal(course.percentage, 71.11);
});

test("a new invoice cannot be due in the past and is raised only for an active student", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "feeController.js"), "utf8");
  assert.equal((src.match(/if \(dueDate < localToday\(\)\)/g) || []).length, 2, "single invoice and semester fee");
  assert.match(src, /Invoices can only be raised for an active student/);
});
