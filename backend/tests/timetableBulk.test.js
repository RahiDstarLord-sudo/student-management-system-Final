const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const { createTimetableBulk } = require("../src/controllers/timetableController");

const call = (body) => new Promise((resolve) => {
  const res = { statusCode: 200, headersSent: false, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ code: this.statusCode, body: b }); return this; } };
  createTimetableBulk({ body, user: { id: 1 }, headers: {} }, res);
});
const base = { semester: "Semester 1", academic_year: "2026", version_id: 7, start_time: "08:00", end_time: "09:00" };

test("bulk add needs one to seven real days and a Draft version, before touching the database", async () => {
  let touched = false;
  const original = db.promise;
  db.promise = () => ({ getConnection: async () => { touched = true; throw new Error("no database"); } });
  try {
    assert.equal((await call({ ...base, days: [] })).code, 400);
    assert.equal((await call({ ...base, days: ["Funday"] })).code, 400);
    assert.equal((await call({ ...base, days: "Monday" })).code, 400);
    assert.equal((await call({ ...base, version_id: null, days: ["Monday"] })).code, 400);
    assert.equal((await call({ ...base, start_time: "10:00", end_time: "09:00", days: ["Monday"] })).code, 400);
    assert.equal(touched, false);
  } finally { db.promise = original; }
});

test("a failing day rolls back every day and names the day", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => calls.push("BEGIN"), commit: async () => calls.push("COMMIT"), rollback: async () => calls.push("ROLLBACK"), release: () => {},
    query: async (sql) => {
      calls.push(sql);
      if (/GET_LOCK|RELEASE_LOCK/.test(sql)) return [[{ acquired: 1 }]];
      if (/FROM timetable_versions tv/.test(sql)) return [[{ id: 7, status: "draft", year_name: "2026", semester_name: "Semester 1", department_id: 1, academic_year_id: 2, semester_id: 1, year_start: "2026-01-01", year_end: "2026-12-31" }]];
      if (/FROM timetable_entries\s+WHERE day_of_week = \?/.test(sql)) {
        const n = calls.filter((c) => typeof c === "string" && /FROM timetable_entries\s+WHERE day_of_week = \?/.test(c)).length;
        return [n === 2 ? [{ id: 1, teacher_id: null, room: "R1", room_id: null, section_id: null }] : []];
      }
      if (/INSERT INTO timetable_entries/.test(sql)) return [{ insertId: 50 }];
      return [[]];
    },
  };
  const original = db.promise;
  db.promise = () => ({ getConnection: async () => connection });
  try {
    const r = await call({ ...base, version_id: null, days: ["Monday"] }); // guard
    assert.equal(r.code, 400);
    const res = await call({ ...base, room: "R1", days: ["Monday", "Tuesday"] });
    assert.equal(res.code, 409);
    assert.equal(res.body.day, "Tuesday");
    assert.match(res.body.error, /^Tuesday: This room is already booked/);
    assert.ok(calls.includes("ROLLBACK") && !calls.includes("COMMIT"));
    assert.ok(calls.some((c) => typeof c === "string" && /RELEASE_LOCK/.test(c)), "the lock is released");
  } finally { db.promise = original; }
});

test("bulk add runs the same checks as a single entry, including workload", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "timetableController.js"), "utf8");
  const bulk = src.slice(src.indexOf("async function createTimetableBulk"));
  for (const check of ["validateRoomAndSection", "validateEntryAssignment", "findTimetableConflict", "findPublishedResourceConflict", "findTeacherAvailabilityConflict", "findWorkloadConflict"]) {
    assert.match(bulk, new RegExp(`await ${check}\\(connection, v\\)`), check);
  }
  const routes = fs.readFileSync(path.join(__dirname, "..", "src", "routes", "timetableRoutes.js"), "utf8");
  assert.ok(routes.indexOf('"/bulk"') < routes.indexOf('"/:id"'));
});
