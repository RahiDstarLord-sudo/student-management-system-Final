const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  createApproveRegistrationHandler,
} = require("../src/controllers/registrationController");

function createHarness({ failAt = null } = {}) {
  const state = {
    began: false,
    committed: false,
    rolledBack: false,
    released: false,
    auditLogs: [],
    queries: [],
  };

  const connection = {
    async beginTransaction() {
      state.began = true;
    },

    async query(sql) {
      const normalized = sql.replace(/\s+/g, " ").trim();
      state.queries.push(normalized);

      if (normalized.startsWith("SELECT student_id, name, email")) {
        return [[{
          student_id: "GC-2026-TEST",
          name: "Test Student",
          email: "student@example.com",
          registration_status: "pending",
        }], []];
      }

      if (normalized.startsWith("SELECT id, department_name FROM departments")) {
        return [[{ id: 1, department_name: "CSE" }], []];
      }

      if (normalized.startsWith("SELECT c.id, c.course_name")) {
        return [[{
          id: 10,
          course_name: "Computer Science",
          department_id: 1,
          semester_id: 3,
        }], []];
      }

      if (normalized.startsWith("SELECT id, status FROM users")) {
        return [[{ id: 22, status: "suspended" }], []];
      }

      if (normalized.startsWith("SELECT id FROM academic_years")) {
        return [[{ id: 2 }], []];
      }

      if (normalized.startsWith("SELECT id, department_id, semester_number FROM semesters")) {
        return [[{
          id: 3,
          department_id: 1,
          semester_number: 1,
        }], []];
      }

      if (normalized.startsWith("UPDATE students SET department_id")) {
        return [{ affectedRows: failAt === "studentUpdate" ? 0 : 1 }, []];
      }

      if (normalized.startsWith("INSERT INTO student_enrollments")) {
        return [{ affectedRows: 1 }, []];
      }

      if (normalized.startsWith("INSERT INTO course_selections")) {
        if (failAt === "courseSelectionQuery") {
          throw new Error("Simulated course selection database failure");
        }
        return [{ affectedRows: 1 }, []];
      }

      if (normalized.startsWith("UPDATE users SET status = 'active'")) {
        return [{ affectedRows: failAt === "user" ? 0 : 1 }, []];
      }

      if (normalized.startsWith("UPDATE student_activation_codes")) {
        return [{ affectedRows: failAt === "activationCode" ? 0 : 1 }, []];
      }

      throw new Error(`Unexpected test query: ${normalized}`);
    },

    async commit() {
      state.committed = true;
    },

    async rollback() {
      state.rolledBack = true;
    },

    release() {
      state.released = true;
    },
  };

  const dbClient = {
    promise() {
      return {
        async getConnection() {
          return connection;
        },
      };
    },
  };

  const auditLogger = (_req, entry) => state.auditLogs.push(entry);

  const handler = createApproveRegistrationHandler({
    dbClient,
    auditLogger,
  });

  const req = {
    params: { type: "student", id: "GC-2026-TEST" },
    body: {
      departmentId: 1,
      courseId: 10,
      academicYearId: 2,
      semesterId: 3,
    },
    user: { id: 99 },
  };

  const response = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };

  return { handler, req, response, state };
}

test("rolls back student approval when login account activation fails", async () => {
  const h = createHarness({ failAt: "user" });

  await h.handler(h.req, h.response);

  assert.equal(h.response.statusCode, 409);
  assert.match(h.response.body.error, /login account could not be activated/i);
  assert.equal(h.state.began, true);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.committed, false);
  assert.equal(h.state.released, true);
  assert.equal(h.state.auditLogs.length, 0);
});

test("rolls back student approval when activation code update fails", async () => {
  const h = createHarness({ failAt: "activationCode" });

  await h.handler(h.req, h.response);

  assert.equal(h.response.statusCode, 409);
  assert.match(h.response.body.error, /activation code/i);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.committed, false);
  assert.equal(h.state.released, true);
  assert.equal(h.state.auditLogs.length, 0);
});

test("commits student approval and writes audit log when every step succeeds", async () => {
  const h = createHarness();

  await h.handler(h.req, h.response);

  assert.equal(h.response.statusCode, 200);
  assert.equal(h.response.body.success, true);
  assert.equal(h.state.committed, true);
  assert.equal(h.state.rolledBack, false);
  assert.equal(h.state.released, true);
  assert.equal(h.state.auditLogs.length, 1);
  assert.equal(
    h.state.auditLogs[0].action,
    "STUDENT_REGISTRATION_APPROVED"
  );
});

test("rolls back approval when a database query throws during course selection", async () => {
  const h = createHarness({ failAt: "courseSelectionQuery" });
  const originalError = console.error;
  console.error = () => {};

  try {
    await h.handler(h.req, h.response);
  } finally {
    console.error = originalError;
  }

  assert.equal(h.response.statusCode, 500);
  assert.match(h.response.body.error, /could not approve registration/i);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.committed, false);
  assert.equal(h.state.released, true);
  assert.equal(h.state.auditLogs.length, 0);
});

test("rolls back approval when the pending student record cannot be updated", async () => {
  const h = createHarness({ failAt: "studentUpdate" });

  await h.handler(h.req, h.response);

  assert.equal(h.response.statusCode, 409);
  assert.match(h.response.body.error, /student approval could not be applied/i);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.committed, false);
  assert.equal(h.state.released, true);
  assert.equal(h.state.auditLogs.length, 0);
});
