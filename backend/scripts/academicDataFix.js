// One-time fix of the academic structure records found by npm run db:check:academic.
// Usage (from backend):
//   node scripts/academicDataFix.js           dry run: makes the changes in a transaction, prints them, rolls back
//   node scripts/academicDataFix.js --apply   makes the same changes and commits them
// Each step checks the current values first; if a record is not as expected the run stops and nothing is kept.
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env"), quiet: true });
const mysql = require("mysql2/promise");
const { CHECKS } = require("./academicIntegrityCheck");

// ---- The decisions (edit here if the institution's structure is different) ----
const RENAME_FACULTY = { fromCode: "FAC-ENG-TEST", code: "FENG", name: "Faculty of Engineering" };
const NEW_FACULTIES = [
  { code: "FBUS", name: "Faculty of Business" },
  { code: "FAH", name: "Faculty of Arts and Humanities" },
  { code: "FSCI", name: "Faculty of Science" },
];
const DEPARTMENTS_BY_FACULTY = {
  FENG: ["SWE", "EEE", "ETE", "IT", "CE", "ME", "TE", "IPE", "TEXT", "ARCH", "DS", "CS"],
  FBUS: ["BBA"],
  FAH: ["ENG"],
  FSCI: ["MATH", "PHY"],
};
// TE and TEXT are both "Textile Engineering"; TE has no students, teachers, courses, semesters or programs.
const DEACTIVATE_UNUSED_DEPARTMENTS = ["TE"];
// Courses offered in another department's semester: the course belongs to the department whose semester it is in.
const COURSE_TO_SEMESTER_DEPARTMENT = ["ENG-101", "EEE-201"];
// Test-label records with no enrollments, assignments or timetable entries: set Inactive (not deleted).
const DEACTIVATE_TEST_RECORDS = [
  { table: "sections", column: "section_code", code: "A-TEST" },
  { table: "batches", column: "batch_code", code: "CSE-2026-TEST" },
  { table: "programs", column: "program_code", code: "BSCS-CSE-TEST" },
  { table: "rooms", column: "room_code", code: "CSE-LAB-TEST" },
  { table: "rooms", column: "room_code", code: "CSE-ROOM-TEST" },
];
// -------------------------------------------------------------------------------

class Stop extends Error {}

async function plan(c, log) {
  const one = async (sql, params) => (await c.query(sql, params))[0][0];
  const audit = (action, entityType, entityId, oldValues, newValues) => c.query(
    "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, old_values, new_values) VALUES (NULL, ?, ?, ?, ?, ?)",
    [action, entityType, String(entityId), JSON.stringify(oldValues), JSON.stringify({ ...newValues, source: "scripts/academicDataFix.js" })]);

  // 1. Faculties
  let eng = await one("SELECT id, faculty_code, faculty_name FROM faculties WHERE faculty_code = ?", [RENAME_FACULTY.code]);
  if (!eng) {
    const old = await one("SELECT id, faculty_code, faculty_name, status FROM faculties WHERE faculty_code = ?", [RENAME_FACULTY.fromCode]);
    if (!old) throw new Stop(`faculty ${RENAME_FACULTY.fromCode} not found`);
    await c.query("UPDATE faculties SET faculty_code = ?, faculty_name = ?, status = 'Active' WHERE id = ?", [RENAME_FACULTY.code, RENAME_FACULTY.name, old.id]);
    await audit("FACULTIES_UPDATED", "faculties", old.id, old, { faculty_code: RENAME_FACULTY.code, faculty_name: RENAME_FACULTY.name });
    log(`faculty ${old.id}: ${old.faculty_code} "${old.faculty_name}" -> ${RENAME_FACULTY.code} "${RENAME_FACULTY.name}"`);
  } else log(`faculty ${RENAME_FACULTY.code} already present`);
  for (const f of NEW_FACULTIES) {
    if (await one("SELECT id FROM faculties WHERE faculty_code = ?", [f.code])) { log(`faculty ${f.code} already present`); continue; }
    const [r] = await c.query("INSERT INTO faculties (faculty_code, faculty_name, status) VALUES (?, ?, 'Active')", [f.code, f.name]);
    await audit("FACULTIES_CREATED", "faculties", r.insertId, null, { faculty_code: f.code, faculty_name: f.name });
    log(`faculty ${r.insertId}: created ${f.code} "${f.name}"`);
  }

  // 2. Department -> faculty
  for (const [facultyCode, departments] of Object.entries(DEPARTMENTS_BY_FACULTY)) {
    const faculty = await one("SELECT id FROM faculties WHERE faculty_code = ?", [facultyCode]);
    if (!faculty) throw new Stop(`faculty ${facultyCode} missing`);
    for (const code of departments) {
      const d = await one("SELECT id, department_code, faculty_id FROM departments WHERE department_code = ?", [code]);
      if (!d) throw new Stop(`department ${code} not found`);
      if (Number(d.faculty_id) === Number(faculty.id)) { log(`department ${code} already in ${facultyCode}`); continue; }
      if (d.faculty_id !== null) throw new Stop(`department ${code} already has faculty ${d.faculty_id}; not changed by this script`);
      await c.query("UPDATE departments SET faculty_id = ? WHERE id = ?", [faculty.id, d.id]);
      await audit("DEPARTMENTS_UPDATED", "departments", d.id, { faculty_id: null }, { faculty_id: faculty.id });
      log(`department ${d.id} ${code}: faculty NULL -> ${facultyCode} (${faculty.id})`);
    }
  }

  // 3. Unused duplicate department
  for (const code of DEACTIVATE_UNUSED_DEPARTMENTS) {
    const d = await one(`SELECT d.id, d.status,
        (SELECT COUNT(*) FROM students x WHERE x.department_id = d.id) + (SELECT COUNT(*) FROM teachers x WHERE x.department_id = d.id)
      + (SELECT COUNT(*) FROM courses x WHERE x.department_id = d.id) + (SELECT COUNT(*) FROM semesters x WHERE x.department_id = d.id)
      + (SELECT COUNT(*) FROM programs x WHERE x.department_id = d.id) + (SELECT COUNT(*) FROM timetable_versions x WHERE x.department_id = d.id) AS uses
      FROM departments d WHERE d.department_code = ?`, [code]);
    if (!d) throw new Stop(`department ${code} not found`);
    if (d.status === "Inactive") { log(`department ${code} already Inactive`); continue; }
    if (Number(d.uses)) throw new Stop(`department ${code} is used by ${d.uses} record(s); not deactivated`);
    await c.query("UPDATE departments SET status = 'Inactive' WHERE id = ?", [d.id]);
    await audit("DEPARTMENTS_DEACTIVATED", "departments", d.id, { status: d.status }, { status: "Inactive" });
    log(`department ${d.id} ${code}: Active -> Inactive (unused duplicate)`);
  }

  // 4. Courses whose semester is in another department
  for (const code of COURSE_TO_SEMESTER_DEPARTMENT) {
    const x = await one("SELECT c.id, c.department_id, s.department_id AS semester_department FROM courses c JOIN semesters s ON s.id = c.semester_id WHERE c.course_code = ?", [code]);
    if (!x) throw new Stop(`course ${code} not found or has no semester`);
    if (Number(x.department_id) === Number(x.semester_department)) { log(`course ${code} already matches its semester`); continue; }
    await c.query("UPDATE courses SET department_id = ? WHERE id = ?", [x.semester_department, x.id]);
    await audit("COURSE_UPDATED", "course", x.id, { department_id: x.department_id }, { department_id: x.semester_department });
    log(`course ${x.id} ${code}: department ${x.department_id} -> ${x.semester_department} (the department of its semester)`);
  }

  // 5. Test-label records
  for (const t of DEACTIVATE_TEST_RECORDS) {
    const r = await one(`SELECT id, status FROM ${t.table} WHERE ${t.column} = ?`, [t.code]);
    if (!r) throw new Stop(`${t.table} ${t.code} not found`);
    if (r.status === "Inactive") { log(`${t.table} ${t.code} already Inactive`); continue; }
    const deps = {
      sections: ["SELECT COUNT(*) AS n FROM student_enrollments WHERE section_id = ?", "SELECT COUNT(*) AS n FROM teacher_courses WHERE section_id = ?", "SELECT COUNT(*) AS n FROM timetable_entries WHERE section_id = ?"],
      batches: ["SELECT COUNT(*) AS n FROM sections WHERE batch_id = ? AND status = 'Active'"],
      programs: ["SELECT COUNT(*) AS n FROM batches WHERE program_id = ? AND status = 'Active'"],
      rooms: ["SELECT COUNT(*) AS n FROM timetable_entries WHERE room_id = ?"],
    }[t.table];
    for (const sql of deps) { const n = Number((await one(sql, [r.id])).n); if (n) throw new Stop(`${t.table} ${t.code} is still used (${n}); not deactivated`); }
    await c.query(`UPDATE ${t.table} SET status = 'Inactive' WHERE id = ?`, [r.id]);
    await audit(`${t.table.toUpperCase()}_DEACTIVATED`, t.table, r.id, { status: r.status }, { status: "Inactive" });
    log(`${t.table} ${r.id} ${t.code}: Active -> Inactive (test record)`);
  }
}

async function main() {
  const apply = process.argv.includes("--apply");
  const c = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME });
  const lines = [];
  try {
    await c.beginTransaction();
    await plan(c, (l) => lines.push(l));
    lines.forEach((l) => console.log("  " + l));
    console.log("\nIntegrity check after these changes:");
    let left = 0;
    for (const [name, sql] of CHECKS) {
      const [rows] = await c.query(sql);
      left += rows.length;
      console.log(`  ${rows.length ? "FOUND" : "OK   "} | ${String(rows.length).padStart(3)} | ${name}${rows.length ? " | " + rows.slice(0, 5).map((r) => r.id + ":" + r.label).join(", ") : ""}`);
    }
    if (apply) { await c.commit(); console.log(`\nAPPLIED: changes committed (${left} integrity row(s) left).`); }
    else { await c.rollback(); console.log(`\nDRY RUN: nothing was changed. Run with --apply to commit (${left} integrity row(s) would be left).`); }
  } catch (e) {
    await c.rollback();
    lines.forEach((l) => console.log("  " + l));
    console.error((e instanceof Stop ? "STOPPED: " : "FAILED: ") + e.message + ". Nothing was changed.");
    process.exitCode = 1;
  } finally { await c.end(); }
}

module.exports = { plan, Stop };
if (require.main === module) main();