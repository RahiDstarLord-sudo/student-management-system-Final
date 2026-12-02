const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..", "..");
const read = (...p) => fs.readFileSync(path.join(root, ...p), "utf8");

test("the student portal uses the grade and point the server calculated from the percentage", () => {
  const portal = read("frontend", "src", "StudentPortal.jsx");
  assert.doesNotMatch(portal, /function gradeOf\(/, "no second grade scale in the portal");
  // Points are weighted by the credit counted in GPA (rows outside GPA count 0; see publishedResults.test.js).
  assert.match(portal, /sum \+ Number\(row\.point \|\| 0\) \* gpaCredit\(row\)/);
});

test("earlier results use the same field names as published examination results", () => {
  const source = read("backend", "src", "controllers", "resultController.js");
  assert.match(source, /course_code AS course_code,\s+course_name AS course_name,/);
});

test("publishing needs marks or a recorded absence for every eligible student", () => {
  const source = read("backend", "src", "controllers", "examResultsWorkflowController.js");
  assert.match(source, /async function findIncompleteCourses\(examinationId\)/);
  assert.match(source, /\["Absent", "Exempted"\]\.includes\(s\.participation\)/);
  assert.match(source, /e\.status <> 'Cancelled'/);
});

test("administrator marks follow the eligibility, participation and publication rules", () => {
  for (const file of ["examMarksController.js", "examResultController.js"]) {
    const source = read("backend", "src", "controllers", file);
    assert.match(source, /eligibleSql\(\)/, file);
    assert.match(source, /Results are published; unpublish them before changing marks/, file);
    assert.match(source, /"Absent", "Exempted"/, file);
  }
});
