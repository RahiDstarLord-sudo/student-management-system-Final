const { test } = require("node:test");
const assert = require("node:assert/strict");

const academicStructure = require("../src/controllers/academicStructureController");
const departmentRoutes = require("../src/routes/departmentRoutes");
const departmentController = require("../src/controllers/departmentController");

test("POST /departments uses the Academic Structure create, behind departments.manage", () => {
  const layer = departmentRoutes.stack.find((l) => l.route && l.route.path === "/departments" && l.route.methods.post);
  assert.ok(layer, "POST /departments route missing");
  const handlers = layer.route.stack.map((s) => s.handle);
  assert.equal(handlers[handlers.length - 1], academicStructure.departments.create);
  assert.equal(handlers.length, 3, "requireAuth, requirePermission, create");
  assert.equal(departmentController.createDepartment, undefined, "the duplicate implementation is gone");
});

test("a department cannot be created without a faculty", async () => {
  const result = await new Promise((resolve) => {
    const res = { status(code) { this.code = code; return this; }, json(body) { resolve({ code: this.code, body }); return this; } };
    academicStructure.departments.create({ body: { department_code: "LEG", department_name: "No faculty" } }, res);
  });
  assert.deepEqual(result, { code: 400, body: { error: "faculty_id is required" } });
});