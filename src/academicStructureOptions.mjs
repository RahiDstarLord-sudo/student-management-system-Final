// Options for the Academic Structure form selects.
// Only active records are offered, except the value a record already holds (so editing an
// older record still shows its current choice). In the Section form the semesters are limited
// to the department of the selected batch's program, which is the rule the API enforces.

export function semesterLabel(semester, departments) {
  const department = (departments || []).find((item) => String(item.id) === String(semester.department_id));
  const name = semester.semester_name || `Semester ${semester.semester_number || semester.id}`;
  return department && department.department_code ? `${department.department_code} - ${name}` : name;
}

export function formSelectOptions({ source, fieldName, form = {}, resource, lists = {}, labelFor }) {
  const current = String(form[fieldName] ?? "");
  const isActive = (item) => !item.status || String(item.status).toLowerCase() === "active";
  let rows = (lists[source] || []).filter((item) => String(item.id) === current || isActive(item));

  if (source === "semesters" && resource === "sections" && form.batch_id) {
    const batch = (lists.batches || []).find((item) => String(item.id) === String(form.batch_id));
    const program = batch && (lists.programs || []).find((item) => String(item.id) === String(batch.program_id));
    if (program) {
      rows = rows.filter((item) => String(item.id) === current || String(item.department_id) === String(program.department_id));
    }
  }

  return rows.map((item) => ({ value: item.id, label: labelFor(item) }));
}