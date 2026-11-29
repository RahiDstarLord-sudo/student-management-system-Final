const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const approval = require("../src/controllers/resultApprovalController");

test("migration 030 only creates the approval table", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "database", "migrations", "030_exam_result_approvals.sql"), "utf8");
  const statements = sql.replace(/--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);
  assert.equal(statements.length, 1);
  assert.match(statements[0], /^CREATE TABLE IF NOT EXISTS `exam_result_approvals`/);
  assert.match(sql, /UNIQUE KEY `uq_exam_result_approval_course` \(`exam_course_id`\)/);
  assert.doesNotMatch(sql, /^\s*(DROP|DELETE|UPDATE|ALTER|TRUNCATE|INSERT)\b/im);
});

function call(handler, body, params) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler({ body, params, user: { id: 1 }, teacher: { id: 3 }, headers: {}, ip: "127.0.0.1" }, res);
  });
}

function withStatus(status, published = 0) {
  const updates = [];
  db.promise = () => ({
    getConnection: async () => ({
      release: () => {},
      query: async (sql, params) => {
        if (/FROM exam_courses ec INNER JOIN examinations e/.test(sql)) return [[{ id: 4, examination_id: 2, course_id: 7, course_code: "C", exam_status: "Ongoing", is_published: published }]];
        if (/FROM exam_result_approvals WHERE exam_course_id/.test(sql)) return [status ? [{ status, review_note: null }] : []];
        if (/^\s*UPDATE exam_result_approvals/.test(sql)) { updates.push(params); return [{ affectedRows: 1 }]; }
        return [[]];
      },
    }),
  });
  db.query = (sql, params, cb) => { (typeof params === "function" ? params : cb)(null, []); };
  return updates;
}

test("only submitted results are approved, and a return needs a note", async () => {
  withStatus(null);
  assert.equal((await call(approval.approveResults, {}, { examCourseId: 4 })).code, 409);
  withStatus("Returned");
  assert.equal((await call(approval.approveResults, {}, { examCourseId: 4 })).code, 409);
  const updates = withStatus("Submitted");
  assert.equal((await call(approval.approveResults, {}, { examCourseId: 4 })).code, 200);
  assert.equal(updates[0][0], "Approved");
  withStatus("Submitted");
  assert.equal((await call(approval.returnResults, { note: "no" }, { examCourseId: 4 })).code, 400);
  assert.equal((await call(approval.returnResults, { note: "Recheck question 4" }, { examCourseId: 4 })).code, 200);
  withStatus("Approved", 1);
  assert.equal((await call(approval.returnResults, { note: "Recheck question 4" }, { examCourseId: 4 })).code, 409);
});

test("marks and participation are locked while results are submitted or approved", () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, "..", "src", "controllers", f), "utf8");
  for (const f of ["teacherMarksController.js", "examMarksController.js", "examResultController.js", "examScheduleController.js"]) {
    assert.match(read(f), /\["Submitted", "Approved"\]\.includes\(/, f);
    assert.match(read(f), /LEFT JOIN exam_result_approvals ra ON ra\.exam_course_id = ec\.id/, f);
  }
  assert.match(read("examResultsWorkflowController.js"), /Every course must be approved before results are published/);
});
