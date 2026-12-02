const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const { validateHoliday } = require("../src/controllers/holidayController");
const { maxWeeklyLoad, parseLimit, hoursBetween, findWorkloadConflict } = require("../src/utils/teacherWorkload");
const { saveTeacherAttendance } = require("../src/controllers/attendanceController");
const { createSchedule } = require("../src/controllers/examScheduleController");
const { carryForwardEntries } = require("../src/controllers/timetableVersionController");

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const HOLIDAY = { id: 4, title: "Victory Day", holiday_type: "Public holiday", start_date: "2026-12-16", end_date: "2026-12-16" };

// ---------- Holiday calendar (Block BI) ----------

test("a holiday needs a name, a known type and real dates in order, at most 120 days", () => {
  assert.match(validateHoliday({ title: "", start_date: "2026-12-16" }).error, /name/);
  assert.match(validateHoliday({ title: "X", holiday_type: "Party", start_date: "2026-12-16" }).error, /type/);
  assert.match(validateHoliday({ title: "X", start_date: "2026-02-30" }).error, /real/);
  assert.match(validateHoliday({ title: "X", start_date: "2026-12-20", end_date: "2026-12-10" }).error, /before/);
  assert.match(validateHoliday({ title: "X", start_date: "2026-01-01", end_date: "2026-05-01" }).error, /120 days/);
  const one = validateHoliday({ title: " Victory Day ", start_date: "2026-12-16" });
  assert.equal(one.endDate, "2026-12-16", "the last day defaults to the first");
  assert.equal(one.days, 1);
  assert.equal(one.title, "Victory Day");
  assert.equal(validateHoliday({ title: "Winter break", holiday_type: "Semester break", start_date: "2026-12-24", end_date: "2027-01-02" }).days, 10);
});

test("a teacher cannot take class attendance on a holiday, and nothing is written", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => { calls.push({ sql: "BEGIN" }); }, commit: async () => {}, rollback: async () => {}, release: () => {},
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (/GET_LOCK/.test(sql)) return [[{ acquired: 1 }]];
      if (/FROM teacher_courses WHERE id = \?/.test(sql)) return [[{ id: 1 }]];
      if (/FROM academic_holidays/.test(sql)) return [[HOLIDAY]];
      return [[]];
    },
  };
  const original = db.promise;
  db.promise = () => ({ getConnection: async () => connection });
  try {
    const today = ymd(new Date());
    const result = await new Promise((resolve) => {
      const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
      saveTeacherAttendance({ body: { date: today, teacherCourseId: 1, records: [{ studentId: "S1", status: "Present" }] }, teacher: { id: 3 }, user: { id: 9 }, headers: {}, ip: "127.0.0.1" }, res);
    });
    assert.equal(result.code, 400);
    assert.match(result.body.error, /holiday \(Victory Day\)/);
    assert.ok(!calls.some((c) => c.sql === "BEGIN" || /INSERT/.test(c.sql)), "no transaction, no insert");
    assert.deepEqual(calls.find((c) => /academic_holidays/.test(c.sql)).params, [today, today]);
  } finally {
    db.promise = original;
  }
});

test("an examination paper cannot be set on a holiday", async () => {
  const connection = {
    release: () => {},
    query: async (sql) => {
      if (/GET_LOCK|RELEASE_LOCK/.test(sql)) return [[{ ok: 1 }]];
      if (/FROM exam_courses ec/.test(sql)) return [[{ id: 5, examination_id: 2, exam_status: "Upcoming", semester_id: 1, start_date: "2026-12-10", end_date: "2026-12-20" }]];
      if (/FROM academic_holidays/.test(sql)) return [[HOLIDAY]];
      if (/INSERT/.test(sql)) throw new Error("must not insert");
      return [[]];
    },
  };
  const original = db.promise;
  db.promise = () => ({ getConnection: async () => connection });
  try {
    const result = await new Promise((resolve) => {
      const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
      createSchedule({ params: { id: "2" }, body: { exam_course_id: 5, exam_date: "2026-12-16", start_time: "10:00", end_time: "12:00" }, user: { id: 1 }, headers: {} }, res);
    });
    assert.equal(result.code, 400);
    assert.match(result.body.error, /2026-12-16 is a holiday \(Victory Day\)/);
  } finally {
    db.promise = original;
  }
});

test("upcoming classes skip a meeting that falls on a holiday", async () => {
  const { getUpcomingClasses, holidayOn } = await import("../../frontend/src/studentDashboardData.mjs");
  const monday = new Date(2026, 11, 14, 8, 0); // Monday 14 December 2026, 08:00
  const timetable = [{ id: 1, day_of_week: "Wednesday", start_time: "09:00", course_code: "CSE-101" }];
  const [plain] = getUpcomingClasses(timetable, monday, 5);
  assert.equal(ymd(plain.upcomingAt), "2026-12-16");
  const [shifted] = getUpcomingClasses(timetable, monday, 5, [HOLIDAY]);
  assert.equal(ymd(shifted.upcomingAt), "2026-12-23", "the Victory Day class moves to the next Wednesday");
  assert.equal(holidayOn([HOLIDAY], "2026-12-16").title, "Victory Day");
  assert.equal(holidayOn([HOLIDAY], "2026-12-17"), null);
});

// ---------- Teacher workload limit (Block BI) ----------

test("class length and the weekly load count only classes that run in the same weeks", () => {
  assert.equal(hoursBetween("09:00", "10:30"), 1.5);
  const always = { hours: 1.5, from: null, until: null };
  const janMar = { hours: 2, from: "2026-01-01", until: "2026-03-31" };
  const aprDec = { hours: 3, from: "2026-04-01", until: "2026-12-31" };
  assert.equal(maxWeeklyLoad([always, janMar, aprDec]), 4.5, "January-March and April-December never add up");
  const marApr = { hours: 1, from: "2026-03-01", until: "2026-04-30" };
  assert.equal(maxWeeklyLoad([always, janMar, aprDec, marApr]), 5.5);
  assert.equal(maxWeeklyLoad([always, janMar, aprDec], janMar), 3.5, "load during January-March only");
  const lastYear = { hours: 6, from: "2025-01-01", until: "2025-12-31" };
  const thisYear = { hours: 4, from: "2026-01-01", until: "2026-12-31" };
  assert.equal(maxWeeklyLoad([lastYear, thisYear]), 6);
  assert.equal(maxWeeklyLoad([lastYear, thisYear], thisYear), 4, "last year's timetable does not add to this year's");
});

test("a weekly limit is 1 to 60 hours in half hours; a teacher's own limit may be empty", () => {
  assert.equal(parseLimit("20", { allowEmpty: false }).value, 20);
  assert.equal(parseLimit(17.5, { allowEmpty: false }).value, 17.5);
  for (const bad of [0.5, 61, 4.25, "abc", -2]) assert.ok(parseLimit(bad, { allowEmpty: false }).error, String(bad));
  assert.ok(parseLimit("", { allowEmpty: false }).error);
  assert.equal(parseLimit("", { allowEmpty: true }).value, null);
});

function workloadDb({ ownLimit = null, defaultHours = "20", others = [] }) {
  const calls = [];
  return {
    calls,
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (/FROM teachers WHERE id = \?/.test(sql)) return [[{ id: 1, name: "Rahim Uddin", max_weekly_hours: ownLimit }]];
      if (/FROM system_settings/.test(sql)) return [[{ setting_value: defaultHours }]];
      if (/FROM timetable_versions tv INNER JOIN academic_years ay/.test(sql)) return [[{ start_date: "2026-01-01", end_date: "2026-12-31" }]];
      if (/FROM timetable_entries tt/.test(sql)) return [others];
      throw new Error("unexpected query " + sql);
    },
  };
}
const row = (id, start, end, from = "2026-01-01", until = "2026-12-31") => ({ id, start_time: start, end_time: end, effective_from: from, effective_until: until, in_version: 1 });

test("a class over the teacher's weekly limit is refused with the hours and the limit", async () => {
  const q = workloadDb({ ownLimit: "4.0", others: [row(1, "09:00", "10:30"), row(2, "11:00", "12:30")] });
  const values = { versionId: 7, teacherId: 1, start: "13:00", end: "14:30", effectiveFrom: null, effectiveUntil: null };
  const conflict = await findWorkloadConflict(q, values);
  assert.equal(conflict.type, "teacher_workload");
  assert.equal(conflict.hours, 4.5);
  assert.equal(conflict.limit, 4);
  assert.match(conflict.error, /Rahim Uddin 4.5 teaching hours a week; the limit is 4 hours/);
  assert.equal(await findWorkloadConflict(q, { ...values, end: "14:00" }), null, "exactly at the limit is allowed");
  const entrySql = q.calls.find((c) => /FROM timetable_entries tt/.test(c.sql)).sql;
  assert.match(entrySql, /tv\.status = 'published'/);
  assert.match(entrySql, /GREATEST\(COALESCE\(tt\.effective_from, ay\.start_date\), ay\.start_date\)/, "classes are bounded by their academic year");
});

test("the college default applies without an own limit, and an edit that lowers the load is allowed", async () => {
  const q = workloadDb({ ownLimit: null, defaultHours: "3", others: [row(1, "09:00", "10:30"), row(2, "11:00", "12:30")] });
  const values = { versionId: 7, teacherId: 1, start: "13:00", end: "13:30", effectiveFrom: null, effectiveUntil: null };
  const over = await findWorkloadConflict(q, values);
  assert.equal(over.limit, 3);
  const previous = { teacher_id: 1, start_time: "13:00:00", end_time: "14:00:00", effective_from: null, effective_until: null };
  assert.equal(await findWorkloadConflict(q, values, 9, previous), null, "shortening a class is allowed though still over");
  assert.equal(await findWorkloadConflict(q, { ...values, teacherId: null }), null, "no teacher, no limit");
  assert.equal(await findWorkloadConflict(q, { ...values, versionId: null }), null, "legacy entries are not checked");
});

test("publishing checks every teacher's weekly load", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "timetableVersionController.js"), "utf8");
  assert.match(src, /findWorkloadPublishConflicts\(connection, versionId\)/);
  const entry = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "timetableController.js"), "utf8");
  assert.equal((entry.match(/findWorkloadConflict\(connection/g) || []).length, 3, "create, update and bulk add");
});

// ---------- One academic year per timetable (Block BI) ----------

test("another published timetable blocks rooms and teachers only inside its own academic year", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "utils", "timetableRules.js"), "utf8");
  assert.match(src, /COALESCE\(b\.effective_until, bay\.end_date\) >= COALESCE\(\?, cay\.start_date\)/);
  assert.match(src, /COALESCE\(b\.effective_from, bay\.start_date\) <= COALESCE\(\?, cay\.end_date\)/);
  const attendance = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "attendanceController.js"), "utf8");
  assert.match(attendance, /tay\.start_date <= \? AND tay\.end_date >= \?/);
  const teacher = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "teacherController.js"), "utf8");
  assert.match(teacher, /tay\.start_date <= \? AND tay\.end_date >= \?/);
});

// ---------- Copy a semester's timetable into another year (Block BI) ----------

test("copying into another year drops dates, matches sections by code and keeps only assigned teachers", async () => {
  const inserts = [];
  const connection = {
    query: async (sql, params) => {
      if (/FROM academic_years WHERE id = \?/.test(sql)) return [[{ year_name: "2026" }]];
      if (/FROM semesters WHERE id = \?/.test(sql)) return [[{ semester_name: "Semester 1" }]];
      if (/FROM timetable_entries tt\s+LEFT JOIN sections/.test(sql)) return [[
        { id: 1, day_of_week: "Sunday", start_time: "09:00:00", end_time: "10:00:00", course_id: 1, teacher_id: 1, room: "R101", room_id: 1, room_status: "Active", section_id: 11, source_section_code: "A", session_type: "lecture", notes: null, effective_from: "2025-01-05" },
        { id: 2, day_of_week: "Sunday", start_time: "11:00:00", end_time: "13:00:00", course_id: 3, teacher_id: 2, room: "LAB1", room_id: 2, room_status: "Active", section_id: 12, source_section_code: "B", session_type: "lab", notes: null },
        { id: 3, day_of_week: "Monday", start_time: "14:00:00", end_time: "15:00:00", course_id: 2, teacher_id: null, room: "R999", room_id: 3, room_status: "Inactive", section_id: null, source_section_code: null, session_type: "lecture", notes: null },
      ]];
      if (/FROM sections s[\s\S]*WHERE s\.semester_id = \?/.test(sql)) return [[{ id: 21, section_code: "A" }]];
      // validateEntryAssignment
      if (/FROM timetable_versions tv\s+INNER JOIN academic_years/.test(sql)) return [[{ department_id: 1, academic_year_id: 2, semester_id: 1, year_name: "2026", semester_name: "Semester 1", year_start: "2026-01-01", year_end: "2026-12-31" }]];
      if (/FROM sections s[\s\S]*WHERE s\.id = \?/.test(sql)) return [[{ semester_id: 1, academic_year_id: 2, department_id: 1 }]];
      if (/FROM courses WHERE id = \?/.test(sql)) return [[{ id: params[0], department_id: 1, semester_id: 1 }]];
      if (/FROM teacher_courses tc/.test(sql)) return [params[0] === 1 ? [{ id: 40, section_id: null }] : []];
      if (/INSERT INTO timetable_entries/.test(sql)) { inserts.push(params); return [{ insertId: inserts.length }]; }
      throw new Error("unexpected query " + sql);
    },
  };
  const report = await carryForwardEntries(connection, { sourceVersionId: 3, targetVersionId: 9, departmentId: 1, academicYearId: 2, semesterId: 1 });
  assert.deepEqual(
    { ...report, needs_review: report.needs_review.length },
    { copied_entries: 3, teachers_kept: 1, teachers_cleared: 1, sections_matched: 1, sections_cleared: 1, rooms_cleared: 1, needs_review: 0 }
  );
  const [first, lab, closed] = inserts;
  // columns: day, start, end, course, teacher, room, semester, academic_year, version, teacher_course, section, room_id, session_type, notes
  assert.deepEqual(first.slice(3, 12), [1, 1, "R101", "Semester 1", "2026", 9, 40, 21, 1]);
  assert.equal(lab[4], null, "a teacher without an assignment this year is left empty");
  assert.equal(lab[10], null, "section B has no match this year");
  assert.equal(closed[11], null, "an inactive room is left empty");
  assert.equal(closed[5], "R999", "its name stays");
});
