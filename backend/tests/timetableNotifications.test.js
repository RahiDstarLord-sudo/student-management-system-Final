const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const { notifyTimetablePublished, notifyHolidayChange, holidayDates, VERSION_STUDENTS_SQL, VERSION_TEACHERS_SQL } = require("../src/utils/timetableNotify");

function withDb(handler, fn) {
  const original = db.promise;
  const calls = [];
  db.promise = () => ({ query: async (sql, params) => { calls.push({ sql, params }); return handler(sql, params); } });
  return fn(calls).finally(() => { db.promise = original; });
}

test("publishing tells the version's teachers and the students who see it", async () => {
  await withDb((sql) => {
    if (/FROM timetable_versions tv/.test(sql)) return [[{ id: 7, version_number: 2, department_id: 1, academic_year_id: 2, semester_id: 1, department_name: "CSE", year_name: "2026", semester_name: "Semester 1" }]];
    if (/INSERT INTO notifications/.test(sql)) return [{ affectedRows: /role = 'teacher'/.test(sql) ? 3 : 40 }];
    throw new Error("unexpected " + sql);
  }, async (calls) => {
    const sent = await notifyTimetablePublished(7, { replaced: true });
    assert.deepEqual(sent, { teachers: 3, students: 40 });
    const inserts = calls.filter((c) => /INSERT INTO notifications/.test(c.sql));
    assert.equal(inserts.length, 2);
    assert.equal(inserts[0].params[1], "Timetable updated");
    assert.match(inserts[0].params[2], /CSE, Semester 1 2026 has changed \(version 2\)/);
    assert.equal(inserts[0].params[3], "Timetable");
    assert.deepEqual(inserts[1].params.slice(4), [1, 7, 2, 1, 2, 1], "department, version, year and semester");
  });
  assert.match(VERSION_STUDENTS_SQL, /u\.status = 'active'/);
  assert.match(VERSION_STUDENTS_SQL, /LOWER\(se\.status\) = 'active'/);
  assert.match(VERSION_STUDENTS_SQL, /tt\.version_id = \?/);
  assert.match(VERSION_TEACHERS_SQL, /version_id = \? AND teacher_id IS NOT NULL/);
});

test("a notification failure never fails the publish", async () => {
  await withDb(() => { throw new Error("database gone"); }, async () => {
    assert.deepEqual(await notifyTimetablePublished(7), { teachers: 0, students: 0 });
  });
});

test("holidays are announced to active teachers and students, except one already over", async () => {
  const holiday = { title: "Victory Day", holiday_type: "Public holiday", start_date: "2026-12-16", end_date: "2026-12-16", notes: null };
  await withDb((sql) => [{ affectedRows: 55 }], async (calls) => {
    assert.equal(await notifyHolidayChange("added", holiday, "2026-12-02"), 55);
    assert.equal(calls[0].params[1], "Holiday: Victory Day");
    assert.match(calls[0].params[2], /16 Dec 2026: Victory Day \(Public holiday\)\. No classes are held\./);
    assert.match(calls[0].sql, /status = 'active' AND role IN \('teacher', 'student'\)/);
    assert.equal(await notifyHolidayChange("removed", holiday, "2026-12-17"), 0, "a past holiday is not announced");
    assert.equal(calls.length, 1);
  });
  assert.equal(holidayDates({ start_date: "2026-12-25", end_date: "2027-01-02" }), "25 Dec 2026 to 2 Jan 2027");
});

test("publish and every holiday change send their notifications after saving", () => {
  const version = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "timetableVersionController.js"), "utf8");
  assert.ok(version.indexOf("notifyTimetablePublished(versionId") > version.indexOf("await connection.commit();\n    transactionStarted = false;\n\n    writeAuditLog(req, {\n      action: \"TIMETABLE_VERSION_PUBLISHED\""), "after the commit");
  const holidays = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "holidayController.js"), "utf8");
  for (const change of ["added", "changed", "removed"]) assert.match(holidays, new RegExp(`notifyHolidayChange\\("${change}"`));
});
