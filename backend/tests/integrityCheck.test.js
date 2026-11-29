const { test } = require("node:test");
const assert = require("node:assert/strict");

const { CHECKS, run } = require("../scripts/academicIntegrityCheck");

test("the academic integrity check only reads, inside a read-only transaction", async () => {
  const seen = [];
  const connection = { query: async (sql) => { seen.push(sql.trim()); return [[]]; } };
  const results = await run(connection);
  assert.equal(seen[0], "START TRANSACTION READ ONLY");
  assert.equal(seen[seen.length - 1], "ROLLBACK");
  for (const sql of seen.slice(1, -1)) assert.match(sql, /^SELECT\b/i);
  assert.equal(results.length, CHECKS.length);
  assert.ok(results.every((r) => r.count === 0));
});

test("the check covers the academic hierarchy and the three-role rule", () => {
  const names = CHECKS.map(([name]) => name).join("\n");
  for (const words of ["without an active faculty", "another department than the batch's program", "section is for another semester", "role outside admin, teacher, student"]) {
    assert.ok(names.includes(words), words);
  }
});