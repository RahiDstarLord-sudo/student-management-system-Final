const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { checkEnvironment } = require("../scripts/preflight");
const { dumpArgs, optionFileText } = require("../scripts/dumpDatabase");

// Phase 15 (Block BF): production start, preflight, backup.
const good = { DB_HOST: "localhost", DB_USER: "gf_app", DB_PASSWORD: "x", DB_NAME: "greenfield_college", JWT_SECRET: "a".repeat(40) };
const levels = (env) => checkEnvironment(env).reduce((m, r) => ({ ...m, [r.level]: [...(m[r.level] || []), r.message] }), {});

test("preflight refuses a missing or example secret and missing database settings", () => {
  assert.ok(levels({ ...good, JWT_SECRET: "" }).FAIL.some((m) => /JWT_SECRET is not set/.test(m)));
  assert.ok(levels({ ...good, JWT_SECRET: "replace_with_a_long_random_secret" }).FAIL.some((m) => /example value/.test(m)));
  assert.ok(levels({ ...good, DB_NAME: "" }).FAIL.some((m) => /DB_NAME/.test(m)));
  assert.equal(levels(good).FAIL, undefined);
});

test("production needs a long secret and https origins", () => {
  const prod = { ...good, NODE_ENV: "production", FRONTEND_URL: "https://portal.example.edu", TRUST_PROXY: "1" };
  assert.equal(levels(prod).FAIL, undefined);
  assert.ok(levels({ ...prod, JWT_SECRET: "short" }).FAIL.some((m) => /shorter than 32/.test(m)));
  assert.ok(levels({ ...prod, FRONTEND_URL: "" }).FAIL.some((m) => /FRONTEND_URL/.test(m)));
  assert.ok(levels({ ...prod, FRONTEND_URL: "http://portal.example.edu" }).WARN.some((m) => /https/.test(m)));
  assert.ok(levels({ ...good, JWT_SECRET: "short" }).WARN.some((m) => /shorter than 32/.test(m)), "only a warning outside production");
});

test("preflight messages never contain a setting's value", () => {
  const secret = "S3cret-Value-That-Must-Not-Leak-0123456789";
  const all = checkEnvironment({ ...good, JWT_SECRET: secret, DB_PASSWORD: "pw-leak-check", NODE_ENV: "production", FRONTEND_URL: "http://x" });
  for (const r of all) {
    assert.ok(!r.message.includes(secret) && !r.message.includes("pw-leak-check"));
  }
});

test("the backup passes the password in an option file, never on the command line", () => {
  const env = { ...good, DB_PASSWORD: "p@ss\"word\\x" };
  const args = dumpArgs("/tmp/client.cnf", env, "/tmp/out.sql");
  assert.ok(!args.join(" ").includes("p@ss"));
  assert.ok(args.includes("--single-transaction") && args.includes("--routines") && args.includes("--triggers"));
  assert.equal(args[0], "--defaults-extra-file=/tmp/client.cnf");
  assert.equal(args[args.length - 1], "greenfield_college");
  assert.match(optionFileText(env), /password="p@ss\\"word\\\\x"/);
});

test("server.js starts after the preflight and creates or alters no table", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  assert.ok(!/CREATE TABLE|ALTER TABLE|DROP /i.test(src));
  assert.match(src, /checkEnvironment\(process\.env\)/);
  assert.match(src, /process\.on\("SIGTERM"/);
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));
  assert.equal(pkg.scripts.start, "node server.js");
  assert.equal(pkg.scripts.preflight, "node scripts/preflight.js");
  assert.equal(pkg.scripts["db:backup"], "node scripts/dumpDatabase.js");
});

test("the backups folder stays out of git", () => {
  const ignore = fs.readFileSync(path.join(__dirname, "..", "..", ".gitignore"), "utf8");
  assert.match(ignore, /^backend\/database\/backups\/$/m);
});
