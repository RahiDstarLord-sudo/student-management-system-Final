const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const db = require("../src/config/db");
const teachers = require("../src/controllers/teacherController");
const availability = require("../src/controllers/teacherAvailabilityController");

let audits;
let promiseQueries;
beforeEach(() => {
  audits = [];
  promiseQueries = [];
  // Callback queries: no pending profile request, inserts succeed, audit entries recorded in memory.
  db.query = (sql, params, cb) => {
    if (typeof params === "function") { cb = params; params = []; }
    if (/INSERT INTO audit_logs/.test(sql)) audits.push(params);
    if (/FROM teacher_profile_requests/.test(sql)) return cb && cb(null, []);
    return cb && cb(null, { insertId: 21, affectedRows: 1 });
  };
  db.promise = () => ({ query: async (sql, params) => { promiseQueries.push(sql); return [[]]; } });
});

function respond(handler, req) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler({ headers: {}, ip: "127.0.0.1", user: { id: 1 }, ...req }, res);
  });
}
const teacherReq = (body) => ({ teacher: { id: 4 }, body });

test("a teacher's date of birth must be a real date that is not in the future", async () => {
  for (const dateOfBirth of ["1990-02-30", "2999-01-01", "1990-13-01"]) {
    const r = await respond(teachers.submitMyTeacherProfile, teacherReq({ name: "T", dateOfBirth }));
    assert.equal(r.code, 400, dateOfBirth);
  }
});

test("a submitted profile change is recorded in the audit log", async () => {
  const r = await respond(teachers.submitMyTeacherProfile, teacherReq({ name: "T", dateOfBirth: "1988-03-15" }));
  assert.equal(r.code, 201, JSON.stringify(r.body));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(audits.length, 1);
  assert.match(JSON.stringify(audits[0]), /TEACHER_PROFILE_SUBMITTED/);
});

test("availability dates must be real calendar dates", async () => {
  const body = { teacher_id: 4, day_of_week: "Monday", start_time: "09:00", end_time: "10:00", availability_type: "available", effective_from: "2026-02-30" };
  const r = await respond(availability.createAvailability, { body });
  assert.equal(r.code, 400);
});

test("availability is listed with YYYY-MM-DD dates", async () => {
  const r = await respond(availability.listAvailability, { query: {} });
  assert.equal(r.code, 200);
  assert.match(promiseQueries[0], /DATE_FORMAT\(ta\.effective_from, '%Y-%m-%d'\) AS effective_from/);
  assert.match(promiseQueries[0], /DATE_FORMAT\(ta\.effective_until, '%Y-%m-%d'\) AS effective_until/);
});

test("the availability page uses the numeric teacher key, not the teacher code", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "..", "frontend", "src", "TeacherAvailabilityPage.jsx"), "utf8");
  assert.match(page, /<option key=\{t\.id\} value=\{t\.id\}>/);
  assert.match(page, /allTeachers\.find\(t => String\(t\.id\) === String\(id\)\)/);
});
