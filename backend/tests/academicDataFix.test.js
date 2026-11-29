const { test } = require("node:test");
const assert = require("node:assert/strict");

const { plan, Stop } = require("../scripts/academicDataFix");

test("the academic data fix stops before changing anything when a record is not as expected", async () => {
  const writes = [];
  const connection = { query: async (sql) => { if (!/^\s*SELECT/i.test(sql)) writes.push(sql); return [[]]; } };
  await assert.rejects(plan(connection, () => {}), (e) => e instanceof Stop && /FAC-ENG-TEST not found/.test(e.message));
  assert.deepEqual(writes, []);
});