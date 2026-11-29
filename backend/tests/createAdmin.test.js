const { test } = require("node:test");
const assert = require("node:assert/strict");

const { validateEmail, validatePassword, pickAdminRole } = require("../scripts/createAdmin");

test("first-admin script only uses the admin role (exactly three roles)", () => {
  assert.equal(pickAdminRole([{ role_key: "admin", permission_count: 23 }]), "admin");
  assert.equal(pickAdminRole([{ role_key: "superadmin", permission_count: 30 }, { role_key: "admin", permission_count: 1 }]), "admin");
  assert.equal(pickAdminRole([{ role_key: "superadmin", permission_count: 30 }]), null);
  assert.equal(pickAdminRole([{ role_key: "teacher", permission_count: 9 }]), null);
});

test("first-admin script rejects weak passwords and bad emails", () => {
  assert.ok(validatePassword("short1A"));
  assert.ok(validatePassword("alllowercase123"));
  assert.ok(validatePassword("NoDigitsHereAtAll"));
  assert.ok(validatePassword("A1" + "a".repeat(80)));
  assert.equal(validatePassword("Greenfield2026"), null);
  assert.equal(validateEmail("admin@college.edu"), true);
  assert.equal(validateEmail("not-an-email"), false);
});