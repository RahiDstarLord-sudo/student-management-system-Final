const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const migrations = path.join(__dirname, "..", "database", "migrations");

test("every migration file is tracked by git (a *duplicate* ignore rule once hid 025)", (t) => {
  let tracked;
  try {
    tracked = execFileSync("git", ["ls-files", "--", "."], { cwd: migrations, encoding: "utf8" }).split(/\r?\n/).filter(Boolean);
  } catch (_) {
    t.skip("git is not available here");
    return;
  }
  const onDisk = fs.readdirSync(migrations).filter((n) => /^\d{3}_.+\.sql$/.test(n));
  assert.deepEqual(onDisk.filter((n) => !tracked.includes(n)), []);
});

test("every backend test file is tracked by git (a *duplicate* ignore rule once hid one)", (t) => {
  const testsDir = __dirname;
  let tracked;
  try {
    tracked = execFileSync("git", ["ls-files", "--", "."], { cwd: testsDir, encoding: "utf8" }).split(/\r?\n/).filter(Boolean);
  } catch (_) {
    t.skip("git is not available here");
    return;
  }
  const onDisk = fs.readdirSync(testsDir).filter((n) => n.endsWith(".test.js"));
  assert.deepEqual(onDisk.filter((n) => !tracked.includes(n)), []);
});
