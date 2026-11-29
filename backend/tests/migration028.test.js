const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

test("migration 028 narrows users.role to the three roles and nothing else", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "database", "migrations", "028_restrict_user_roles_to_three.sql"), "utf8")
    .split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).map((l) => l.trim());
  assert.deepEqual(sql, ["ALTER TABLE `users` MODIFY COLUMN `role` ENUM('admin','student','teacher') NOT NULL;"]);
});