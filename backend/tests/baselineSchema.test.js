const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const file = path.join(__dirname, "..", "schema", "baseline_schema.sql");

test("baseline schema creates tables in foreign-key order and holds no data", () => {
  const sql = fs.readFileSync(file, "utf8");
  const names = [...sql.matchAll(/CREATE TABLE IF NOT EXISTS `(\w+)`/g)].map((m) => m[1]);
  assert.ok(names.length >= 55, "expected at least 55 tables, found " + names.length);
  assert.equal(new Set(names).size, names.length, "a table is defined twice");
  for (const required of ["users", "students", "teachers", "schema_migrations"]) assert.ok(names.includes(required), required + " missing");

  const blocks = sql.split(/(?=CREATE TABLE IF NOT EXISTS `)/).slice(1);
  const created = new Set();
  for (const block of blocks) {
    const name = /`(\w+)`/.exec(block)[1];
    for (const [, ref] of block.matchAll(/REFERENCES `(\w+)`/g)) {
      assert.ok(ref === name || created.has(ref), `${name} references ${ref} before it is created`);
    }
    created.add(name);
  }

  assert.doesNotMatch(sql, /AUTO_INCREMENT=\d/, "live AUTO_INCREMENT counters must not be stored");
  assert.doesNotMatch(sql, /^\s*(INSERT|DROP|ALTER|DELETE|UPDATE|TRUNCATE)\b/im, "baseline must contain CREATE TABLE only");
});