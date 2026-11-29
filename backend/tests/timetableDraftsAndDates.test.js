const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const { validateEntryAssignment } = require("../src/utils/timetableRules");
const { createTimetable } = require("../src/controllers/timetableController");
const { createTimetableVersion } = require("../src/controllers/timetableVersionController");

function call(handler, body) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler({ body, params: {}, query: {}, user: { id: 1 }, headers: {}, ip: "127.0.0.1", get: () => null }, res);
  });
}

test("entry dates must be real calendar dates", async () => {
  const entry = { day_of_week: "Monday", start_time: "09:00", end_time: "10:00", semester: "Semester 1", academic_year: "2026-2027" };
  for (const bad of ["2026-02-31", "2026-13-01", "2026-04-31"]) {
    assert.equal((await call(createTimetable, { ...entry, effective_from: bad })).code, 400, bad);
  }
});

test("versioned entry dates must fall within the academic year", async () => {
  const conn = { query: async (sql) => (/FROM timetable_versions tv/.test(sql)
    ? [[{ department_id: 2, academic_year_id: 3, semester_id: 5, year_name: "2026-2027", semester_name: "Semester 1", year_start: "2026-01-01", year_end: "2026-12-31" }]]
    : [[]]) };
  const base = { versionId: 9, academicYear: "2026-2027", semester: "Semester 1", courseId: null, teacherId: null, sectionId: null };
  assert.match((await validateEntryAssignment(conn, { ...base, effectiveFrom: "2025-12-31" })).error, /within the academic year/);
  assert.match((await validateEntryAssignment(conn, { ...base, effectiveUntil: "2027-01-01" })).error, /within the academic year/);
  assert.equal(await validateEntryAssignment(conn, { ...base, effectiveFrom: "2026-03-01", effectiveUntil: "2026-06-30" }), null);
  assert.equal(await validateEntryAssignment(conn, { ...base, effectiveFrom: new Date(2026, 2, 1) }), null);
});

test("a draft copies only a version of the same department, year and semester", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => {}, commit: async () => { calls.push("COMMIT"); }, rollback: async () => { calls.push("ROLLBACK"); }, release: () => {},
    query: async (sql, params) => {
      calls.push(sql);
      if (/GET_LOCK/.test(sql)) return [[{ acquired: 1 }]];
      if (/FROM departments|FROM academic_years|FROM semesters/.test(sql)) return [[{ id: 1 }]];
      if (/FROM timetable_versions WHERE id = \?/.test(sql)) return [[{ id: params[0], department_id: 1, academic_year_id: 2, semester_id: Number(params[0]) === 50 ? 3 : 4 }]];
      if (/MAX\(version_number\)/.test(sql)) return [[{ next_version: 2 }]];
      if (/INSERT INTO timetable_versions/.test(sql)) return [{ insertId: 60 }];
      if (/INSERT INTO timetable_entries/.test(sql)) return [{ affectedRows: 4 }];
      return [[]];
    },
  };
  const original = db.promise;
  db.promise = () => ({ getConnection: async () => connection });
  db.query = (sql, params, cb) => { (typeof params === "function" ? params : cb)(null, []); };
  try {
    const scope = { department_id: 1, academic_year_id: 2, semester_id: 3 };
    assert.equal((await call(createTimetableVersion, { ...scope, copy_from_version_id: 51 })).code, 400);
    assert.ok(!calls.some((sql) => /INSERT INTO timetable_entries/.test(sql)));
    const ok = await call(createTimetableVersion, { ...scope, copy_from_version_id: 50 });
    assert.equal(ok.code, 201);
    assert.equal(ok.body.copied_entries, 4);
    assert.equal(calls.filter((sql) => /INSERT INTO timetable_entries/.test(sql)).length, 1);
  } finally {
    db.promise = original;
  }
});

test("the admin list returns entry dates as YYYY-MM-DD so an edit sends them back unchanged", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "timetableController.js"), "utf8");
  assert.match(source, /DATE_FORMAT\(tt\.effective_from, '%Y-%m-%d'\) AS effective_from/);
  assert.match(source, /DATE_FORMAT\(tt\.effective_until, '%Y-%m-%d'\) AS effective_until/);
});
