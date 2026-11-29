const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const { getMyExaminations } = require("../src/controllers/studentExaminationController");

function createRes() {
  return {
    statusCode: 200, body: null, headers: {},
    set(n, v) { this.headers[n] = v; return this; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}

test("rejects a request without a student identity", () => {
  const res = createRes();
  getMyExaminations({ user: {} }, res);
  assert.equal(res.statusCode, 403);
});

test("query is scoped to the student's own selected courses and active enrollment", () => {
  const original = db.query;
  let captured;
  db.query = (sql, params, cb) => { captured = { sql, params }; cb(null, []); };
  try {
    const res = createRes();
    getMyExaminations({ user: { studentId: "GC-2026-001" } }, res);
    assert.deepEqual(captured.params, ["GC-2026-001"]);
    assert.match(captured.sql, /cs\.student_id = \?/);
    assert.match(captured.sql, /selection_status\) = 'selected'/);
    assert.match(captured.sql, /en\.status\) = 'active'/);
    assert.match(captured.sql, /e\.status <> 'Cancelled'/);
    assert.deepEqual(res.body, []);
    assert.equal(res.headers["Cache-Control"], "private, no-store");
  } finally { db.query = original; }
});

test("maps rows to the shape the student portal uses", () => {
  const original = db.query;
  db.query = (sql, params, cb) => cb(null, [{ examination_id: 3, exam_name: "Midterm", exam_type: "Midterm", status: "Upcoming", start_date: "2026-12-10", end_date: "2026-12-20", course_code: "CSE-102", course_name: "Programming" }]);
  try {
    const res = createRes();
    getMyExaminations({ user: { studentId: "GC-2026-001" } }, res);
    assert.deepEqual(res.body[0], { examId: 3, examName: "Midterm", examType: "Midterm", status: "Upcoming", date: "2026-12-10", time: null, room: null, participation: null, endDate: "2026-12-20", code: "CSE-102", courseName: "Programming" });
  } finally { db.query = original; }
});