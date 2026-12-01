const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const { getTeacherDashboard } = require("../src/controllers/dashboardController");

function createRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

async function withPromiseDb(handler, fn) {
  const original = db.promise;
  const calls = [];
  db.promise = () => ({
    query: async (sql, params) => {
      calls.push({ sql, params });
      return [handler(sql, params)];
    },
  });
  try {
    await fn(calls);
  } finally {
    db.promise = original;
  }
}

test("teacher dashboard returns only the teacher's assignments, today's classes, open exam tasks and own notifications", async () => {
  await withPromiseDb((sql) => {
    if (/FROM academic_holidays/.test(sql)) return [];
    if (/FROM teacher_courses tc\s+INNER JOIN courses c/.test(sql)) return [
      { id: 10, assignmentId: 101, course_code: "CSE-101", sectionId: 4, sectionCode: "A" },
      { id: 10, assignmentId: 102, course_code: "CSE-101", sectionId: 5, sectionCode: "B" },
      { id: 11, assignmentId: 103, course_code: "MAT-101", section: "Evening", sectionId: null, sectionCode: null },
    ];
    if (/FROM timetable_entries tt/.test(sql)) return [
      { id: 1, assignmentId: 101, courseCode: "CSE-101", attendanceStatus: null },
      { id: 2, assignmentId: 101, courseCode: "CSE-101", attendanceStatus: null },
      { id: 3, assignmentId: 102, courseCode: "CSE-101", attendanceStatus: "Completed" },
    ];
    if (/FROM exam_courses ec/.test(sql)) return [
      { examCourseId: 21, resultStatus: "Draft" },
      { examCourseId: 22, resultStatus: "Returned" },
      { examCourseId: 23, resultStatus: "Submitted" },
    ];
    if (/SELECT COUNT\(\*\) AS unread FROM notifications/.test(sql)) return [{ unread: 2 }];
    if (/FROM notifications/.test(sql)) return [
      { id: 9, title: "Timetable updated", message: "A class was changed", is_read: 0 },
    ];
    throw new Error("Unexpected dashboard query: " + sql);
  }, async (calls) => {
    const res = createRes();
    await getTeacherDashboard({ teacher: { id: 7 }, user: { id: 70 } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.summary, {
      assignedCourses: 2,
      assignedSections: 3,
      todayClasses: 3,
      attendanceTasks: 1,
      examinationTasks: 3,
      unreadNotifications: 2,
    });
    assert.equal(res.body.attendanceTasks[0].assignmentId, 101);
    assert.deepEqual(res.body.examinationTasks.map((row) => row.resultStatus), ["Draft", "Returned", "Submitted"]);
    assert.equal(res.body.notifications[0].isRead, false);
    assert.ok(calls.filter((call) => !/academic_holidays/.test(call.sql)).every((call) => call.params[0] === 7 || call.params[0] === 70));
    assert.equal(res.body.holidayToday, null);
    const timetableQuery = calls.find((call) => /FROM timetable_entries tt/.test(call.sql)).sql;
    assert.match(timetableQuery, /tt\.day_of_week = \?/);
    assert.match(timetableQuery, /tv\.status = 'published'/);
    assert.match(timetableQuery, /attendance_sessions/);
    const examQuery = calls.find((call) => /FROM exam_courses ec/.test(call.sql)).sql;
    assert.match(examQuery, /COALESCE\(p\.is_published, 0\) = 0/);
    assert.match(examQuery, /'Draft', 'Returned', 'Submitted'/);
    assert.match(examQuery, /tc\.teacher_id = \?/);
  });
});

test("teacher dashboard returns empty real-data summaries when the teacher has no assigned work", async () => {
  await withPromiseDb((sql) => {
    if (/FROM academic_holidays/.test(sql)) return [];
    if (/FROM teacher_courses tc\s+INNER JOIN courses c/.test(sql)) return [];
    if (/FROM timetable_entries tt/.test(sql)) return [];
    if (/FROM exam_courses ec/.test(sql)) return [];
    if (/FROM notifications/.test(sql)) return [];
    if (/SELECT COUNT\(\*\) AS unread FROM notifications/.test(sql)) return [{ unread: 0 }];
    throw new Error("Unexpected dashboard query: " + sql);
  }, async () => {
    const res = createRes();
    await getTeacherDashboard({ teacher: { id: 7 }, user: { id: 70 } }, res);
    assert.deepEqual(res.body.summary, {
      assignedCourses: 0,
      assignedSections: 0,
      todayClasses: 0,
      attendanceTasks: 0,
      examinationTasks: 0,
      unreadNotifications: 0,
    });
    assert.deepEqual(res.body.assignedCourses, []);
    assert.deepEqual(res.body.todayClasses, []);
    assert.deepEqual(res.body.examinationTasks, []);
  });
});

test("on a college holiday the teacher has no classes today and no attendance tasks", async () => {
  await withPromiseDb((sql) => {
    if (/FROM academic_holidays/.test(sql)) return [{ id: 3, title: "Victory Day", holiday_type: "Public holiday", start_date: "2026-12-16", end_date: "2026-12-16" }];
    if (/FROM teacher_courses tc\s+INNER JOIN courses c/.test(sql)) return [{ id: 10, assignmentId: 101, course_code: "CSE-101", sectionId: 4 }];
    if (/FROM timetable_entries tt/.test(sql)) return [{ id: 1, assignmentId: 101, courseCode: "CSE-101", attendanceStatus: null }];
    if (/FROM exam_courses ec/.test(sql)) return [];
    if (/SELECT COUNT\(\*\) AS unread FROM notifications/.test(sql)) return [{ unread: 0 }];
    if (/FROM notifications/.test(sql)) return [];
    throw new Error("Unexpected dashboard query: " + sql);
  }, async (calls) => {
    const res = createRes();
    await getTeacherDashboard({ teacher: { id: 7 }, user: { id: 70 } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.holidayToday.title, "Victory Day");
    assert.deepEqual(res.body.todayClasses, []);
    assert.deepEqual(res.body.attendanceTasks, []);
    assert.equal(res.body.summary.todayClasses, 0);
    assert.equal(res.body.summary.assignedCourses, 1);
    const holidayQuery = calls.find((call) => /FROM academic_holidays/.test(call.sql));
    assert.match(holidayQuery.sql, /start_date <= \? AND end_date >= \?/);
  });
});

test("teacher dashboard query failures return a controlled server error", async () => {
  const original = db.promise;
  db.promise = () => ({ query: async () => { throw new Error("database unavailable"); } });
  try {
    const res = createRes();
    await getTeacherDashboard({ teacher: { id: 7 }, user: { id: 70 } }, res);
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { error: "Could not load the dashboard" });
  } finally {
    db.promise = original;
  }
});

test("teacher dashboard route requires an authenticated active teacher", () => {
  const routes = fs.readFileSync(path.join(__dirname, "..", "src", "routes", "dashboardRoutes.js"), "utf8");
  assert.match(routes, /router\.get\("\/dashboard\/teacher", requireAuth, requireTeacher, getTeacherDashboard\)/);
});
