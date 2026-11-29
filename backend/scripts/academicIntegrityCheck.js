// Read-only integrity check of the academic structure and the records built on it.
// Usage (from backend): node scripts/academicIntegrityCheck.js
// Runs inside a READ ONLY transaction; it never changes data. Exit code 1 if a check finds rows.
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env"), quiet: true });
const mysql = require("mysql2/promise");

const CHECKS = [
  ["Active departments without an active faculty",
    `SELECT d.id, d.department_code AS label FROM departments d LEFT JOIN faculties f ON f.id = d.faculty_id
     WHERE d.status = 'Active' AND (f.id IS NULL OR f.status <> 'Active')`],
  ["Active semesters under an inactive department",
    `SELECT s.id, CONCAT(d.department_code, ' / ', s.semester_name) AS label FROM semesters s JOIN departments d ON d.id = s.department_id
     WHERE s.status = 'Active' AND d.status <> 'Active'`],
  ["Active programs under an inactive department",
    `SELECT p.id, p.program_code AS label FROM programs p JOIN departments d ON d.id = p.department_id
     WHERE p.status = 'Active' AND d.status <> 'Active'`],
  ["Active batches with an inactive program or academic year",
    `SELECT b.id, b.batch_code AS label FROM batches b JOIN programs p ON p.id = b.program_id JOIN academic_years y ON y.id = b.academic_year_id
     WHERE b.status = 'Active' AND (p.status <> 'Active' OR y.status <> 'Active')`],
  ["Sections whose semester belongs to another department than the batch's program",
    `SELECT sec.id, CONCAT(b.batch_code, ' / ', sec.section_code) AS label FROM sections sec
     JOIN batches b ON b.id = sec.batch_id JOIN programs p ON p.id = b.program_id JOIN semesters s ON s.id = sec.semester_id
     WHERE s.department_id <> p.department_id`],
  ["Active sections with an inactive batch or semester",
    `SELECT sec.id, sec.section_code AS label FROM sections sec JOIN batches b ON b.id = sec.batch_id JOIN semesters s ON s.id = sec.semester_id
     WHERE sec.status = 'Active' AND (b.status <> 'Active' OR s.status <> 'Active')`],
  ["Courses whose semester belongs to another department than the course",
    `SELECT c.id, c.course_code AS label FROM courses c JOIN semesters s ON s.id = c.semester_id
     WHERE c.department_id IS NOT NULL AND s.department_id <> c.department_id`],
  ["Student enrollments whose section is for another semester",
    `SELECT e.id, e.student_id AS label FROM student_enrollments e JOIN sections sec ON sec.id = e.section_id
     WHERE sec.semester_id <> e.semester_id`],
  ["Teacher course assignments whose section is for another semester",
    `SELECT tc.id, CONCAT('teacher ', tc.teacher_id, ' / course ', tc.course_id) AS label FROM teacher_courses tc JOIN sections sec ON sec.id = tc.section_id
     WHERE tc.semester_id IS NOT NULL AND sec.semester_id <> tc.semester_id`],
  ["Active students without a department",
    `SELECT id, student_id AS label FROM students WHERE status = 'Active' AND department_id IS NULL`],
  ["Users with a role outside admin, teacher, student",
    `SELECT id, CONCAT(email, ' (', role, ')') AS label FROM users WHERE role NOT IN ('admin', 'teacher', 'student')`],
  ["Active academic records whose code looks like test data (contains TEST)",
    `SELECT id, CONCAT('department ', department_code) AS label FROM departments WHERE department_code LIKE '%TEST%' AND status = 'Active'
     UNION ALL SELECT id, CONCAT('program ', program_code) FROM programs WHERE program_code LIKE '%TEST%' AND status = 'Active'
     UNION ALL SELECT id, CONCAT('batch ', batch_code) FROM batches WHERE batch_code LIKE '%TEST%' AND status = 'Active'
     UNION ALL SELECT id, CONCAT('section ', section_code) FROM sections WHERE section_code LIKE '%TEST%' AND status = 'Active'
     UNION ALL SELECT id, CONCAT('room ', room_code) FROM rooms WHERE room_code LIKE '%TEST%' AND status = 'Active'
     UNION ALL SELECT id, CONCAT('course ', course_code) FROM courses WHERE course_code LIKE '%TEST%'`],
];

async function run(connection) {
  await connection.query("START TRANSACTION READ ONLY");
  const results = [];
  try {
    for (const [name, sql] of CHECKS) {
      const [rows] = await connection.query(sql);
      results.push({ name, count: rows.length, sample: rows.slice(0, 5).map((r) => `${r.id}:${r.label}`) });
    }
  } finally {
    await connection.query("ROLLBACK");
  }
  return results;
}

async function main() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  try {
    const results = await run(connection);
    let problems = 0;
    for (const r of results) {
      console.log(`${r.count ? "FOUND" : "OK   "} | ${String(r.count).padStart(3)} | ${r.name}${r.count ? " | " + r.sample.join(", ") : ""}`);
      problems += r.count;
    }
    console.log(problems ? `\n${problems} row(s) need attention. READ-ONLY: nothing was changed.` : "\nAll academic structure checks passed. READ-ONLY: nothing was changed.");
    process.exitCode = problems ? 1 : 0;
  } finally {
    await connection.end();
  }
}

module.exports = { CHECKS, run };

if (require.main === module) {
  main().catch((error) => { console.error("FAILED: " + error.message); process.exitCode = 2; });
}