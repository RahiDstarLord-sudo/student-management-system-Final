const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { pathToFileURL } = require("url");

const load = () => import(pathToFileURL(path.join(__dirname, "..", "..", "frontend", "src", "academicStructureOptions.mjs")).href);

const lists = {
  departments: [{ id: 1, department_code: "CSE", status: "Active" }, { id: 2, department_code: "EEE", status: "Active" }, { id: 3, department_code: "OLD", status: "Inactive" }],
  semesters: [
    { id: 10, department_id: 1, semester_name: "Semester 1", status: "Active" },
    { id: 20, department_id: 2, semester_name: "Semester 1", status: "Active" },
    { id: 11, department_id: 1, semester_name: "Semester 2", status: "Inactive" },
  ],
  programs: [{ id: 5, department_id: 1, status: "Active" }],
  batches: [{ id: 7, program_id: 5, status: "Active" }, { id: 8, program_id: 5, status: "Inactive" }],
};
const labelFor = (item) => String(item.id);

test("form selects offer only active records, but keep the value a record already holds", async () => {
  const { formSelectOptions } = await load();
  assert.deepEqual(formSelectOptions({ source: "departments", fieldName: "department_id", form: {}, resource: "programs", lists, labelFor }).map((o) => o.value), [1, 2]);
  assert.deepEqual(formSelectOptions({ source: "departments", fieldName: "department_id", form: { department_id: 3 }, resource: "programs", lists, labelFor }).map((o) => o.value), [1, 2, 3]);
  assert.deepEqual(formSelectOptions({ source: "batches", fieldName: "batch_id", form: {}, resource: "sections", lists, labelFor }).map((o) => o.value), [7]);
});

test("the section form lists only semesters of the selected batch's department", async () => {
  const { formSelectOptions } = await load();
  const forBatch = formSelectOptions({ source: "semesters", fieldName: "semester_id", form: { batch_id: 7 }, resource: "sections", lists, labelFor });
  assert.deepEqual(forBatch.map((o) => o.value), [10]);
  const noBatch = formSelectOptions({ source: "semesters", fieldName: "semester_id", form: {}, resource: "sections", lists, labelFor });
  assert.deepEqual(noBatch.map((o) => o.value), [10, 20]);
});

test("semester labels name their department", async () => {
  const { semesterLabel } = await load();
  assert.equal(semesterLabel(lists.semesters[1], lists.departments), "EEE - Semester 1");
  assert.equal(semesterLabel({ id: 9, semester_number: 3, department_id: 99 }, lists.departments), "Semester 3");
});