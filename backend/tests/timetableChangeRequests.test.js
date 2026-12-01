const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const { parseProposal, createMyRequest, rejectRequest } = require("../src/controllers/timetableRequestController");

const call = (handler, req) => new Promise((resolve) => {
  const res = { statusCode: 200, headersSent: false, set() { return this; }, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ code: this.statusCode, body: b }); return this; } };
  handler(req, res);
});

test("a request names the class, a day, a start before the end and a reason of 5-500 characters", () => {
  const ok = parseProposal({ timetable_entry_id: 4, proposed_day: "Thursday", proposed_start: "10:00", proposed_end: "11:00", reason: "Meeting clash" });
  assert.deepEqual(ok, { entryId: 4, day: "Thursday", start: "10:00", end: "11:00", roomId: null, reason: "Meeting clash" });
  assert.ok(parseProposal({ ...ok, timetable_entry_id: 0 }).error);
  assert.ok(parseProposal({ timetable_entry_id: 4, proposed_day: "Funday", proposed_start: "10:00", proposed_end: "11:00", reason: "Meeting clash" }).error);
  assert.ok(parseProposal({ timetable_entry_id: 4, proposed_day: "Monday", proposed_start: "11:00", proposed_end: "10:00", reason: "Meeting clash" }).error);
  assert.ok(parseProposal({ timetable_entry_id: 4, proposed_day: "Monday", proposed_start: "10:00", proposed_end: "11:00", reason: "x" }).error);
});

test("a teacher can only ask to move a class of their own", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => {}, commit: async () => { throw new Error("must not commit"); }, rollback: async () => { calls.push("rollback"); }, release: () => {},
    query: async (sql) => { calls.push(sql); if (/FROM timetable_entries tt/.test(sql)) return [[{ id: 4, teacher_id: 99, version_status: "published", year_end: "2099-12-31" }]]; return [[]]; },
  };
  const original = db.promise;
  db.promise = () => ({ getConnection: async () => connection });
  try {
    const r = await call(createMyRequest, { body: { timetable_entry_id: 4, proposed_day: "Thursday", proposed_start: "10:00", proposed_end: "11:00", reason: "Meeting clash" }, teacher: { id: 3 }, user: { id: 9 } });
    assert.equal(r.code, 403);
    assert.ok(calls.includes("rollback"));
    assert.ok(!calls.some((s) => /INSERT INTO timetable_change_requests/.test(s)));
  } finally { db.promise = original; }
});

test("rejecting needs a reason for the teacher", async () => {
  const r = await call(rejectRequest, { params: { id: "5" }, body: { review_note: "no" }, user: { id: 1 } });
  assert.equal(r.code, 400);
});

test("approval moves the class only after the same checks as any timetable entry, under the timetable lock", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "timetableRequestController.js"), "utf8");
  for (const check of ["validateRoomAndSection", "findTimetableConflict", "findPublishedResourceConflict", "findTeacherAvailabilityConflict", "findWorkloadConflict"]) {
    assert.match(src, new RegExp(`await ${check}\\(connection`), check);
  }
  const approve = src.slice(src.indexOf("async function approveRequest"));
  assert.ok(approve.indexOf("acquireTimetableWriteLock") < approve.indexOf("checkMove("), "lock before checks");
  assert.ok(approve.indexOf("checkMove(") < approve.indexOf("UPDATE timetable_entries"), "checks before the move");
  assert.match(approve, /status = 'approved'/);
  // migration 018 created the table; 034 only adds columns
  const sql = fs.readFileSync(path.join(__dirname, "..", "database", "migrations", "034_timetable_change_requests.sql"), "utf8");
  assert.ok(!/CREATE TABLE/i.test(sql));
  assert.match(sql, /ADD COLUMN IF NOT EXISTS `current_day`/);
});
