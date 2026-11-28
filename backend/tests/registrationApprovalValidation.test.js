const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  validateStudentApprovalSelection,
} = require("../src/controllers/registrationController");

function validSelection(overrides = {}) {
  return {
    departmentId: 1,
    courseId: 10,
    academicYearId: 2,
    semesterId: 3,
    departments: [{ id: 1 }],
    courses: [{ id: 10, department_id: 1, semester_id: 3 }],
    academicYears: [{ id: 2 }],
    semesters: [{ id: 3, department_id: 1, semester_number: 1 }],
    ...overrides,
  };
}

test("accepts a course offered by the selected active department and semester", () => {
  assert.equal(validateStudentApprovalSelection(validSelection()), null);
});

test("rejects a course outside the selected department", () => {
  const result = validateStudentApprovalSelection(validSelection({
    courses: [{ id: 10, department_id: 9, semester_id: 3 }],
  }));

  assert.match(result, /selected active department/i);
});

test("rejects when the selected department is unavailable", () => {
  const result = validateStudentApprovalSelection(validSelection({
    departments: [],
  }));

  assert.match(result, /selected active department/i);
});

test("rejects an unavailable academic year or semester", () => {
  const result = validateStudentApprovalSelection(validSelection({
    academicYears: [],
  }));

  assert.match(result, /academic year or semester is invalid/i);
});

test("rejects a course that is not offered in the selected semester", () => {
  const result = validateStudentApprovalSelection(validSelection({
    courses: [{ id: 10, department_id: 1, semester_id: 4 }],
  }));

  assert.match(result, /not offered in the selected semester/i);
});
