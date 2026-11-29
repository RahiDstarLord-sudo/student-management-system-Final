const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "src", "controllers");

function functionBody(file, name) {
  const src = fs.readFileSync(path.join(dir, file), "utf8");
  const match = new RegExp("(?:async\\s+)?function\\s+" + name + "\\s*\\(").exec(src);
  assert.ok(match, `${name} not found in ${file}`);
  const start = src.indexOf("{", match.index);
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") depth++;
    if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`unbalanced braces in ${name}`);
}

const AUDITED = [
  ["attendanceController.js", "saveAttendance"],
  ["attendanceController.js", "saveTeacherAttendance"],
  ["attendanceController.js", "correctAttendanceSession"],
  ["resultApprovalController.js", "submit"],
  ["resultApprovalController.js", "review"],
  ["feeController.js", "createAdjustment"],
  ["feeController.js", "createSemesterFees"],
  ["examinationController.js", "updateExamination"],
  ["studentCourseSelectionController.js", "approveCourseSelectionRequest"],
  ["studentCourseSelectionController.js", "rejectCourseSelectionRequest"],
  ["studentSectionAllocationController.js", "updateAllocation"],
  ["noticeController.js", "createNotice"],
  ["messageController.js", "deliver"],
  ["messageController.js", "deleteMessage"],
  ["noticeController.js", "updateNotice"],
  ["noticeController.js", "publishNotice"],
  ["noticeController.js", "archiveNotice"],
];

for (const [file, name] of AUDITED) {
  test(`${name} writes an audit log entry`, () => {
    assert.match(functionBody(file, name), /writeAuditLog\(req,/);
  });
}