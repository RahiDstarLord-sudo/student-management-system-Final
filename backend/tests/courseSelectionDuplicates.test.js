const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const controller = require("../src/controllers/studentCourseSelectionController");

// Audit entries go through db.query; record them here instead of reaching a database.
const auditWrites = [];
db.query = (sql, params, cb) => {
  if (/INSERT INTO audit_logs/.test(sql)) auditWrites.push(params);
  if (typeof cb === "function") cb(null, { insertId: 1 });
};

// Student S1 (department 1) already has course 1 selected this academic year.
function fakeConnection(selectedCourseIds, inserted) {
  return {
    beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
    query: async (sql, params) => {
      if (/FROM students/.test(sql)) return [[{ department_id: 1, status: "Active" }]];
      if (/FROM academic_years/.test(sql)) return [[{ id: 1 }]];
      if (/FROM semesters/.test(sql)) return [[{ id: 1 }]];
      if (/FROM course_selection_requests/.test(sql)) return [[]];
      if (/FROM courses/.test(sql)) return [params.slice(0, -2).map((id) => ({ id }))];
      if (/FROM course_selections/.test(sql)) return [selectedCourseIds.map((id) => ({ course_id: id }))];
      if (/INSERT INTO course_selection_requests/.test(sql)) return [{ insertId: 9 }];
      if (/INSERT INTO course_selection_request_items/.test(sql)) { inserted.push(...params.filter((_, i) => i % 2 === 1)); return [{}]; }
      return [[]];
    },
  };
}
function call(handler, req) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler(req, res);
  });
}
const student = { id: 5, role: "student", studentId: "S1" };

test("courses already selected this year are left out of a new request", async () => {
  const inserted = [];
  db.promise = () => ({ getConnection: async () => fakeConnection([1], inserted) });
  const r = await call(controller.saveCourseSelection, { user: student, body: { semesterId: 1, courseIds: [1, 2] } });
  assert.equal(r.code, 201);
  assert.deepEqual(r.body.pendingCourseIds, [2]);
  assert.deepEqual(inserted, [2]);
  assert.equal(auditWrites.length, 1, "the request is recorded in the audit log");
});

test("a request with only already selected courses is refused", async () => {
  const inserted = [];
  db.promise = () => ({ getConnection: async () => fakeConnection([1, 2], inserted) });
  const r = await call(controller.saveCourseSelection, { user: student, body: { semesterId: 1, courseIds: [1, 2] } });
  assert.equal(r.code, 409);
  assert.deepEqual(inserted, []);
});

test("a rejection reason must be text of at most 500 characters", async () => {
  const admin = { id: 1, role: "admin" };
  const long = await call(controller.rejectCourseSelectionRequest, { user: admin, params: { requestId: "3" }, body: { remarks: "x".repeat(501) } });
  assert.equal(long.code, 400);
  const notText = await call(controller.rejectCourseSelectionRequest, { user: admin, params: { requestId: "3" }, body: { remarks: 5 } });
  assert.equal(notText.code, 400);
});