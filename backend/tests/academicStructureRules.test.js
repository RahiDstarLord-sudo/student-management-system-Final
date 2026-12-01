const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const years = require("../src/controllers/academicYearController");
const semesters = require("../src/controllers/semesterController");
const structure = require("../src/controllers/academicStructureController");

// Columns that exist in the schema (baseline + migrations 025-032). A query on any
// other "<table>.<column>" pair fails the way MariaDB does.
const COLUMNS = new Set([
  "sections.semester_id", "courses.semester_id", "student_enrollments.semester_id",
  "course_selections.semester_id", "course_selection_requests.semester_id", "teacher_courses.semester_id",
  "examinations.semester_id", "timetable_versions.semester_id", "fee_invoices.semester_id",
  "batches.academic_year_id", "student_enrollments.academic_year_id", "course_selections.academic_year_id",
  "teacher_courses.academic_year_id", "examinations.academic_year_id", "timetable_versions.academic_year_id",
  "academic_calendar_events.academic_year_id",
  "batches.program_id", "sections.batch_id",
  "student_enrollments.section_id", "teacher_courses.section_id", "timetable_entries.section_id",
]);

let state;
let queries;

beforeEach(() => {
  queries = [];
  state = {
    year: { id: 3, year_name: "2026", start_date: "2026-01-01", end_date: "2026-12-31", status: "Active" },
    semester: { id: 5, department_id: 2, semester_number: 1, semester_name: "Semester 1", description: null, status: "Active" },
    departments: { 2: "Active", 4: "Active", 9: "Inactive" },
    used: new Set(),
    records: {
      programs: { id: 7, department_id: 2, program_code: "P", program_name: "P", status: "Active" },
      batches: { id: 8, program_id: 7, academic_year_id: 3, batch_code: "B", status: "Active" },
      sections: { id: 9, batch_id: 8, semester_id: 5, section_code: "S", section_name: "S", status: "Active" },
    },
    insertError: null,
  };
});

db.query = (sql, params, cb) => {
  if (typeof params === "function") { cb = params; params = []; }
  queries.push({ sql, params });
  const use = /^SELECT id FROM (\w+) WHERE (\w+) = \? LIMIT 1$/.exec(sql.trim());
  if (use) {
    const key = `${use[1]}.${use[2]}`;
    if (!COLUMNS.has(key)) return cb(Object.assign(new Error(`Unknown column '${use[2]}'`), { code: "ER_BAD_FIELD_ERROR" }));
    return cb(null, state.used.has(key) ? [{ id: 1 }] : []);
  }
  if (/FROM academic_years WHERE id = \?/.test(sql)) {
    // mysql2 returns DATE columns as local-midnight Date objects unless the query formats them.
    if (/DATE_FORMAT/.test(sql)) return cb(null, [{ ...state.year }]);
    const asDate = (text) => { const [y, m, d] = text.split("-").map(Number); return new Date(y, m - 1, d); };
    return cb(null, [{ ...state.year, start_date: asDate(state.year.start_date), end_date: asDate(state.year.end_date) }]);
  }
  if (/FROM semesters WHERE id = \?/.test(sql)) return cb(null, [{ ...state.semester }]);
  if (/SELECT id, status FROM departments WHERE id = \?/.test(sql)) {
    const status = state.departments[params[0]];
    return cb(null, status ? [{ id: params[0], status }] : []);
  }
  const record = /^SELECT \* FROM (\w+) WHERE id = \?/.exec(sql.trim());
  if (record) return cb(null, state.records[record[1]] ? [{ ...state.records[record[1]] }] : []);
  if (/^SELECT .* FROM (departments|programs|batches|academic_years) /.test(sql.trim()) || /JOIN semesters s/.test(sql)) return cb(null, [{ id: 1 }]);
  if (/^\s*INSERT/.test(sql) && state.insertError) return cb(state.insertError);
  return cb(null, { insertId: 11, affectedRows: 1 });
};

function call(handler, { body = {}, params = {}, query = {} } = {}) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler({ body, params, query, user: { id: 1 }, headers: {}, ip: "127.0.0.1" }, res);
  });
}

test("academic years are read as plain YYYY-MM-DD text, not as Date objects", async () => {
  await call(years.getAcademicYears);
  assert.match(queries[0].sql, /DATE_FORMAT\(start_date, '%Y-%m-%d'\) AS start_date/);
  assert.match(queries[0].sql, /DATE_FORMAT\(end_date, '%Y-%m-%d'\) AS end_date/);
});

test("a name- or status-only year update keeps the stored dates", async () => {
  const result = await call(years.updateAcademicYear, { params: { id: 3 }, body: { year_name: "2026-27" } });
  assert.equal(result.code, 200, JSON.stringify(result.body));
  const update = queries.find((q) => /^\s*UPDATE academic_years/.test(q.sql));
  assert.deepEqual(update.params.slice(1, 3), ["2026-01-01", "2026-12-31"]);
});

test("impossible or malformed year dates are rejected", async () => {
  for (const start_date of ["2027-02-30", "not-a-date", "2027-1-5"]) {
    const result = await call(years.createAcademicYear, { body: { year_name: "X", start_date, end_date: "2027-12-31" } });
    assert.equal(result.code, 400, start_date);
  }
});

test("year deactivation checks only columns that exist", async () => {
  assert.equal((await call(years.updateAcademicYear, { params: { id: 3 }, body: { status: "Inactive" } })).code, 200);
  state.used.add("academic_calendar_events.academic_year_id");
  assert.equal((await call(years.updateAcademicYear, { params: { id: 3 }, body: { status: "Inactive" } })).code, 409);
});

test("semester list rejects a malformed department filter", async () => {
  assert.equal((await call(semesters.getAllSemesters, { query: { department_id: "abc" } })).code, 400);
});

test("a duplicate semester number answers 409, an inactive department 400", async () => {
  state.insertError = Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" });
  assert.equal((await call(semesters.createSemester, { body: { department_id: 2, semester_number: 1 } })).code, 409);
  state.insertError = null;
  assert.equal((await call(semesters.createSemester, { body: { department_id: 9, semester_number: 1 } })).code, 400);
  assert.equal((await call(semesters.createSemester, { body: { department_id: 2, semester_number: 2 } })).code, 201);
});

test("a semester in use cannot move to another department; an unused one can", async () => {
  state.used.add("courses.semester_id");
  const moved = await call(semesters.updateSemester, { params: { id: 5 }, body: { department_id: 4 } });
  assert.equal(moved.code, 409);
  assert.equal((await call(semesters.updateSemester, { params: { id: 5 }, body: { semester_name: "First" } })).code, 200);
  state.used.clear();
  assert.equal((await call(semesters.updateSemester, { params: { id: 5 }, body: { department_id: 4 } })).code, 200);
});

test("an unused semester can be deactivated (no query on missing columns)", async () => {
  assert.equal((await call(semesters.updateSemester, { params: { id: 5 }, body: { status: "Inactive" } })).code, 200);
});

test("programs, batches and sections in use keep their parent", async () => {
  state.used.add("batches.program_id");
  assert.equal((await call(structure.programs.update, { params: { id: 7 }, body: { department_id: 4 } })).code, 409);
  assert.equal((await call(structure.programs.update, { params: { id: 7 }, body: { department_id: 2, program_name: "Renamed" } })).code, 200);

  state.used.add("sections.batch_id");
  assert.equal((await call(structure.batches.update, { params: { id: 8 }, body: { program_id: 70 } })).code, 409);

  state.used.add("student_enrollments.section_id");
  assert.equal((await call(structure.sections.update, { params: { id: 9 }, body: { semester_id: 6 } })).code, 409);
  assert.equal((await call(structure.sections.update, { params: { id: 9 }, body: { batch_id: 80 } })).code, 409);

  state.used.clear();
  assert.equal((await call(structure.programs.update, { params: { id: 7 }, body: { department_id: 4 } })).code, 200);
  assert.equal((await call(structure.sections.update, { params: { id: 9 }, body: { semester_id: 6 } })).code, 200);
});
