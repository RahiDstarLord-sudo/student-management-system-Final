const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const versions = require("../src/controllers/timetableVersionController");

test("timetable versions list academic year dates as YYYY-MM-DD text", async () => {
  const seen = [];
  db.promise = () => ({ query: async (sql) => { seen.push(sql); return [[]]; } });
  const result = await new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    versions.getTimetableVersions({ query: {} }, res);
  });
  assert.equal(result.code, 200);
  assert.match(seen[0], /DATE_FORMAT\(ay\.start_date, '%Y-%m-%d'\) AS start_date/);
  assert.match(seen[0], /DATE_FORMAT\(ay\.end_date, '%Y-%m-%d'\) AS end_date/);
});
