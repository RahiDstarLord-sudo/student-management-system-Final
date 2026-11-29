const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const { validateEntryAssignment, findPublishedResourceConflict } = require("../src/utils/timetableRules");

// Version 9: department 2, year 3, semester 5 ("Semester 1", "2026-2027"). Course 7 is offered there,
// course 8 belongs to semester 6. Teacher 4 is assigned to course 7 for section 11 only.
function connection(publishedRows = []) {
  const seen = [];
  return {
    seen,
    query: async (sql, params) => {
      seen.push({ sql, params });
      if (/FROM timetable_versions tv/.test(sql) && /year_name/.test(sql)) return [[{ department_id: 2, academic_year_id: 3, semester_id: 5, year_name: "2026-2027", semester_name: "Semester 1" }]];
      if (/FROM sections s/.test(sql)) return [[Number(params[0]) === 11 ? { semester_id: 5, academic_year_id: 3, department_id: 2 } : { semester_id: 6, academic_year_id: 3, department_id: 2 }]];
      if (/FROM courses/.test(sql)) return [[Number(params[0]) === 7 ? { id: 7, department_id: 2, semester_id: 5 } : { id: 8, department_id: 2, semester_id: 6 }]];
      if (/FROM teacher_courses tc/.test(sql)) return [Number(params[0]) === 4 && Number(params[1]) === 7 ? [{ id: 30, section_id: 11 }] : []];
      if (/FROM timetable_entries b/.test(sql)) return [publishedRows];
      return [[]];
    },
  };
}
const base = { versionId: 9, academicYear: "2026-2027", semester: "Semester 1", day: "Monday", start: "09:00", end: "10:00", courseId: 7, teacherId: 4, sectionId: 11 };

test("a versioned entry needs the version's course and an assigned teacher for that section", async () => {
  const values = { ...base };
  assert.equal(await validateEntryAssignment(connection(), values), null);
  assert.equal(values.teacherCourseId, 30);
  assert.match((await validateEntryAssignment(connection(), { ...base, courseId: 8 })).error, /not offered/);
  assert.match((await validateEntryAssignment(connection(), { ...base, teacherId: 5 })).error, /not assigned/);
  assert.match((await validateEntryAssignment(connection(), { ...base, sectionId: 12 })).error, /section/);
  assert.match((await validateEntryAssignment(connection(), { ...base, courseId: null })).error, /course before the teacher/);
  assert.match((await validateEntryAssignment(connection(), { ...base, semester: "Semester 2" })).error, /must match/);
});

test("legacy entries without a version keep the earlier rules", async () => {
  const conn = connection();
  assert.equal(await validateEntryAssignment(conn, { ...base, versionId: null, courseId: 8 }), null);
  assert.equal(conn.seen.length, 0);
});

test("teacher and room overlaps are checked against other published timetables", async () => {
  assert.equal(await findPublishedResourceConflict(connection([]), { ...base, roomId: 1 }), null);
  assert.equal((await findPublishedResourceConflict(connection([{ id: 1, teacher_id: 4, room_id: null }]), { ...base, roomId: 1 })).type, "teacher");
  assert.equal((await findPublishedResourceConflict(connection([{ id: 1, teacher_id: 6, room_id: 1 }]), { ...base, roomId: 1 })).type, "room");
  const conn = connection([]);
  await findPublishedResourceConflict(conn, { ...base, roomId: 1 });
  assert.match(conn.seen[0].sql, /tv\.status = 'published'/);
  assert.match(conn.seen[0].sql, /NOT \(tv\.department_id = cur\.department_id/);
});

test("the teacher's own timetable shows only published (or unversioned) classes in effect", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "teacherController.js"), "utf8");
  const fn = source.slice(source.indexOf("function getMyTeacherTimetable"));
  assert.match(fn, /tt\.version_id IS NULL OR tv\.status = 'published'/);
  assert.match(fn, /tt\.effective_until IS NULL OR tt\.effective_until >= CURDATE\(\)/);
});
