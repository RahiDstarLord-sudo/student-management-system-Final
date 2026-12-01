const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const db = require("../src/config/db");
const { localDate } = require("../src/utils/dateUtils");
const { getTeacherDashboard } = require("../src/controllers/dashboardController");

// "Today" comes from the API server's clock. The database may run in UTC; between midnight and
// 06:00 in Dhaka its CURDATE() is still yesterday, which showed the wrong day's classes.

test("localDate is the server's local calendar date", () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  assert.equal(localDate(), `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
});

test("teacher dashboard asks for today's classes with the server date and weekday", async () => {
  const original = db.promise;
  const calls = [];
  db.promise = () => ({ query: async (sql, params) => { calls.push({ sql, params }); return [/COUNT\(\*\) AS unread/.test(sql) ? [{ unread: 0 }] : []]; } });
  try {
    const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await getTeacherDashboard({ teacher: { id: 7 }, user: { id: 3 } }, res);
    assert.equal(res.statusCode, 200);
    const todayQuery = calls.find((c) => /tt\.day_of_week = \?/.test(c.sql));
    assert.ok(todayQuery, "today's classes query");
    const today = localDate();
    const weekday = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(`${today}T00:00:00Z`).getUTCDay()];
    assert.deepEqual(todayQuery.params, [7, today, weekday, today, today, today, today]);
    assert.match(todayQuery.sql, /tay\.start_date <= \? AND tay\.end_date >= \?/, "a timetable counts only inside its academic year");
  } finally {
    db.promise = original;
  }
});

test("timetable and dashboard queries no longer use the database clock for today", () => {
  for (const file of ["dashboardController.js", "teacherController.js", "studentTimetableController.js"]) {
    const src = fs.readFileSync(path.join(__dirname, "../src/controllers", file), "utf8");
    assert.ok(!/CURDATE\(\)/.test(src), `${file} has no CURDATE()`);
  }
});
