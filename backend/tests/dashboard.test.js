const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const { getAdminDashboard } = require("../src/controllers/dashboardController");

function createRes() {
  return {
    statusCode: 200, body: null,
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}

async function withPromiseDb(handler, fn) {
  const original = db.promise;
  const calls = [];
  db.promise = () => ({ query: async (sql, params) => { calls.push({ sql, params }); return [handler(sql, params)]; } });
  try { await fn(calls); } finally { db.promise = original; }
}

test("the admin dashboard counts live records and uses the fee balance rule and the grade scale", async () => {
  await withPromiseDb((sql) => {
    if (/FROM academic_years/.test(sql)) return [{ id: 3, year_name: "2026-2027" }];
    if (/FROM students$/.test(sql.trim())) return [{ total: 5, active: 3, pending: 1 }];
    if (/FROM teachers$/.test(sql.trim())) return [{ total: 4, active: 2, pending: 1 }];
    if (/FROM courses/.test(sql)) return [{ n: 7 }];
    if (/FROM teacher_courses/.test(sql)) return [{ n: 6 }];
    if (/FROM student_enrollments/.test(sql)) return [
      { id: 1, semester_name: "Semester 1", department_code: "CSE", students: 2, without_section: 1 },
      { id: 2, semester_name: "Semester 2", department_code: "CSE", students: 1, without_section: 0 },
    ];
    if (/FROM attendance_records/.test(sql)) return [{ marked: 4, present: 2, late: 1, absent: 1 }];
    if (/FROM fee_invoices f WHERE f\.status = 'Active'/.test(sql)) return [
      { amount: "1000.00", due_date: "2000-01-01", paid: "300.00", reduced: "100.00", refunded: "0.00" },
      { amount: "500.00", due_date: "2999-01-01", paid: "500.00", reduced: "0.00", refunded: "50.00" },
    ];
    if (/FROM fee_payments p/.test(sql)) return [{ paid: "200.00" }];
    if (/adjustment_type = 'Refund' AND a\.adjusted_at/.test(sql)) return [{ refunded: "50.00" }];
    if (/FROM exam_results er/.test(sql)) return [
      { examination_id: 9, name: "Midterm", published_on: "2026-11-20", marks: "85", max_marks: "100", pass_marks: "33" },
      { examination_id: 9, name: "Midterm", published_on: "2026-11-20", marks: "20", max_marks: "100", pass_marks: "33" },
    ];
    if (/AS registrations/.test(sql)) return [{ registrations: 2, courseRequests: 1, leaveRequests: 0, profileRequests: 0, resultApprovals: 3, timetableDrafts: 1 }];
    return [];
  }, async (calls) => {
    const res = createRes();
    await getAdminDashboard({ user: { id: 1, role: "admin" } }, res);
    const d = res.body;
    assert.equal(res.statusCode, 200);
    assert.deepEqual(d.people.students, { total: 5, active: 3, pending: 1 });
    assert.equal(d.enrollment.active, 3);
    assert.equal(d.enrollment.withoutSection, 1);
    assert.equal(d.attendance.today.rate, 75);
    assert.equal(d.finance.outstanding, 650);
    assert.equal(d.finance.overdue, 600);
    assert.equal(d.finance.openInvoices, 2);
    assert.equal(d.finance.collected, 750);
    assert.equal(d.finance.collectedThisMonth, 150);
    assert.equal(d.academics.passRate, 50);
    assert.equal(d.academics.averagePercentage, 52.5);
    assert.equal(d.academics.grades.find((g) => g.grade === "A+").count, 1);
    assert.equal(d.academics.grades.find((g) => g.grade === "F").count, 1);
    assert.equal(d.pending.resultApprovals, 3);
    assert.ok(calls.some((c) => /student_enrollments/.test(c.sql) && c.params[0] === 3));
    assert.ok(calls.some((c) => /p\.is_published = 1/.test(c.sql) && /e\.status <> 'Cancelled'/.test(c.sql)));
  });
});

test("the admin dashboard route is for administrators only", () => {
  const routes = fs.readFileSync(path.join(__dirname, "..", "src", "routes", "dashboardRoutes.js"), "utf8");
  assert.match(routes, /router\.get\("\/dashboard\/admin", requireAuth, requireRole\("admin"\), getAdminDashboard\)/);
});
