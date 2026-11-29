const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const {
  publishTimetableVersion,
} = require("../src/controllers/timetableVersionController");

function createResponse() {
  return {
    statusCode: 200,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };
}

function createFakeConnection(entry, enrolledCount = 0) {
  const calls = [];

  return {
    calls,

    async query(sql) {
      calls.push(sql);

      if (sql.includes("GET_LOCK")) return [[{ acquired: 1 }], []];

      if (sql.includes("FROM timetable_versions WHERE id")) {
        return [[{
          id: 7,
          status: "draft",
          department_id: 1,
          academic_year_id: 2,
          semester_id: 3,
        }], []];
      }

      if (sql.includes("COUNT(*) AS total")) {
        return [[{ total: 1 }], []];
      }

      if (sql.includes("AS first_entry")) return [[], []];

      if (sql.includes("FROM timetable_entries WHERE version_id = ? ORDER BY id")) return [[], []];

      if (sql.includes("SELECT tt.id, tt.section_id")) {
        return [[entry], []];
      }

      if (sql.includes("FROM student_enrollments")) {
        return [[{ enrolled_count: enrolledCount }], []];
      }

      if (sql.includes("teacher_availability")) return [[], []];

      if (sql.includes("RELEASE_LOCK")) return [[{ released: 1 }], []];

      return [{ affectedRows: 1 }, []];
    },

    async beginTransaction() {
      calls.push("BEGIN");
    },

    async rollback() {
      calls.push("ROLLBACK");
    },

    async commit() {
      calls.push("COMMIT");
    },

    release() {
      calls.push("RELEASE_CONNECTION");
    },
  };
}

async function runPublishTest(entry, enrolledCount = 0) {
  const connection = createFakeConnection(entry, enrolledCount);
  const originalPromise = db.promise;

  db.promise = () => ({
    getConnection: async () => connection,
  });

  const req = {
    params: { id: "7" },
    user: { id: 99 },
  };

  const res = createResponse();

  try {
    await publishTimetableVersion(req, res);
  } finally {
    db.promise = originalPromise;
  }

  return { res, connection };
}

test("publish rejects section capacity conflicts and rolls back", async () => {
  const { res, connection } = await runPublishTest({
    id: 101,
    section_id: 5,
    room_id: null,
    session_type: "lecture",
    section_capacity: 30,
    section_status: "active",
    room_capacity: null,
    room_status: null,
  }, 35);

  assert.equal(res.statusCode, 409);
  assert.ok(res.payload.conflicts.some(
    item => item.conflict_type === "section_capacity"
  ));
  assert.ok(connection.calls.includes("ROLLBACK"));
  assert.ok(!connection.calls.includes("COMMIT"));
});

test("publish rejects room capacity conflicts and rolls back", async () => {
  const { res, connection } = await runPublishTest({
    id: 102,
    section_id: 5,
    room_id: 10,
    session_type: "lecture",
    section_capacity: 50,
    section_status: "active",
    room_code: "R-101",
    room_type: "classroom",
    room_capacity: 30,
    room_status: "active",
  }, 35);

  assert.equal(res.statusCode, 409);
  assert.ok(res.payload.conflicts.some(
    item => item.conflict_type === "room_capacity"
  ));
  assert.ok(connection.calls.includes("ROLLBACK"));
  assert.ok(!connection.calls.includes("COMMIT"));
});

test("publish rejects lab sessions assigned to non-laboratory rooms", async () => {
  const { res, connection } = await runPublishTest({
    id: 103,
    section_id: null,
    room_id: 10,
    session_type: "lab",
    section_capacity: null,
    section_status: null,
    room_code: "R-101",
    room_type: "classroom",
    room_capacity: 50,
    room_status: "active",
  });

  assert.equal(res.statusCode, 409);
  assert.ok(res.payload.conflicts.some(
    item => item.conflict_type === "lab_room_compatibility"
  ));
  assert.ok(connection.calls.includes("ROLLBACK"));
  assert.ok(!connection.calls.includes("COMMIT"));
});
