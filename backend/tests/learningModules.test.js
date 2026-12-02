const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const rules = require("../src/utils/learningRules");
const uploads = require("../src/utils/uploads");

test("attendance percentage counts late as attended and is null before any class", () => {
  assert.equal(rules.attendancePercent({ present: 7, late: 1, absent: 2 }), 80);
  assert.equal(rules.attendancePercent({ present: 2, late: 0, absent: 1 }), 66.7);
  assert.equal(rules.attendancePercent({}), null);
  assert.equal(rules.attendancePercent({ present: "3", late: "0", absent: "1" }), 75);
});

test("submission: open, late allowed, late refused, graded and no resubmission", () => {
  const now = new Date("2026-12-02T10:00:00");
  const base = { status: "Published", due_at: "2026-12-05 23:59:00", allow_late: 0, allow_resubmit: 1, deleted_at: null };
  assert.deepEqual(rules.submissionDecision(base, null, now), { ok: true, late: false });

  const past = { ...base, due_at: "2026-12-01 23:59:00" };
  assert.equal(rules.submissionDecision(past, null, now).ok, false);
  assert.equal(rules.submissionDecision(past, null, now).status, 409);
  assert.deepEqual(rules.submissionDecision({ ...past, allow_late: 1 }, null, now), { ok: true, late: true });

  assert.equal(rules.submissionDecision(base, { marks: 8 }, now).error, "Your submission has already been graded");
  assert.equal(rules.submissionDecision({ ...base, allow_resubmit: 0 }, { marks: null }, now).ok, false);
  assert.equal(rules.submissionDecision({ ...base, allow_resubmit: 1 }, { marks: null }, now).ok, true);
  assert.equal(rules.submissionDecision({ ...base, status: "Closed" }, null, now).ok, false);
  assert.equal(rules.submissionDecision({ ...base, deleted_at: "2026-12-01" }, null, now).status, 404);
  assert.equal(rules.submissionDecision(null, null, now).status, 404);
});

test("deadline accepts a JS date as well as a database string", () => {
  assert.equal(rules.isLate(new Date("2026-12-01T10:00:00"), new Date("2026-12-01T10:00:01")), true);
  assert.equal(rules.isLate("2026-12-01 10:00:00", new Date("2026-12-01T09:59:59")), false);
});

test("marks must be within 0 and the maximum, with at most two decimals", () => {
  assert.equal(rules.validMarks(0, 10), true);
  assert.equal(rules.validMarks("9.5", 10), true);
  assert.equal(rules.validMarks(10, 10), true);
  assert.equal(rules.validMarks(10.01, 10), false);
  assert.equal(rules.validMarks(-1, 10), false);
  assert.equal(rules.validMarks("", 10), false);
  assert.equal(rules.validMarks(null, 10), false);
  assert.equal(rules.validMarks("abc", 10), false);
  assert.equal(rules.validMarks(1.234, 10), false);
});

test("admit card: fees due or low attendance block it, an administrator override allows it", () => {
  assert.deepEqual(rules.admitEligibility({ feeDue: 0, attendance: 90, minimum: 75 }), { eligible: true, overridden: false, reasons: [], overrideReason: null });
  const fee = rules.admitEligibility({ feeDue: 22500, attendance: 90, minimum: 75 });
  assert.equal(fee.eligible, false);
  assert.equal(fee.reasons[0].code, "fee_due");
  const low = rules.admitEligibility({ feeDue: 0, attendance: 60, minimum: 75 });
  assert.equal(low.eligible, false);
  assert.equal(low.reasons[0].code, "attendance");
  const both = rules.admitEligibility({ feeDue: 10, attendance: 74.9, minimum: 75 });
  assert.equal(both.reasons.length, 2);
  const overridden = rules.admitEligibility({ feeDue: 10, attendance: 50, minimum: 75, override: { reason: "Installment plan" } });
  assert.equal(overridden.eligible, true);
  assert.equal(overridden.overridden, true);
  assert.equal(overridden.overrideReason, "Installment plan");
  // No class held yet: attendance cannot block the card.
  assert.equal(rules.admitEligibility({ feeDue: 0, attendance: null }).eligible, true);
  assert.equal(rules.admitEligibility({ feeDue: 0, attendance: 75, minimum: 75 }).eligible, true);
});

test("evaluation: every rating 1 to 5, comments at most 2000 characters", () => {
  const ok = { rating_clarity: 5, rating_preparation: 4, rating_engagement: 3, rating_fairness: 2, rating_overall: 1 };
  assert.equal(rules.validEvaluation(ok), null);
  assert.match(rules.validEvaluation({ ...ok, rating_overall: 6 }), /overall/);
  assert.match(rules.validEvaluation({ ...ok, rating_clarity: 0 }), /clarity/);
  assert.match(rules.validEvaluation({ ...ok, rating_fairness: 2.5 }), /fairness/);
  assert.match(rules.validEvaluation({ ...ok, comments: "x".repeat(2001) }), /2000/);
});

test("evaluation summary stays hidden below three answers and does not keep answer order", () => {
  const row = (n, comments) => ({ rating_clarity: n, rating_preparation: n, rating_engagement: n, rating_fairness: n, rating_overall: n, comments });
  assert.deepEqual(rules.evaluationSummary([row(5, "a"), row(4, "b")]), { responses: 2, hidden: true, minimum: 3, averages: null, comments: [] });
  const summary = rules.evaluationSummary([row(5, "zeta"), row(4, ""), row(3, "alpha")]);
  assert.equal(summary.hidden, false);
  assert.equal(summary.averages.overall, 4);
  assert.deepEqual(summary.comments, ["alpha", "zeta"]);
});

test("grade distribution follows the institutional grade scale", () => {
  const distribution = rules.gradeDistribution([85, 81, 72, 65, 55, 45, 35, 10, null]);
  const counts = Object.fromEntries(distribution.map((item) => [item.grade, item.count]));
  assert.deepEqual(counts, { "A+": 2, A: 1, "A-": 1, B: 1, C: 1, D: 1, F: 1 });
  assert.equal(rules.average([80, null, 70]), 75);
  assert.equal(rules.average([]), null);
});

test("stored upload keys cannot leave the upload folder", () => {
  assert.equal(uploads.resolveStored("../../etc/passwd"), null);
  assert.equal(uploads.resolveStored("/etc/passwd"), null);
  assert.equal(uploads.resolveStored(""), null);
  assert.equal(uploads.resolveStored("materials/a.pdf"), path.join(uploads.UPLOAD_ROOT, "materials", "a.pdf"));
});

test("learning routes: teacher under /teacher/, student under /student/, overrides need examinations.manage", () => {
  const router = require("../src/routes/learningRoutes");
  const routes = router.stack.filter((layer) => layer.route).map((layer) => ({
    path: layer.route.path,
    handlers: layer.route.stack.map((item) => item.handle.name),
  }));
  assert.ok(routes.length >= 30);
  for (const route of routes) {
    assert.equal(route.handlers[0], "requireAuth", route.path);
    if (route.path.startsWith("/teacher/")) assert.equal(route.handlers[1], "requireTeacher", route.path);
    else if (route.path.startsWith("/student/")) assert.equal(route.handlers[1], "requireStudent", route.path);
    else {
      assert.match(route.path, /^\/admin\//);
      assert.ok(route.handlers.length >= 4, route.path);
    }
  }
});

test("course evaluation answers are stored without the student", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "database", "migrations", "035_learning_modules.sql"), "utf8");
  const table = /CREATE TABLE IF NOT EXISTS `course_evaluations` \(([\s\S]*?)\) ENGINE/.exec(sql)[1];
  assert.doesNotMatch(table, /student_id/);
  assert.match(sql, /UNIQUE KEY `uq_course_evaluation_receipt` \(`teacher_course_id`, `student_id`\)/);
});

test("registration rules: credit total and missing prerequisites", () => {
  const reg = require("../src/utils/registrationRules");
  assert.equal(reg.creditTotal([{ credits: 3 }, { credits: "1.5" }, { credits: null }]), 4.5);
  assert.equal(reg.DEFAULT_MAX_CREDITS, 21);
  const required = [
    { course_id: 5, course_code: "CSE201", prerequisite_code: "CSE101" },
    { course_id: 5, course_code: "CSE201", prerequisite_code: "MAT101" },
    { course_id: 6, course_code: "CSE202", prerequisite_code: "CSE102" },
  ];
  assert.deepEqual(reg.missingPrerequisites(required, new Set(["CSE101", "CSE102"])), { CSE201: ["MAT101"] });
  assert.deepEqual(reg.missingPrerequisites(required, new Set(["CSE101", "CSE102", "MAT101"])), {});
});

test("registration is refused above the credit limit and without a passed prerequisite", async () => {
  const reg = require("../src/utils/registrationRules");
  const conn = (credits, prereqs, results) => ({
    async query(sql) {
      if (/FROM course_selections/.test(sql)) return [[]];
      if (/SELECT id, course_code, credits FROM courses/.test(sql)) return [credits];
      if (/system_settings/.test(sql)) return [[{ setting_value: "10" }]];
      if (/FROM course_prerequisites/.test(sql)) return [prereqs];
      if (/FROM results/.test(sql)) return [results];
      return [[]];
    },
  });
  const over = await reg.checkRegistration(conn([{ credits: 6 }, { credits: 6 }], [], []), { studentId: "S", academicYearId: 1, semesterId: 1, courseIds: [1, 2] });
  assert.equal(over.status, 409);
  assert.match(over.error, /12 credits; the limit is 10/);
  const db = require("../src/config/db");
  const original = db.query;
  db.query = (sql, params, cb) => (typeof params === "function" ? params : cb)(null, []);
  try {
    const pre = [{ course_id: 1, course_code: "CSE201", prerequisite_code: "CSE101" }];
    const blocked = await reg.checkRegistration(conn([{ credits: 3 }], pre, [{ course_code: "CSE101", marks: 20 }]), { studentId: "S", academicYearId: 1, semesterId: 1, courseIds: [1] });
    assert.match(blocked.error, /CSE201 needs CSE101/);
    const allowed = await reg.checkRegistration(conn([{ credits: 3 }], pre, [{ course_code: "cse101", marks: 55 }]), { studentId: "S", academicYearId: 1, semesterId: 1, courseIds: [1] });
    assert.equal(allowed, null);
  } finally {
    db.query = original;
  }
});

test("semester access: the first semester not passed is open, later ones are closed", () => {
  const reg = require("../src/utils/registrationRules");
  const semesters = [{ id: 1, semester_number: 1 }, { id: 2, semester_number: 2 }, { id: 3, semester_number: 3 }];
  const courses = [{ semester_id: 1, course_code: "A101" }, { semester_id: 1, course_code: "A102" }, { semester_id: 2, course_code: "A201" }];
  let access = reg.semesterAccess({ semesters, courses, passed: new Set(["A101"]) });
  assert.equal(access.currentSemesterId, 1);
  assert.deepEqual(access.allowedSemesterIds, [1]);
  access = reg.semesterAccess({ semesters, courses, passed: new Set(["A101", "A102"]) });
  assert.equal(access.currentSemesterId, 2);
  assert.deepEqual(access.allowedSemesterIds, [2]);
  // A registration already in progress is kept.
  access = reg.semesterAccess({ semesters, courses, passed: new Set(), activeSemesterIds: [2] });
  assert.deepEqual(access.allowedSemesterIds, [1, 2]);
});

test("sections fill in order and the next code is opened when all are full", () => {
  const reg = require("../src/utils/registrationRules");
  assert.equal(reg.pickSection([{ id: 1, section_code: "A", capacity: 40, filled: 40 }, { id: 2, section_code: "B", capacity: null, filled: 39 }], 40).id, 2);
  assert.equal(reg.pickSection([{ id: 1, section_code: "A", capacity: 40, filled: 40 }], 40), null);
  assert.equal(reg.nextSectionCode(["A"]), "B");
  assert.equal(reg.nextSectionCode(["A", "B", "C"]), "D");
  assert.equal(reg.nextSectionCode([]), "A");
  assert.equal(reg.nextSectionCode(["A-TEST"]), "A");
});

test("a semester set by the administrator is the only one open", () => {
  const reg = require("../src/utils/registrationRules");
  const base = reg.semesterAccess({
    semesters: [{ id: 1, semester_number: 1 }, { id: 2, semester_number: 2 }, { id: 3, semester_number: 3 }],
    courses: [{ semester_id: 1, course_code: "A101" }],
    passed: new Set(),
    activeSemesterIds: [2],
  });
  assert.deepEqual(base.allowedSemesterIds, [1, 2]);
  const set = reg.applyAssignedSemester(base, 3);
  assert.equal(set.assignedByAdmin, true);
  assert.equal(set.currentSemesterId, 3);
  assert.deepEqual(set.allowedSemesterIds, [3]);
  // Not set, or a semester outside the department: automatic.
  assert.equal(reg.applyAssignedSemester(base, null).assignedByAdmin, false);
  assert.deepEqual(reg.applyAssignedSemester(base, 99).allowedSemesterIds, [1, 2]);
});
