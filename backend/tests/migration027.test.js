const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

test("migration 027 adds only the four confirmed teacher and marks foreign keys", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "database", "migrations", "027_add_teacher_and_marks_foreign_keys.sql"), "utf8")
    .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  const adds = [...sql.matchAll(/ADD CONSTRAINT `(\w+)` FOREIGN KEY IF NOT EXISTS \(`(\w+)`\) REFERENCES `(\w+)`/g)].map((m) => m.slice(1).join(":"));
  assert.deepEqual(adds, [
    "fk_exam_results_entered_by:entered_by:users",
    "fk_leave_requests_teacher:teacher_id:teachers",
    "fk_tpr_teacher:teacher_id:teachers",
    "fk_timetable_entry_teacher:teacher_id:teachers",
  ]);
  assert.equal((sql.match(/ADD CONSTRAINT/g) || []).length, 4);
  assert.doesNotMatch(sql, /^\s*(DROP|DELETE|UPDATE|INSERT|TRUNCATE)\b/im);
});