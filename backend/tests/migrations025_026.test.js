const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "database", "migrations");
const code = (file) => fs.readFileSync(path.join(dir, file), "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

test("migration 025 drops only the duplicate that server.js does not manage", () => {
  const sql = code("025_drop_duplicate_attendance_unique_key.sql").trim();
  assert.equal(sql, "ALTER TABLE `attendance_records` DROP INDEX IF EXISTS `unique_attendance_session_student`;");
  const server = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  assert.ok(!server.includes("unique_attendance_session_student"), "server.js must not manage the dropped key");
});

test("migration 026 only adds re-runnable, uniquely named foreign keys", () => {
  const sql = code("026_add_missing_foreign_keys.sql");
  const adds = [...sql.matchAll(/ADD CONSTRAINT `(\w+)` FOREIGN KEY IF NOT EXISTS \(`\w+`\) REFERENCES `\w+` \(`\w+`\)[^,;]*ON UPDATE CASCADE/g)].map((m) => m[1]);
  assert.equal(adds.length, 12);
  assert.equal(new Set(adds).size, adds.length);
  assert.equal((sql.match(/ADD CONSTRAINT/g) || []).length, adds.length, "every constraint must use FOREIGN KEY IF NOT EXISTS and ON UPDATE CASCADE");
  assert.doesNotMatch(sql, /^\s*(DROP|DELETE|UPDATE|INSERT|TRUNCATE)\b/im);
});