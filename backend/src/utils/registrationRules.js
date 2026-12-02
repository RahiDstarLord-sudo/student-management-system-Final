// Course registration rules: credit limit per semester and course prerequisites.
const { gradeForPercentage } = require("./gradeScale");

const DEFAULT_MAX_CREDITS = 21;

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
  const published = await new Promise((resolve) => {
    require("./publishedExamResults").getPublishedExamResults(studentId, (err, list) => resolve(err || !Array.isArray(list) ? [] : list));
  });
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

module.exports = { DEFAULT_MAX_CREDITS, creditTotal, missingPrerequisites, maxCredits, passedCourseCodes, checkRegistration };
