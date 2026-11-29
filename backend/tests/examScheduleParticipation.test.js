const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const schedule = require("../src/controllers/examScheduleController");

const migration = fs.readFileSync(path.join(__dirname, "..", "database", "migrations", "029_exam_schedules_and_participation.sql"), "utf8");

test("migration 029 only creates the two new tables", () => {
  const statements = migration.replace(/--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);
  assert.equal(statements.length, 2);
  for (const s of statements) assert.match(s, /^CREATE TABLE IF NOT EXISTS `(exam_schedules|exam_participations)`/);
  assert.doesNotMatch(migration, /^\s*(DROP|DELETE|UPDATE|ALTER|TRUNCATE|INSERT)\b/im);
  assert.match(migration, /UNIQUE KEY `uq_exam_participation` \(`exam_course_id`, `student_id`\)/);
});

function call(handler, body, params) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler({ body, params, user: { id: 1 }, teacher: { id: 3 }, headers: {}, ip: "127.0.0.1" }, res);
  });
}

function connectionWith(course, eligible = []) {
  const writes = [];
  return {
    writes,
    beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
    query: async (sql) => {
      if (/FROM exam_courses ec\s+INNER JOIN examinations e ON e\.id = ec\.examination_id\s+INNER JOIN courses/.test(sql)) return [[course]];
      if (/SELECT DISTINCT s\.student_id AS studentId/.test(sql)) return [eligible];
      if (/^\s*INSERT/.test(sql)) { writes.push(sql); return [{ affectedRows: 1 }]; }
      return [[]];
    },
  };
}

test("participation is refused before the examination starts, after publication and for students outside the list", async () => {
  const base = { id: 4, examination_id: 2, course_id: 7, course_code: "C", exam_status: "Ongoing", semester_id: 5, start_date: "2000-01-01", end_date: "2999-12-31", is_published: 0 };
  const records = [{ studentId: "S1", status: "Present" }];
  db.promise = () => ({ getConnection: async () => connectionWith({ ...base, start_date: "2999-01-01" }) });
  assert.equal((await call(schedule.saveParticipationAsTeacher, { records }, { examCourseId: 4 })).code, 409);
  db.promise = () => ({ getConnection: async () => connectionWith({ ...base, is_published: 1 }) });
  assert.equal((await call(schedule.saveParticipationAsTeacher, { records }, { examCourseId: 4 })).code, 409);
  const conn = connectionWith(base, [{ studentId: "S2", participation: null }]);
  db.promise = () => ({ getConnection: async () => conn });
  assert.equal((await call(schedule.saveParticipationAsTeacher, { records }, { examCourseId: 4 })).code, 403);
  assert.equal(conn.writes.length, 0);
  assert.equal((await call(schedule.saveParticipationAsTeacher, { records: [{ studentId: "S1", status: "Late" }] }, { examCourseId: 4 })).code, 400);
});

test("eligibility follows the examination's year and semester and an active enrollment", () => {
  const sql = schedule.eligibleSql();
  assert.match(sql, /e\.academic_year_id IS NULL OR cs\.academic_year_id = e\.academic_year_id/);
  assert.match(sql, /e\.semester_id IS NULL OR cs\.semester_id = e\.semester_id/);
  assert.match(sql, /LOWER\(en\.status\) = 'active'/);
});

test("schedule and participation routes are for the administrator; teachers record only their own", () => {
  const routes = fs.readFileSync(path.join(__dirname, "..", "src", "routes", "examinationRoutes.js"), "utf8");
  assert.match(routes, /const manage = \[requireAuth, requireRole\("admin"\), requirePermission\("examinations\.manage"\)\]/);
  for (const p of ["/:id/schedules", "/schedules/:scheduleId", "/:id/courses/:examCourseId/students", "/:id/courses/:examCourseId/participation"]) {
    assert.ok(routes.includes(`"${p}", ...manage,`), p);
  }
  const teacher = fs.readFileSync(path.join(__dirname, "..", "src", "routes", "teacherRoutes.js"), "utf8");
  assert.match(teacher, /"\/me\/exam-courses\/:examCourseId\/participation", requireAuth, requireTeacher, saveParticipationAsTeacher/);
});
