const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Teachers, Teacher Profile Approvals and Announcements follow the same type scale and
// surfaces as the other module pages (Block BC).
const SRC = path.join(__dirname, "../../src");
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
