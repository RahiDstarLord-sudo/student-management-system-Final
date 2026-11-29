const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

function usedKeys() {
  const dir = path.join(root, "src", "routes");
  const keys = new Set();
  for (const f of fs.readdirSync(dir)) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of src.matchAll(/requirePermission\(\s*"([a-z_.]+)"/g)) keys.add(m[1]);
    for (const m of src.matchAll(/"((?:students|teachers)\.[a-z.]+)"/g)) keys.add(m[1]);
  }
  return keys;
}

function seededKeys() {
  const dir = path.join(root, "database", "migrations");
  const keys = new Set();
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".sql"))) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of src.matchAll(/'([a-z_]+\.[a-z_.]+)'/g)) keys.add(m[1]);
  }
  return keys;
}

test("every permission key used by a route is seeded by a migration", () => {
  const seeded = seededKeys();
  const missing = [...usedKeys()].filter((k) => !seeded.has(k));
  assert.deepEqual(missing, []);
});

test("migration 021 is idempotent and admin-only", () => {
  const sql = read("database/migrations/021_seed_module_permissions.sql")
    .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  assert.match(sql, /INSERT IGNORE INTO permissions/);
  assert.match(sql, /INSERT IGNORE INTO role_permissions/);
  assert.match(sql, /r\.role_key = 'admin'/);
  assert.doesNotMatch(sql, /^\s*(DELETE|DROP|TRUNCATE|UPDATE|ALTER)\b/im);
});