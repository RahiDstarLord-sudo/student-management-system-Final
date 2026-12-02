const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Teachers, Teacher Profile Approvals and Announcements follow the same type scale and
// surfaces as the other module pages (Block BC).
const SRC = path.join(__dirname, "../../frontend/src");
const read = (f) => fs.readFileSync(path.join(SRC, f), "utf8");

test("the announcement form is laid out by the theme, not by inline styles", () => {
  const page = read("AnnouncementsPage.jsx");
  assert.match(page, /<form className="announcement-form" onSubmit=\{save\}>/);
  assert.ok(!/<form[^>]*style=\{\{/.test(page));
  assert.ok(!/style=\{\{ color: "#/.test(page), "messages use the theme alert classes");
});

test("profile approval labels are in sentence case", () => {
  const page = read("TeacherProfileApprovalsPage.jsx");
  for (const text of ["Administrator Note", "Approve Changes", "No Pending Requests"]) assert.ok(!page.includes(text), text);
});

test("the theme sets readable sizes for the teacher directory and approval tables", () => {
  const css = read("styles/ems-theme.css");
  assert.match(css, /body\.gf-ems \.teacher-table th \{[^}]*font-size: 13px/);
  assert.match(css, /body\.gf-ems \.teacher-table td \{[^}]*font-size: 13px/);
  assert.match(css, /body\.gf-ems \.teacher-summary-card strong \{[^}]*font-size: 30px/);
  assert.match(css, /body\.gf-ems \.teacher-approval-comparison-heading \{[^}]*text-transform: none/);
});

// Phase 13 (Block BD): one type system on every admin page.
test("the theme puts every page on Inter and Bricolage Grotesque and lifts tiny labels", () => {
  const css = read("styles/ems-theme.css");
  assert.match(css, /body\.gf-ems :is\(button, input, select, textarea, span, b, small, label, td, th, p, a, div, li, time\) \{ font-family: var\(--gf-body\); \}/);
  assert.match(css, /body\.gf-ems :is\(h1, h2, h3, h4\) \{ font-family: var\(--gf-display\); \}/);
  assert.match(css, /body\.gf-ems \.record-id \{ font-size: 12px !important;/);
});

test("no admin page keeps a capitals eyebrow or a blue primary button", () => {
  for (const file of ["TeacherAvailabilityPage.jsx", "TeacherCourseAssignmentsPage.jsx", "AttendanceReportsPage.jsx", "FeeReportsPage.jsx"]) {
    const src = read(file);
    assert.ok(!/>\s*(ACADEMIC MANAGEMENT|ATTENDANCE|FINANCE AND ACCOUNTS)\s*</.test(src), `${file} has no capitals eyebrow`);
    assert.ok(!/#2457d6|#1d4ed8|#2563eb/i.test(src), `${file} has no blue button`);
  }
});
