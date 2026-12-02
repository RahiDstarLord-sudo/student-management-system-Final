const { test } = require("node:test");
const assert = require("node:assert/strict");

let activeState;

const mockDb = {
  query(sql, params, callback) {
    const done = typeof params === "function" ? params : callback;
    if (done) done(null, { insertId: 1 });
  },
  promise() {
    return {
      async getConnection() {
        return activeState.connection;
      },
      async query(sql, params) {
        activeState.queries.push({
          sql: sql.replace(/\s+/g, " ").trim(),
          params,
        });

        if (activeState.failAt === "rejectQuery") {
          throw new Error("Simulated rejection database failure");
        }

        return [activeState.rejectResult, []];
      },
    };
  },
};

const dbPath = require.resolve("../src/config/db");

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: mockDb,
};

const controller = require("../src/controllers/studentCourseSelectionController");

function createHarness({
  request = {
    id: 12,
    student_id: "GC-2026-TEST",
    academic_year_id: 1,
    semester_id: 2,
    status: "Pending",
  },
  items = [{ course_id: 10 }, { course_id: 11 }],
  failAt = null,
  rejectAffectedRows = 1,
  student = { department_id: 3, status: "Active", registration_status: "approved" },
  validCourseIds = null,
} = {}) {
  const state = {
    began: false,
    committed: false,
    rolledBack: false,
    released: false,
    queries: [],
    failAt,
    rejectResult: { affectedRows: rejectAffectedRows },
  };

  state.connection = {
    async beginTransaction() {
      state.began = true;
    },

    async query(sql, params) {
      const normalized = sql.replace(/\s+/g, " ").trim();
      state.queries.push({ sql: normalized, params });

      if (normalized.startsWith("SELECT * FROM course_selection_requests")) {
        return [request ? [request] : [], []];
      }

      if (normalized.startsWith("SELECT course_id FROM course_selection_request_items")) {
        return [items, []];
      }

      if (normalized.startsWith("SELECT department_id, status, registration_status FROM students")) {
        return [student ? [student] : [], []];
      }

      if (normalized.startsWith("SELECT c.id FROM courses c")) {
        const ids = validCourseIds || items.map((item) => item.course_id);
        return [ids.map((id) => ({ id })), []];
      }

      if (normalized.startsWith("INSERT INTO course_selections")) {
        if (failAt === "courseSelection") {
          throw new Error("Simulated course selection failure");
        }
        return [{ affectedRows: 1 }, []];
      }

      if (normalized.startsWith("INSERT INTO student_enrollments")) {
        if (failAt === "enrollment") {
          throw new Error("Simulated enrollment failure");
        }
        return [{ affectedRows: 1 }, []];
      }

      if (normalized.startsWith("UPDATE course_selection_requests")) {
        if (failAt === "requestUpdate") {
          throw new Error("Simulated request update failure");
        }
        return [{ affectedRows: 1 }, []];
      }

      // Registration rules (credit limit and prerequisites, Block BQ).
      if (normalized.startsWith("SELECT course_id FROM course_selections")) {
        return [[], []];
      }

      if (normalized.startsWith("SELECT id, course_code, credits FROM courses")) {
        return [params.map((id) => ({ id, course_code: `C${id}`, credits: state.courseCredits ?? 3 })), []];
      }

      if (normalized.startsWith("SELECT setting_value FROM system_settings")) {
        return [[{ setting_value: "21" }], []];
      }

      if (normalized.startsWith("SELECT p.course_id")) {
        return [[], []];
      }

      // Automatic section allocation (Block BS).
      if (normalized.startsWith("SELECT id, section_id FROM student_enrollments")) {
        return [[{ id: 7, section_id: null }], []];
      }

      if (normalized.startsWith("SELECT s.id, s.section_code")) {
        return [state.sections ?? [{ id: 4, section_code: "A", capacity: 40, batch_id: 2, filled: 12 }], []];
      }

      if (normalized.startsWith("INSERT INTO sections")) {
        state.openedSection = params;
        return [{ insertId: 5 }, []];
      }

      if (normalized.startsWith("UPDATE student_enrollments SET section_id")) {
        state.placedIn = params[0];
        return [{ affectedRows: 1 }, []];
      }

      throw new Error(`Unexpected query: ${normalized}`);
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

  activeState = state;

  const req = {
    params: { requestId: "12" },
    user: { id: 99, role: "admin" },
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

  return { req, response, state };
}

test("approves a pending request and creates course selections and enrollment", async () => {
  const h = createHarness();

  await controller.approveCourseSelectionRequest(h.req, h.response);

  assert.equal(h.response.statusCode, 200);
  assert.equal(h.response.body.success, true);
  assert.equal(h.state.began, true);
  assert.equal(h.state.committed, true);
  assert.equal(h.state.rolledBack, false);
  assert.equal(h.state.released, true);

  assert.equal(
    h.state.queries.filter((q) => q.sql.startsWith("INSERT INTO course_selections")).length,
    2
  );

  assert.equal(
    h.state.queries.filter((q) => q.sql.startsWith("INSERT INTO student_enrollments")).length,
    1
  );

  assert.ok(
    h.state.queries.some((q) =>
      q.sql.includes("SET status = 'Approved'")
    )
  );
});

test("returns 400 for an invalid request ID without opening a transaction", async () => {
  const h = createHarness();
  h.req.params.requestId = "invalid";

  await controller.approveCourseSelectionRequest(h.req, h.response);

  assert.equal(h.response.statusCode, 400);
  assert.equal(h.state.began, false);
  assert.equal(h.state.released, false);
});

test("returns 404 and rolls back when the request does not exist", async () => {
  const h = createHarness({ request: null });

  await controller.approveCourseSelectionRequest(h.req, h.response);

  assert.equal(h.response.statusCode, 404);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.committed, false);
  assert.equal(h.state.released, true);
});

test("returns 409 when the request has already been reviewed", async () => {
  const h = createHarness({
    request: {
      id: 12,
      student_id: "GC-2026-TEST",
      academic_year_id: 1,
      semester_id: 2,
      status: "Approved",
    },
  });

  await controller.approveCourseSelectionRequest(h.req, h.response);

  assert.equal(h.response.statusCode, 409);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.committed, false);
  assert.equal(h.state.released, true);
});

test("returns 400 and rolls back when a request has no course items", async () => {
  const h = createHarness({ items: [] });

  await controller.approveCourseSelectionRequest(h.req, h.response);

  assert.equal(h.response.statusCode, 400);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.committed, false);
  assert.equal(h.state.released, true);
});

test("rolls back approval when course selection insertion fails", async () => {
  const h = createHarness({ failAt: "courseSelection" });
  const originalError = console.error;
  console.error = () => {};

  try {
    await controller.approveCourseSelectionRequest(h.req, h.response);
  } finally {
    console.error = originalError;
  }

  assert.equal(h.response.statusCode, 500);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.committed, false);
  assert.equal(h.state.released, true);
});

test("rolls back approval when enrollment insertion fails", async () => {
  const h = createHarness({ failAt: "enrollment" });
  const originalError = console.error;
  console.error = () => {};

  try {
    await controller.approveCourseSelectionRequest(h.req, h.response);
  } finally {
    console.error = originalError;
  }

  assert.equal(h.response.statusCode, 500);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.committed, false);
  assert.equal(h.state.released, true);
});

test("rejects a pending request successfully", async () => {
  const h = createHarness();

  await controller.rejectCourseSelectionRequest(h.req, h.response);

  assert.equal(h.response.statusCode, 200);
  assert.equal(h.response.body.success, true);
  assert.ok(
    h.state.queries[0].sql.includes("status = 'Rejected'")
  );
  assert.ok(
    h.state.queries[0].sql.includes("AND status = 'Pending'")
  );
});

test("returns 404 when no pending request can be rejected", async () => {
  const h = createHarness({ rejectAffectedRows: 0 });

  await controller.rejectCourseSelectionRequest(h.req, h.response);

  assert.equal(h.response.statusCode, 404);
  assert.equal(h.response.body.error, "Pending course selection request not found");
});

test("returns 500 when rejection database query fails", async () => {
  const h = createHarness({ failAt: "rejectQuery" });
  const originalError = console.error;
  console.error = () => {};

  try {
    await controller.rejectCourseSelectionRequest(h.req, h.response);
  } finally {
    console.error = originalError;
  }

  assert.equal(h.response.statusCode, 500);
});

test("refuses approval when the student is no longer active, without inserting anything", async () => {
  const h = createHarness({ student: { department_id: 3, status: "Inactive", registration_status: "approved" } });

  await controller.approveCourseSelectionRequest(h.req, h.response);

  assert.equal(h.response.statusCode, 409);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.committed, false);
  assert.equal(h.state.queries.filter((q) => q.sql.startsWith("INSERT")).length, 0);
});

test("refuses approval when a requested course is no longer offered in that semester", async () => {
  const h = createHarness({ validCourseIds: [10] });

  await controller.approveCourseSelectionRequest(h.req, h.response);

  assert.equal(h.response.statusCode, 409);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.queries.filter((q) => q.sql.startsWith("INSERT")).length, 0);
});

test("approval is refused when the courses exceed the credit limit", async () => {
  const h = createHarness();
  h.state.courseCredits = 12;

  await controller.approveCourseSelectionRequest(h.req, h.response);

  assert.equal(h.response.statusCode, 409);
  assert.match(h.response.body.error, /24 credits; the limit is 21/);
  assert.equal(h.state.rolledBack, true);
  assert.equal(h.state.committed, false);
  assert.equal(h.state.queries.filter((q) => q.sql.startsWith("INSERT INTO course_selections")).length, 0);
});

test("approval places the student in the first section with a free seat", async () => {
  const h = createHarness();
  await controller.approveCourseSelectionRequest(h.req, h.response);
  assert.equal(h.response.statusCode, 200);
  assert.equal(h.state.placedIn, 4);
  assert.equal(h.state.openedSection, undefined);
  assert.deepEqual(h.response.body.section, { id: 4, code: "A", created: false });
});

test("approval opens Section B when Section A is full", async () => {
  const h = createHarness();
  h.state.sections = [{ id: 4, section_code: "A", capacity: 40, batch_id: 2, filled: 40 }];
  await controller.approveCourseSelectionRequest(h.req, h.response);
  assert.equal(h.response.statusCode, 200);
  assert.deepEqual(h.state.openedSection, [2, 2, "B", "Section B", 21]);
  assert.equal(h.state.placedIn, 5);
  assert.equal(h.response.body.section.created, true);
  assert.match(h.response.body.message, /Section B \(new section opened\)/);
});
