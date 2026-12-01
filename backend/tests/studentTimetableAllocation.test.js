const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const { getMyTimetable } = require("../src/controllers/studentTimetableController");
const { localDate } = require("../src/utils/dateUtils");
const { updateAllocation } = require("../src/controllers/studentSectionAllocationController");

function createRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("student timetable only reads published versions of the student's own department", () => {
  const originalQuery = db.query;
  let captured = null;

  db.query = (sql, params, callback) => {
    captured = { sql, params };
    callback(null, []);
  };

  try {
    const res = createRes();
    getMyTimetable({ user: { studentId: "GC-2026-001" } }, res);

    assert.ok(captured, "expected a database query");
    assert.match(captured.sql, /INNER JOIN students stu/);
    assert.match(captured.sql, /tv\.department_id\s*=\s*stu\.department_id/);
    assert.match(captured.sql, /tv\.status\s*=\s*'published'/);
    assert.deepEqual(captured.params, ["GC-2026-001", localDate(), localDate()]);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.count, 0);
  } finally {
    db.query = originalQuery;
  }
});

test("student timetable rejects a request without a student identity", () => {
  const res = createRes();
  getMyTimetable({ user: {} }, res);
  assert.equal(res.statusCode, 403);
});

test("section allocation update returns 400 when the request body is missing", async () => {
  const res = createRes();
  await updateAllocation({ params: { enrollmentId: "5" } }, res);
  assert.equal(res.statusCode, 400);
});

test("section allocation update does not clear a section when section_id is omitted", async () => {
  const res = createRes();
  await updateAllocation({ params: { enrollmentId: "5" }, body: {} }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /section_id is required/);
});

test("section allocation update validates the enrollment id", async () => {
  const res = createRes();
  await updateAllocation({ params: { enrollmentId: "abc" }, body: { section_id: null } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /Invalid enrollment ID/);
});
