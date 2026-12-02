// Administrator: academic rules (attendance minimum, credit limit, course evaluation window),
// course prerequisites and a university-wide overview of the learning modules.
// Student: the registration rules that apply to them (credit limit, prerequisites, passed courses).
const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { evaluationSummary } = require("../utils/learningRules");
const { DEFAULT_MAX_CREDITS, loadSemesterAccess, nextSectionCode, passedCourseCodes, pickSection, sectionCapacity, semesterSections } = require("../utils/registrationRules");

const pool = () => db.promise();

const SETTINGS = {
  attendanceMinimum: { key: "attendance.minimum_percentage", type: "number", group: "attendance", description: "Minimum attendance (percent) for an examination admit card and the low-attendance warning", fallback: "75" },
  maxCredits: { key: "registration.max_credits", type: "number", group: "registration", description: "Most credits a student may register for in one semester", fallback: String(DEFAULT_MAX_CREDITS) },
  sectionCapacity: { key: "registration.section_capacity", type: "number", group: "registration", description: "Seats in a new section opened automatically when the others are full", fallback: "40" },
  evaluationOpen: { key: "evaluation.open", type: "boolean", group: "evaluation", description: "Students may submit the anonymous course evaluation", fallback: "1" },
};

function fail(res, err, message) {
  console.error(message, err);
  return res.status(500).json({ error: message });
}

async function readSettings() {
  const keys = Object.values(SETTINGS).map((s) => s.key);
  const [rows] = await pool().query(`SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN (${keys.map(() => "?").join(",")})`, keys);
  const byKey = new Map(rows.map((row) => [row.setting_key, row.setting_value]));
  const value = (name) => (byKey.has(SETTINGS[name].key) ? byKey.get(SETTINGS[name].key) : SETTINGS[name].fallback);
  return {
    attendanceMinimum: Number(value("attendanceMinimum")),
    maxCredits: Number(value("maxCredits")),
    sectionCapacity: Number(value("sectionCapacity")),
    evaluationOpen: ["1", "true", "yes"].includes(String(value("evaluationOpen")).toLowerCase()),
  };
}

async function getAcademicSettings(req, res) {
  try {
    return res.json(await readSettings());
  } catch (err) {
    return fail(res, err, "Could not load the academic settings");
  }
}

async function updateAcademicSettings(req, res) {
  const body = req.body || {};
  const attendance = Number(body.attendanceMinimum);
  const credits = Number(body.maxCredits);
  if (!Number.isFinite(attendance) || attendance < 0 || attendance > 100) return res.status(400).json({ error: "Minimum attendance must be between 0 and 100" });
  if (!Number.isFinite(credits) || credits < 1 || credits > 60 || Math.round(credits * 2) !== credits * 2) return res.status(400).json({ error: "The credit limit must be between 1 and 60 (half credits allowed)" });
  const seats = body.sectionCapacity === undefined ? null : Number(body.sectionCapacity);
  if (seats !== null && (!Number.isInteger(seats) || seats < 1 || seats > 500)) return res.status(400).json({ error: "Seats per section must be a whole number from 1 to 500" });
  if (typeof body.evaluationOpen !== "boolean") return res.status(400).json({ error: "Say whether course evaluation is open" });
  try {
    const before = await readSettings();
    const values = { attendanceMinimum: String(attendance), maxCredits: String(credits), evaluationOpen: body.evaluationOpen ? "1" : "0" };
    if (seats !== null) values.sectionCapacity = String(seats);
    for (const [name, value] of Object.entries(values)) {
      const s = SETTINGS[name];
      await pool().query(
        `INSERT INTO system_settings (setting_key, setting_value, setting_type, setting_group, description, is_public, updated_by)
         VALUES (?, ?, ?, ?, ?, 1, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
        [s.key, value, s.type, s.group, s.description, req.user.id]
      );
    }
    const after = await readSettings();
    writeAuditLog(req, { action: "ACADEMIC_SETTINGS_UPDATED", entityType: "system_settings", entityId: "academic", oldValues: before, newValues: after });
    return res.json({ message: "Academic settings saved", settings: after });
  } catch (err) {
    return fail(res, err, "Could not save the academic settings");
  }
}

/* ---------- Prerequisites ---------- */

async function listPrerequisites(req, res) {
  try {
    const [rows] = await pool().query(
      `SELECT p.id, p.course_id AS courseId, c.course_code AS courseCode, c.course_name AS courseName,
              p.prerequisite_course_id AS prerequisiteId, pc.course_code AS prerequisiteCode, pc.course_name AS prerequisiteName,
              d.department_code AS departmentCode
       FROM course_prerequisites p
       INNER JOIN courses c ON c.id = p.course_id
       INNER JOIN courses pc ON pc.id = p.prerequisite_course_id
       LEFT JOIN departments d ON d.id = c.department_id
       ORDER BY c.course_code, pc.course_code`
    );
    return res.json(rows);
  } catch (err) {
    return fail(res, err, "Could not load prerequisites");
  }
}

// Would adding required -> course create a loop (course already needed, directly or not, by required)?
async function createsCycle(courseId, requiredId) {
  const seen = new Set();
  let frontier = [requiredId];
  while (frontier.length) {
    if (frontier.includes(courseId)) return true;
    frontier.forEach((id) => seen.add(id));
    const [rows] = await pool().query(
      `SELECT prerequisite_course_id AS id FROM course_prerequisites WHERE course_id IN (${frontier.map(() => "?").join(",")})`,
      frontier
    );
    frontier = rows.map((row) => Number(row.id)).filter((id) => !seen.has(id));
  }
  return false;
}

async function addPrerequisite(req, res) {
  const courseId = Number((req.body || {}).courseId);
  const requiredId = Number((req.body || {}).prerequisiteId);
  if (!Number.isInteger(courseId) || !Number.isInteger(requiredId) || courseId < 1 || requiredId < 1) return res.status(400).json({ error: "Choose a course and its prerequisite" });
  if (courseId === requiredId) return res.status(400).json({ error: "A course cannot be its own prerequisite" });
  try {
    const [found] = await pool().query("SELECT id, course_code FROM courses WHERE id IN (?, ?)", [courseId, requiredId]);
    if (found.length !== 2) return res.status(404).json({ error: "Course not found" });
    if (await createsCycle(courseId, requiredId)) return res.status(409).json({ error: "This would create a loop: the prerequisite already depends on the course" });
    const [result] = await pool().query(
      "INSERT INTO course_prerequisites (course_id, prerequisite_course_id, created_by) VALUES (?, ?, ?)",
      [courseId, requiredId, req.user.id]
    );
    writeAuditLog(req, { action: "COURSE_PREREQUISITE_ADDED", entityType: "course_prerequisite", entityId: result.insertId, newValues: { courseId, prerequisiteId: requiredId } });
    return res.status(201).json({ id: result.insertId, message: "Prerequisite added" });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "This prerequisite is already set" });
    return fail(res, err, "Could not add the prerequisite");
  }
}

async function removePrerequisite(req, res) {
  const id = Number(req.params.id);
  try {
    const [[row]] = Number.isInteger(id) ? await pool().query("SELECT * FROM course_prerequisites WHERE id = ?", [id]) : [[]];
    if (!row) return res.status(404).json({ error: "Prerequisite not found" });
    await pool().query("DELETE FROM course_prerequisites WHERE id = ?", [id]);
    writeAuditLog(req, { action: "COURSE_PREREQUISITE_REMOVED", entityType: "course_prerequisite", entityId: id, oldValues: { courseId: row.course_id, prerequisiteId: row.prerequisite_course_id } });
    return res.json({ message: "Prerequisite removed" });
  } catch (err) {
    return fail(res, err, "Could not remove the prerequisite");
  }
}

/* ---------- Learning overview ---------- */

async function learningOverview(req, res) {
  try {
    const [rows] = await pool().query(
      `SELECT tc.id, c.course_code AS courseCode, c.course_name AS courseName, sec.section_code AS sectionCode,
              t.name AS teacherName, d.department_code AS departmentCode,
              (SELECT COUNT(*) FROM course_assignments a WHERE a.teacher_course_id = tc.id AND a.deleted_at IS NULL) AS assignments,
              (SELECT COUNT(*) FROM assignment_submissions s INNER JOIN course_assignments a ON a.id = s.assignment_id
                 WHERE a.teacher_course_id = tc.id AND a.deleted_at IS NULL) AS submissions,
              (SELECT COUNT(*) FROM assignment_submissions s INNER JOIN course_assignments a ON a.id = s.assignment_id
                 WHERE a.teacher_course_id = tc.id AND a.deleted_at IS NULL AND s.marks IS NULL) AS ungraded,
              (SELECT COUNT(*) FROM course_materials m WHERE m.teacher_course_id = tc.id AND m.deleted_at IS NULL) AS materials,
              (SELECT COUNT(*) FROM course_announcements n WHERE n.teacher_course_id = tc.id AND n.deleted_at IS NULL) AS announcements,
              (SELECT COUNT(*) FROM course_evaluation_receipts r WHERE r.teacher_course_id = tc.id) AS evaluations
       FROM teacher_courses tc
       INNER JOIN courses c ON c.id = tc.course_id
       INNER JOIN teachers t ON t.id = tc.teacher_id
       LEFT JOIN sections sec ON sec.id = tc.section_id
       LEFT JOIN departments d ON d.id = c.department_id
       WHERE tc.status = 'Active'
       ORDER BY d.department_code, c.course_code, sec.section_code`
    );
    const [answers] = await pool().query(
      "SELECT teacher_course_id, rating_clarity, rating_preparation, rating_engagement, rating_fairness, rating_overall, comments FROM course_evaluations"
    );
    const byOffering = new Map();
    for (const row of answers) {
      if (!byOffering.has(row.teacher_course_id)) byOffering.set(row.teacher_course_id, []);
      byOffering.get(row.teacher_course_id).push(row);
    }
    const offerings = rows.map((row) => {
      const summary = evaluationSummary(byOffering.get(row.id) || []);
      return {
        ...row,
        assignments: Number(row.assignments),
        submissions: Number(row.submissions),
        ungraded: Number(row.ungraded),
        materials: Number(row.materials),
        announcements: Number(row.announcements),
        evaluations: Number(row.evaluations),
        evaluation: summary.hidden ? null : { overall: summary.averages.overall, averages: summary.averages },
      };
    });
    const sum = (key) => offerings.reduce((total, row) => total + row[key], 0);
    return res.json({
      totals: {
        offerings: offerings.length,
        assignments: sum("assignments"),
        submissions: sum("submissions"),
        ungraded: sum("ungraded"),
        materials: sum("materials"),
        announcements: sum("announcements"),
        evaluations: sum("evaluations"),
        noMaterials: offerings.filter((row) => row.materials === 0).length,
      },
      offerings,
    });
  } catch (err) {
    return fail(res, err, "Could not load the learning overview");
  }
}

/* ---------- Student: rules for registration ---------- */

async function myRegistrationRules(req, res) {
  try {
    const settings = await readSettings();
    const [rows] = await pool().query(
      `SELECT p.course_id AS courseId, pc.course_code AS code
       FROM course_prerequisites p
       INNER JOIN courses pc ON pc.id = p.prerequisite_course_id
       INNER JOIN courses c ON c.id = p.course_id
       INNER JOIN students s ON s.department_id = c.department_id AND s.student_id = ?`,
      [req.user.studentId]
    );
    const passed = rows.length ? [...(await passedCourseCodes(pool(), req.user.studentId))] : [];
    const prerequisites = {};
    rows.forEach((row) => { (prerequisites[row.courseId] = prerequisites[row.courseId] || []).push(row.code); });
    // Semester progression and seats in the sections of each semester the student may register for.
    const [[student]] = await pool().query("SELECT department_id FROM students WHERE student_id = ?", [req.user.studentId]);
    const [[year]] = await pool().query("SELECT id FROM academic_years WHERE status = 'Active' ORDER BY start_date DESC LIMIT 1");
    let access = { progress: [], currentSemesterId: null, allowedSemesterIds: [] };
    const seats = {};
    if (student && student.department_id && year) {
      access = await loadSemesterAccess(pool(), { studentId: req.user.studentId, departmentId: student.department_id, academicYearId: year.id });
      const capacity = await sectionCapacity(pool());
      for (const semesterId of access.allowedSemesterIds) {
        const sections = await semesterSections(pool(), semesterId);
        const [[mine]] = await pool().query(
          `SELECT sec.section_code FROM student_enrollments se INNER JOIN sections sec ON sec.id = se.section_id
           WHERE se.student_id = ? AND se.academic_year_id = ? AND se.semester_id = ? AND se.status = 'Active'`,
          [req.user.studentId, year.id, semesterId]
        );
        const open = pickSection(sections, capacity);
        seats[semesterId] = {
          sections: sections.map((sec) => ({ code: sec.section_code, filled: sec.filled, capacity: Number(sec.capacity) > 0 ? Number(sec.capacity) : capacity })),
          mySection: mine ? mine.section_code : null,
          nextSection: open ? open.section_code : nextSectionCode(sections.map((sec) => sec.section_code)),
          nextIsNew: !open,
          capacity,
        };
      }
    }
    return res.json({
      maxCredits: settings.maxCredits,
      prerequisites,
      passed,
      currentSemesterId: access.currentSemesterId,
      assignedByAdmin: Boolean(access.assignedByAdmin),
      progress: access.progress,
      seats,
    });
  } catch (err) {
    return fail(res, err, "Could not load the registration rules");
  }
}

/* ---------- Administrator: each student's current semester ---------- */

async function listStudentSemesters(req, res) {
  try {
    const [students] = await pool().query(
      `SELECT s.student_id AS studentId, s.name, s.email, s.department_id AS departmentId, d.department_code AS departmentCode,
              s.current_semester_id AS semesterId, sem.semester_name AS semesterName,
              (SELECT GROUP_CONCAT(DISTINCT sem2.semester_name ORDER BY sem2.semester_number SEPARATOR ', ')
                 FROM student_enrollments se INNER JOIN semesters sem2 ON sem2.id = se.semester_id
                 WHERE se.student_id = s.student_id AND se.status = 'Active') AS enrolledIn
       FROM students s
       LEFT JOIN departments d ON d.id = s.department_id
       LEFT JOIN semesters sem ON sem.id = s.current_semester_id
       WHERE s.registration_status = 'approved' AND s.status = 'Active'
       ORDER BY d.department_code, s.name`
    );
    const [semesters] = await pool().query(
      `SELECT id, department_id AS departmentId, semester_number AS number, semester_name AS name
       FROM semesters WHERE status = 'Active' ORDER BY department_id, semester_number`
    );
    return res.json({ students, semesters });
  } catch (err) {
    return fail(res, err, "Could not load the students' semesters");
  }
}

// Body: { studentIds: [...], semesterId: number | null }. null returns the students to automatic.
async function setStudentSemesters(req, res) {
  const body = req.body || {};
  const ids = Array.isArray(body.studentIds) ? [...new Set(body.studentIds.map((id) => String(id).trim()).filter(Boolean))] : [];
  const semesterId = body.semesterId === null || body.semesterId === "" || body.semesterId === undefined ? null : Number(body.semesterId);
  if (!ids.length || ids.length > 1000) return res.status(400).json({ error: "Choose between 1 and 1000 students" });
  if (semesterId !== null && (!Number.isInteger(semesterId) || semesterId < 1)) return res.status(400).json({ error: "Choose a valid semester" });
  try {
    const [students] = await pool().query(
      `SELECT student_id, name, department_id, current_semester_id FROM students WHERE student_id IN (${ids.map(() => "?").join(",")})`,
      ids
    );
    if (students.length !== ids.length) return res.status(404).json({ error: "One or more students were not found" });
    let semester = null;
    if (semesterId !== null) {
      const [[row]] = await pool().query("SELECT id, department_id, semester_name FROM semesters WHERE id = ? AND status = 'Active'", [semesterId]);
      if (!row) return res.status(404).json({ error: "Semester not found or not active" });
      const other = students.filter((st) => Number(st.department_id) !== Number(row.department_id));
      if (other.length) return res.status(400).json({ error: `${row.semester_name} belongs to another department than ${other.map((st) => st.student_id).join(", ")}` });
      semester = row;
    }
    await pool().query(
      `UPDATE students SET current_semester_id = ? WHERE student_id IN (${ids.map(() => "?").join(",")})`,
      [semesterId, ...ids]
    );
    for (const st of students) {
      writeAuditLog(req, {
        action: "STUDENT_SEMESTER_SET", entityType: "student", entityId: st.student_id,
        oldValues: { semesterId: st.current_semester_id }, newValues: { semesterId },
      });
    }
    if (semester) {
      await pool().query(
        `INSERT INTO notifications (user_id, title, message, notification_type)
         SELECT u.id, ?, ?, 'Registration' FROM users u
         WHERE u.role = 'student' AND u.status = 'active' AND u.student_id IN (${ids.map(() => "?").join(",")})`,
        [`Your semester is now ${semester.semester_name}`, `The administration set your current semester to ${semester.semester_name}. Course registration shows this semester's courses.`, ...ids]
      ).catch((err) => console.error("Semester notification error:", err.message));
    }
    const count = students.length;
    return res.json({
      message: semester
        ? `${count} student${count === 1 ? "" : "s"} set to ${semester.semester_name}`
        : `${count} student${count === 1 ? "" : "s"} returned to automatic (by results)`,
    });
  } catch (err) {
    return fail(res, err, "Could not set the semester");
  }
}

module.exports = {
  getAcademicSettings,
  updateAcademicSettings,
  listPrerequisites,
  addPrerequisite,
  removePrerequisite,
  learningOverview,
  myRegistrationRules,
  listStudentSemesters,
  setStudentSemesters,
};
