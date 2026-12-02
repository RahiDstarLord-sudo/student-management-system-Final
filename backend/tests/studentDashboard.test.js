const { test } = require("node:test");
const assert = require("node:assert/strict");

const data = import("../../frontend/src/studentDashboardData.mjs");

test("student dashboard deduplicates selected course IDs from the signed-in student's semesters", async () => {
  const { getSelectedCourseIds } = await data;
  assert.deepEqual(getSelectedCourseIds([
    { selectedCourseIds: [1, 2, "2"] },
    { selectedCourseIds: [3, 1] },
    { selectedCourseIds: [] },
  ]), [1, 2, 3]);
});

test("student dashboard chooses the selected semester represented by the published timetable", async () => {
  const { getCurrentSemester } = await data;
  const semesters = [
    { id: 1, semester_name: "First", selectedCourseIds: [10] },
    { id: 2, semester_name: "Second", selectedCourseIds: [20] },
  ];
  assert.equal(getCurrentSemester(semesters, [{ semester_id: 2 }]).semester_name, "Second");
  assert.equal(getCurrentSemester(semesters, []), null);
  assert.equal(getCurrentSemester([semesters[0]], []).semester_name, "First");
});

test("student dashboard orders upcoming published classes and moves a passed class to next week", async () => {
  const { getUpcomingClasses } = await data;
  const now = new Date(2026, 10, 29, 10, 0, 0); // Sunday
  const rows = getUpcomingClasses([
    { id: 1, day_of_week: "Monday", start_time: "09:00" },
    { id: 2, day_of_week: "Sunday", start_time: "09:00" },
    { id: 3, day_of_week: "Tuesday", start_time: "11:00" },
    { id: 4, day_of_week: "NotADay", start_time: "10:00" },
  ], now, 3);
  assert.deepEqual(rows.map((row) => row.id), [1, 3, 2]);
  assert.equal(rows[2].upcomingAt.getDate(), 6);
});

test("student dashboard attendance summary counts Present and Late only and preserves an empty state", async () => {
  const { getAttendanceSummary } = await data;
  assert.deepEqual(getAttendanceSummary([]), { percent: null, attended: 0, recorded: 0 });
  assert.deepEqual(getAttendanceSummary([{ status: "Present" }, { status: "Late" }, { status: "Absent" }]), { percent: 66.7, attended: 2, recorded: 3 });
});

test("student dashboard lists only examinations on or after today", async () => {
  const { getUpcomingExams } = await data;
  const rows = getUpcomingExams([
    { examId: 1, date: "2026-11-28" },
    { examId: 2, date: "2026-11-29" },
    { examId: 3, date: "2026-12-02" },
    { examId: 4, date: null },
  ], new Date(2026, 10, 29, 15, 0, 0));
  assert.deepEqual(rows.map((row) => row.examId), [2, 3]);
});

test("student dashboard fee summary totals the server-calculated invoice balances", async () => {
  const { getFeeSummary } = await data;
  assert.deepEqual(getFeeSummary([
    { amount: "1000.00", paid: "400.00", due: "600.00" },
    { amount: 500, paid: 500, due: 0 },
    { amount: 900, paid: 0, due: 0, status: "Cancelled" },
  ]), { amount: 1500, paid: 900, due: 600 });
});
