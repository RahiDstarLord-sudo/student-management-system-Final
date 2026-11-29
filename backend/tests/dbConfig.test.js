const { test } = require("node:test");
const assert = require("node:assert/strict");

process.env.DB_PORT = "3307";
process.env.DB_HOST = "localhost";

const db = require("../src/config/db");

test("the application database pool honours DB_PORT like the migration runner", () => {
  assert.equal(db.config.connectionConfig.port, 3307);
});