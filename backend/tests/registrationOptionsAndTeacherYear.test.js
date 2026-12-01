const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const registration = require("../src/controllers/registrationController");

function respond(handler, req) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler(req, res);
  });
}

test("registration options return academic year dates as YYYY-MM-DD text", async () => {
  const seen = [];
  db.promise = () => ({ query: async (sql) => { seen.push(sql); return [[]]; } });
  const result = await respond(registration.getRegistrationOptions, {});
  assert.equal(result.code, 200);
  const yearSql = seen.find((sql) => /FROM academic_years/.test(sql));
  assert.match(yearSql, /DATE_FORMAT\(start_date, '%Y-%m-%d'\) AS start_date/);
  assert.match(yearSql, /DATE_FORMAT\(end_date, '%Y-%m-%d'\) AS end_date/);
});

function teacherHarness({ yearActive }) {
  const state = { committed: false, rolledBack: false, inserts: 0 };
  const connection = {
    async beginTransaction() {},
    async commit() { state.committed = true; },
    async rollback() { state.rolledBack = true; },
    release() {},
    async query(sql) {
      const q = sql.replace(/\s+/g, " ").trim();
      if (q.startsWith("SELECT id, teacher_id, user_id, email, registration_status FROM teachers")) {
        return [[{ id: 4, teacher_id: "GCT-2026-AB", user_id: 9, email: "t@example.com", registration_status: "pending" }]];
      }
      if (q.startsWith("SELECT id, email, role, status FROM users")) return [[{ id: 9, email: "t@example.com", role: "teacher", status: "suspended" }]];
      if (q.startsWith("SELECT department_name FROM departments")) return [[{ department_name: "CSE" }]];
      if (q.startsWith("SELECT c.id, c.department_id, c.semester_id")) return [[{ id: 11, department_id: 1, semester_id: 2 }]];
      if (q.startsWith("SELECT id FROM academic_years WHERE id = ?")) return [yearActive ? [{ id: 5 }] : []];
      if (q.startsWith("INSERT INTO teacher_courses")) { state.inserts++; return [{ affectedRows: 1 }]; }
      return [{ affectedRows: 1 }];
    },
  };
  const handler = registration.createApproveRegistrationHandler({
    dbClient: { promise: () => ({ getConnection: async () => connection }) },
    auditLogger: () => {},
  });
  return { state, handler };
}

const teacherReq = (academicYearId) => ({
  params: { type: "teacher", id: "GCT-2026-AB" },
  body: { departmentId: 1, designation: "Lecturer", courseIds: [11], academicYearId },
  user: { id: 1 },
});

test("teacher approval refuses an unknown or inactive academic year with 400, not a database error", async () => {
  const { state, handler } = teacherHarness({ yearActive: false });
  const result = await respond(handler, teacherReq(999));
  assert.equal(result.code, 400);
  assert.equal(state.rolledBack, true);
  assert.equal(state.committed, false);
  assert.equal(state.inserts, 0);
});

test("teacher approval with an active academic year assigns the courses", async () => {
  const { state, handler } = teacherHarness({ yearActive: true });
  const result = await respond(handler, teacherReq(5));
  assert.equal(result.code, 200, JSON.stringify(result.body));
  assert.equal(state.committed, true);
  assert.equal(state.inserts, 1);
});
