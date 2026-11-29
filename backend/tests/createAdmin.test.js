const { test } = require("node:test");
const assert = require("node:assert/strict");

const { validateEmail, validatePassword, pickAdminRole } = require("../scripts/createAdmin");

test("first-admin script picks the admin role with the most permissions", () => {
  assert.equal(pickAdminRole([{ role_key: "admin", permission_count: 20 }, { role_key: "superadmin", permission_count: 23 }]), "superadmin");
  assert.equal(pickAdminRole([{ role_key: "admin", permission_count: 23 }, { role_key: "superadmin", permission_count: 0 }]), "admin");
  assert.equal(pickAdminRole([{ role_key: "admin", permission_count: 5 }, { role_key: "superadmin", permission_count: 5 }]), "superadmin");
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