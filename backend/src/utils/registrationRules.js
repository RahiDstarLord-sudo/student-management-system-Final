// Course registration rules: credit limit per semester and course prerequisites.
const { gradeForPercentage } = require("./gradeScale");

const DEFAULT_MAX_CREDITS = 21;
const DEFAULT_SECTION_CAPACITY = 40;

function inList(ids) {
  return ids.map(() => "?").join(",");
}

function creditTotal(courses = []) {
  return Math.round(courses.reduce((sum, course) => sum + (Number(course.credits) || 0), 0) * 10) / 10;
}

// required: rows { course_id, course_code, prerequisite_code }; passed: Set of course codes.
// Returns { [course_code]: [missing prerequisite codes] }.
function missingPrerequisites(required = [], passed = new Set()) {
  const missing = {};
  for (const row of required) {
    if (passed.has(String(row.prerequisite_code).toUpperCase())) continue;
    (missing[row.course_code] = missing[row.course_code] || []).push(row.prerequisite_code);
  }
  return missing;
}

async function maxCredits(conn) {
  const [rows] = await conn.query("SELECT setting_value FROM system_settings WHERE setting_key = 'registration.max_credits' LIMIT 1");
  const value = Array.isArray(rows) && rows.length ? Number(rows[0].setting_value) : NaN;
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_MAX_CREDITS;
}

// Courses the student has passed: earlier results (results table) and published examination
// results that count (status Pass, in GPA).
async function passedCourseCodes(conn, studentId) {
  const passed = new Set();
  const [rows] = await conn.query("SELECT course_code, marks FROM results WHERE student_id = ?", [studentId]);
  for (const row of Array.isArray(rows) ? rows : []) {
    if (gradeForPercentage(Number(row.marks)).grade !== "F") passed.add(String(row.course_code).toUpperCase());
  }
  // A failure reading published results only means fewer courses count as passed.
  const published = await new Promise((resolve) => {
    try {
      require("./publishedExamResults").getPublishedExamResults(studentId, (err, list) => resolve(err || !Array.isArray(list) ? [] : list));
    } catch {
      resolve([]);
    }
  }).catch(() => []);
  for (const row of published) {
    if (row.in_gpa !== false && row.status === "Pass") passed.add(String(row.course_code).toUpperCase());
  }
  return passed;
}

// Checks one registration (new course ids plus what is already selected that semester).
// Returns null when allowed, otherwise { status, error }.
async function checkRegistration(conn, { studentId, academicYearId, semesterId, courseIds }) {
  const ids = [...new Set(courseIds.map(Number))];
  if (!ids.length) return null;
  const [selectedRows] = await conn.query(
    `SELECT course_id FROM course_selections
     WHERE student_id = ? AND academic_year_id = ? AND semester_id = ? AND selection_status = 'Selected'`,
    [studentId, academicYearId, semesterId]
  );
  const all = [...new Set([...ids, ...(Array.isArray(selectedRows) ? selectedRows : []).map((row) => Number(row.course_id))])].filter(Boolean);
  const [courses] = await conn.query(`SELECT id, course_code, credits FROM courses WHERE id IN (${inList(all)})`, all);
  const limit = await maxCredits(conn);
  const total = creditTotal(Array.isArray(courses) ? courses : []);
  if (total > limit) {
    return { status: 409, error: `This registration has ${total} credits; the limit is ${limit} credits per semester` };
  }
  const [required] = await conn.query(
    `SELECT p.course_id, c.course_code, pc.course_code AS prerequisite_code
     FROM course_prerequisites p
     INNER JOIN courses c ON c.id = p.course_id
     INNER JOIN courses pc ON pc.id = p.prerequisite_course_id
     WHERE p.course_id IN (${inList(ids)})`,
    ids
  );
  if (!Array.isArray(required) || !required.length) return null;
  const missing = missingPrerequisites(required, await passedCourseCodes(conn, studentId));
  const names = Object.entries(missing).map(([course, list]) => `${course} needs ${list.join(", ")}`);
  if (names.length) return { status: 409, error: `Prerequisites not completed: ${names.join("; ")}` };
  return null;
}

/* ---------- Semester progression ---------- */

// Which semesters a student may register for. A semester is complete when every course of it has
// a passing result. The student may register for the first semester that is not complete, and
// keeps access to any semester they already have courses or a request in this academic year
// (so a registration in progress is never taken away).
// semesters: [{ id, semester_number, semester_name }]; courses: [{ semester_id, course_code }];
// passed: Set of upper-case course codes; activeSemesterIds: ids with selections or requests.
function semesterAccess({ semesters = [], courses = [], passed = new Set(), activeSemesterIds = [] }) {
  const ordered = [...semesters].sort((a, b) => Number(a.semester_number) - Number(b.semester_number));
  const progress = ordered.map((semester) => {
    const list = courses.filter((course) => Number(course.semester_id) === Number(semester.id));
    const done = list.filter((course) => passed.has(String(course.course_code).toUpperCase()));
    return {
      id: Number(semester.id),
      number: Number(semester.semester_number),
      name: semester.semester_name || `Semester ${semester.semester_number}`,
      courses: list.length,
      passed: done.length,
      complete: done.length === list.length,
    };
  });
  const current = progress.find((item) => !item.complete) || null;
  const allowed = new Set(activeSemesterIds.map(Number));
  if (current) allowed.add(current.id);
  return {
    progress,
    currentSemesterId: current ? current.id : null,
    allowedSemesterIds: progress.filter((item) => allowed.has(item.id)).map((item) => item.id),
  };
}

async function loadSemesterAccess(conn, { studentId, departmentId, academicYearId }) {
  const [assignedRows] = await conn.query("SELECT current_semester_id FROM students WHERE student_id = ? LIMIT 1", [studentId]);
  const assignedId = Array.isArray(assignedRows) && assignedRows.length ? Number(assignedRows[0].current_semester_id) || null : null;
  const [semesters] = await conn.query(
    `SELECT id, semester_number, semester_name FROM semesters
     WHERE department_id = ? AND status = 'Active' ORDER BY semester_number`,
    [departmentId]
  );
  const [courses] = await conn.query(
    "SELECT id, course_code, semester_id FROM courses WHERE department_id = ?",
    [departmentId]
  );
  const [selected] = await conn.query(
    `SELECT DISTINCT semester_id FROM course_selections
     WHERE student_id = ? AND academic_year_id = ? AND selection_status = 'Selected'`,
    [studentId, academicYearId]
  );
  const [requests] = await conn.query(
    `SELECT DISTINCT semester_id FROM course_selection_requests
     WHERE student_id = ? AND academic_year_id = ? AND status IN ('Pending', 'Approved')`,
    [studentId, academicYearId]
  );
  const list = Array.isArray(courses) ? courses.filter((c) => c && c.course_code) : [];
  const passed = list.length ? await passedCourseCodes(conn, studentId) : new Set();
  const active = [...(Array.isArray(selected) ? selected : []), ...(Array.isArray(requests) ? requests : [])]
    .map((row) => Number(row.semester_id)).filter(Boolean);
  const access = semesterAccess({ semesters: Array.isArray(semesters) ? semesters : [], courses: list, passed, activeSemesterIds: active });
  return applyAssignedSemester(access, assignedId);
}

// The administrator's choice wins: only the assigned semester is open.
function applyAssignedSemester(access, assignedId) {
  if (!assignedId || !access.progress.some((item) => item.id === Number(assignedId))) return { ...access, assignedByAdmin: false };
  return { ...access, currentSemesterId: Number(assignedId), allowedSemesterIds: [Number(assignedId)], assignedByAdmin: true };
}

/* ---------- Sections: fill one, then open the next ---------- */

async function sectionCapacity(conn) {
  const [rows] = await conn.query("SELECT setting_value FROM system_settings WHERE setting_key = 'registration.section_capacity' LIMIT 1");
  const value = Array.isArray(rows) && rows.length ? Number(rows[0].setting_value) : NaN;
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_SECTION_CAPACITY;
}

// Next section code after the existing ones: A, B, ... Z, then S27, S28 ...
function nextSectionCode(codes = []) {
  const letters = codes.map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z]$/.test(c));
  const max = letters.length ? Math.max(...letters.map((c) => c.charCodeAt(0))) : 64;
  if (max < 90) {
    let code = String.fromCharCode(max + 1);
    while (codes.map((c) => String(c).toUpperCase()).includes(code) && code < "Z") code = String.fromCharCode(code.charCodeAt(0) + 1);
    return code;
  }
  return `S${codes.length + 1}`;
}

// sections: [{ id, section_code, capacity, filled }] ordered by code. Returns the first with a
// free seat, or null when every section is full.
function pickSection(sections = [], defaultCapacity = DEFAULT_SECTION_CAPACITY) {
  return sections.find((section) => Number(section.filled) < (Number(section.capacity) > 0 ? Number(section.capacity) : defaultCapacity)) || null;
}

async function semesterSections(conn, semesterId, { lock = false } = {}) {
  const [rows] = await conn.query(
    `SELECT s.id, s.section_code, s.section_name, s.capacity, s.batch_id,
            (SELECT COUNT(*) FROM student_enrollments se WHERE se.section_id = s.id AND se.status = 'Active') AS filled
     FROM sections s
     WHERE s.semester_id = ? AND s.status = 'Active'
     ORDER BY LENGTH(s.section_code), s.section_code${lock ? " FOR UPDATE" : ""}`,
    [semesterId]
  );
  return Array.isArray(rows) ? rows.map((row) => ({ ...row, filled: Number(row.filled) || 0 })) : [];
}

// Puts an approved student into a section of the semester: the first one with a free seat; when
// all are full a new section (next letter, default capacity) is opened in the same batch.
// Returns { sectionId, sectionCode, created } or null when the semester has no batch to use.
async function assignSection(conn, { studentId, academicYearId, semesterId, departmentId }) {
  const [enrolled] = await conn.query(
    `SELECT id, section_id FROM student_enrollments
     WHERE student_id = ? AND academic_year_id = ? AND semester_id = ? FOR UPDATE`,
    [studentId, academicYearId, semesterId]
  );
  const enrollment = Array.isArray(enrolled) ? enrolled[0] : null;
  if (!enrollment) return null;
  if (enrollment.section_id) return { sectionId: enrollment.section_id, sectionCode: null, created: false };

  const capacity = await sectionCapacity(conn);
  const sections = await semesterSections(conn, semesterId, { lock: true });
  let chosen = pickSection(sections, capacity);
  let created = false;

  if (!chosen) {
    let batchId = sections.length ? sections[0].batch_id : null;
    if (!batchId) {
      const [batches] = await conn.query(
        `SELECT b.id FROM batches b INNER JOIN programs p ON p.id = b.program_id
         WHERE p.department_id = ? AND b.status = 'Active'
         ORDER BY (b.academic_year_id = ?) DESC, b.id DESC LIMIT 1`,
        [departmentId, academicYearId]
      );
      batchId = Array.isArray(batches) && batches.length ? batches[0].id : null;
    }
    if (!batchId) return null;
    const code = nextSectionCode(sections.map((section) => section.section_code));
    const [result] = await conn.query(
      "INSERT INTO sections (batch_id, semester_id, section_code, section_name, capacity, status) VALUES (?, ?, ?, ?, ?, 'Active')",
      [batchId, semesterId, code, `Section ${code}`, capacity]
    );
    chosen = { id: result.insertId, section_code: code };
    created = true;
  }

  await conn.query("UPDATE student_enrollments SET section_id = ? WHERE id = ?", [chosen.id, enrollment.id]);
  return { sectionId: chosen.id, sectionCode: chosen.section_code, created };
}

module.exports = {
  DEFAULT_MAX_CREDITS,
  DEFAULT_SECTION_CAPACITY,
  creditTotal,
  missingPrerequisites,
  maxCredits,
  passedCourseCodes,
  checkRegistration,
  semesterAccess,
  applyAssignedSemester,
  loadSemesterAccess,
  sectionCapacity,
  nextSectionCode,
  pickSection,
  semesterSections,
  assignSection,
};
