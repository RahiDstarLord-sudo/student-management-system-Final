const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const backend = path.join(__dirname, "..");
const read = (...p) => fs.readFileSync(path.join(backend, ...p), "utf8");
const statements = (text) => text.split(/^-- @@statement\s*$/m).slice(1).map((s) => s.trim()).filter(Boolean);

test("baseline triggers are portable and complete", () => {
  const list = statements(read("schema", "baseline_triggers.sql"));
  const created = list.filter((s) => /^CREATE TRIGGER/i.test(s));
  for (const name of ["trg_teacher_courses_normalize_insert", "trg_teacher_courses_normalize_update"]) {
    assert.ok(created.some((s) => s.includes(name)), name + " missing");
  }
  assert.ok(list.every((s) => /^(CREATE|DROP) TRIGGER/i.test(s)), "only trigger statements allowed");
  assert.doesNotMatch(list.join("\n"), /DEFINER=/i, "DEFINER would break on another server");
});

test("baseline reference data holds only roles and permissions", () => {
  const list = statements(read("schema", "baseline_reference_data.sql"));
  assert.ok(list.length >= 1);
  for (const s of list) assert.match(s, /^INSERT IGNORE INTO `(roles|permissions|role_permissions)` /);
});

test("fresh-install covers exactly the migrations the baseline was taken after", () => {
  const runner = read("scripts", "migrate.js");
  const covers = Number(/const BASELINE_COVERS = (\d+);/.exec(runner)[1]);
  const header = /migrations 001-(\d{3}) applied/.exec(read("schema", "baseline_schema.sql"));
  assert.equal(covers, Number(header[1]));
  assert.match(runner, /fresh-install only runs on an empty database/);
  const files = fs.readdirSync(path.join(backend, "database", "migrations")).filter((n) => /^\d{3}_.+\.sql$/.test(n)).sort();
  assert.ok(files.length >= covers && files[covers - 1].startsWith(String(covers).padStart(3, "0") + "_"));
});