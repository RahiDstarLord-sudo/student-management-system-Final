
const db = require("../config/db");
const { localDate } = require("../utils/dateUtils");
const { writeAuditLog } = require("../utils/auditLogger");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const TEACHER_STATUSES = ["Active", "Inactive"];

function getTeacherPayload(body) {
  const teacherId = String(body.teacherId || "").trim();
  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const department = String(body.department || "").trim();
  const designation = String(body.designation || "").trim();
  const status = String(body.status || "Active");


  if (
    !teacherId ||
    teacherId.length > 40 ||
    !name ||
    name.length > 180 ||
    !email ||
    email.length > 180 ||
    !department ||
    department.length > 120 ||
    !designation ||
    designation.length > 100 ||
    phone.length > 40 ||
    !TEACHER_STATUSES.includes(status)
  ) {
    return {
      error: "Please provide valid teacher information",
    };
  }

  return {
    teacherId,
    name,
    email,
    phone,
    department,
    designation,
    status,
  };
}

// Generate a random temporary password.
// The password itself is never written to audit logs.
function generateTemporaryPassword() {
  const chars =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

  let password = "";

  for (let i = 0; i < 10; i += 1) {
    password += chars[crypto.randomInt(chars.length)];
  }

  return password;
}

function sendTeacherList(res) {
  db.query(
    `SELECT t.id, t.teacher_id, t.name, t.email, t.phone, t.department, t.department_id,
            t.designation, t.status, t.registration_status, tc.course_id,
            c.course_code, c.course_name
     FROM teachers t
     LEFT JOIN teacher_courses tc ON tc.teacher_id = t.id AND tc.status = 'Active'
     LEFT JOIN courses c ON c.id = tc.course_id
     ORDER BY t.name ASC, c.course_code ASC`,
    (err, rows) => {
      if (err) {
        console.error(err);

        return res.status(500).json({
          error: "Could not load teachers",
        });
      }

      const teacherMap = new Map();

      rows.forEach((row) => {
        if (!teacherMap.has(row.id)) {
          teacherMap.set(row.id, {
            id: row.id,
            teacher_id: row.teacher_id,
            name: row.name,
            email: row.email,
            phone: row.phone || "",
            department: row.department,
            department_id: row.department_id,
            designation: row.designation,
             status: row.status,
             registration_status: row.registration_status,
             courses: [],
          });
        }

        if (row.course_id && !teacherMap.get(row.id).courses.some((course) => course.id === row.course_id)) {
          teacherMap.get(row.id).courses.push({
            id: row.course_id,
            course_code: row.course_code,
            course_name: row.course_name,
          });
        }
      });

      return res.json(Array.from(teacherMap.values()));
    }
  );
}

function getTeachers(req, res) {
  sendTeacherList(res);
}


async function updateTeacher(req, res) {
  const recordId = Number(req.params.id);
  const body = req.body || {};
  if (!Number.isInteger(recordId) || recordId <= 0) {
    return res.status(400).json({ error: "A valid teacher is required" });
  }

  let connection;
  try {
    connection = await db.promise().getConnection();
    await connection.beginTransaction();
    const fail400 = async (error, code = 400) => {
      await connection.rollback();
      return res.status(code).json({ error });
    };

    const [foundRows] = await connection.query(
      `SELECT id, teacher_id, user_id, name, email, phone, department, department_id, designation, status, registration_status
       FROM teachers WHERE id = ? LIMIT 1 FOR UPDATE`,
      [recordId]
    );
    if (!foundRows.length) return fail400("Teacher not found", 404);
    const current = foundRows[0];

    let departmentName = current.department;
    let departmentId = current.department_id == null ? null : Number(current.department_id);
    if (body.departmentId !== undefined && body.departmentId !== null && body.departmentId !== "") {
      const requested = Number(body.departmentId);
      if (!Number.isInteger(requested) || requested <= 0) return fail400("Select a valid department");
      const [departmentRows] = await connection.query("SELECT id, department_name, status FROM departments WHERE id = ? LIMIT 1", [requested]);
      if (!departmentRows.length || (departmentRows[0].status !== "Active" && requested !== departmentId)) {
        return fail400("Select an active department");
      }
      departmentName = departmentRows[0].department_name;
      departmentId = requested;
    } else if (body.department !== undefined && String(body.department || "").trim() !== String(current.department || "").trim()) {
      return fail400("Choose the department from the departments list (departmentId)");
    }

    // Fields left out keep their current value, so a status-only change is possible.
    const keep = (field, value) => (body[field] === undefined ? value : body[field]);
    const teacher = getTeacherPayload({
      teacherId: keep("teacherId", current.teacher_id),
      name: keep("name", current.name),
      email: keep("email", current.email),
      phone: keep("phone", current.phone || ""),
      designation: keep("designation", current.designation),
      department: departmentName,
      status: keep("status", current.status),
    });
    if (teacher.error) return fail400(teacher.error);
    if (teacher.teacherId !== current.teacher_id) {
      return fail400("The teacher ID is issued at registration and cannot be changed");
    }
    if (teacher.status === "Active" && current.registration_status !== "approved") {
      return fail400("Only an approved teacher can be set Active; approve the registration first");
    }

    if (current.user_id && teacher.email !== String(current.email || "").toLowerCase()) {
      const [taken] = await connection.query("SELECT id FROM users WHERE LOWER(email) = ? AND id <> ? LIMIT 1", [teacher.email, current.user_id]);
      if (taken.length) return fail400("This email is already used by another account", 409);
    }

    await connection.query(
      `UPDATE teachers
       SET name = ?, email = ?, phone = ?, department = ?, department_id = ?, designation = ?, status = ?
       WHERE id = ?`,
      [teacher.name, teacher.email, teacher.phone || null, departmentName, departmentId, teacher.designation, teacher.status, recordId]
    );
    // Login matches the teacher record by email, so the login account keeps the same email.
    if (current.user_id) {
      await connection.query("UPDATE users SET email = ? WHERE id = ? AND role = 'teacher'", [teacher.email, current.user_id]);
    }
    await connection.commit();

    writeAuditLog(req, {
      action: "TEACHER_UPDATED",
      entityType: "teacher",
      entityId: recordId,
      oldValues: current,
      newValues: {
        teacherId: teacher.teacherId,
        name: teacher.name,
        email: teacher.email,
        phone: teacher.phone,
        department: departmentName,
        departmentId,
        designation: teacher.designation,
        status: teacher.status,
      },
    });

    return sendTeacherList(res);
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "Teacher ID or email already exists" });
    }
    console.error("Teacher update error:", err);
    return res.status(500).json({ error: "Could not update teacher" });
  } finally {
    if (connection) connection.release();
  }
}

// Records that keep a teacher's history. A teacher with any of them, or with a login account,
// is set Inactive instead of being deleted.
const TEACHER_HISTORY_CHECKS = [
  ["course assignments", "SELECT COUNT(*) AS n FROM teacher_courses WHERE teacher_id = ?", "id"],
  ["timetable entries", "SELECT COUNT(*) AS n FROM timetable_entries WHERE teacher_id = ?", "id"],
  ["availability entries", "SELECT COUNT(*) AS n FROM teacher_availability WHERE teacher_id = ?", "id"],
  ["leave requests", "SELECT COUNT(*) AS n FROM leave_requests WHERE teacher_id = ?", "id"],
  ["profile requests", "SELECT COUNT(*) AS n FROM teacher_profile_requests WHERE teacher_id = ?", "id"],
  ["approved profile", "SELECT COUNT(*) AS n FROM teacher_profiles WHERE teacher_id = ?", "teacher_id"],
  ["documents", "SELECT COUNT(*) AS n FROM teacher_documents WHERE teacher_id = ?", "teacher_id"],
  ["qualifications", "SELECT COUNT(*) AS n FROM teacher_qualifications WHERE teacher_id = ?", "teacher_id"],
];

async function deleteTeacher(req, res) {
  const recordId = Number(req.params.id);
  if (!Number.isInteger(recordId) || recordId <= 0) {
    return res.status(400).json({ error: "A valid teacher is required" });
  }

  let connection;
  try {
    connection = await db.promise().getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT id, teacher_id, user_id, name, email, phone, department, designation, status
       FROM teachers WHERE id = ? LIMIT 1 FOR UPDATE`,
      [recordId]
    );
    const oldTeacher = rows[0];
    if (!oldTeacher) {
      await connection.rollback();
      return res.status(404).json({ error: "Teacher not found" });
    }

    const kept = [];
    if (oldTeacher.user_id) kept.push("a login account");
    for (const [label, sql, key] of TEACHER_HISTORY_CHECKS) {
      const [countRows] = await connection.query(sql, [oldTeacher[key]]);
      if (Number(countRows[0].n) > 0) kept.push(label);
    }
    if (kept.length) {
      await connection.rollback();
      return res.status(409).json({
        error: `This teacher has ${kept.join(", ")}. Set the status to Inactive instead, so the history is kept.`,
      });
    }

    await connection.query("DELETE FROM teachers WHERE id = ?", [recordId]);
    await connection.commit();

    writeAuditLog(req, {
      action: "TEACHER_DELETED",
      entityType: "teacher",
      entityId: recordId,
      oldValues: oldTeacher,
    });
    return res.json({ success: true, message: "Teacher deleted successfully" });
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    console.error("Teacher delete error:", err);
    return res.status(500).json({ error: "Could not delete teacher" });
  } finally {
    if (connection) connection.release();
  }
}

function getTeacherCourseAssignments(req, res) {
  const {
    teacher_id,
    academic_year_id,
    semester_id,
    section,
  } = req.query || {};

  let sql = `
    SELECT tc.id, tc.teacher_id, t.teacher_id AS teacher_code,
           t.name AS teacher_name, t.department AS teacher_department,
           tc.course_id, c.course_code, c.course_name, c.credits,
           tc.academic_year_id, ay.year_name AS academic_year_name,
           tc.semester_id, s.semester_number, s.semester_name,
           tc.section, tc.section_id, tc.status, tc.created_at
    FROM teacher_courses tc
    INNER JOIN teachers t ON t.id = tc.teacher_id
    INNER JOIN courses c ON c.id = tc.course_id
    LEFT JOIN academic_years ay ON ay.id = tc.academic_year_id
    LEFT JOIN semesters s ON s.id = tc.semester_id
    WHERE 1 = 1
  `;

  const params = [];

  if (teacher_id) {
    sql += " AND tc.teacher_id = ?";
    params.push(Number(teacher_id));
  }

  if (academic_year_id) {
    sql += " AND tc.academic_year_id = ?";
    params.push(Number(academic_year_id));
  }

  if (semester_id) {
    sql += " AND tc.semester_id = ?";
    params.push(Number(semester_id));
  }

  if (section && String(section).trim()) {
    sql += " AND tc.section = ?";
    params.push(String(section).trim());
  }

  sql += " ORDER BY tc.id DESC";

  db.query(sql, params, (err, rows) => {
    if (err) {
      console.error("Failed to fetch teacher course assignments:", err);

      return res.status(500).json({
        error: "Could not load course assignments",
      });
    }

    return res.json(rows);
  });
}

// A teacher assignment's section is a section of the Academic Structure in the assignment's
// semester. The section code is also kept in teacher_courses.section for existing reports.
async function resolveAssignmentSection(connection, sectionIdInput, semesterId) {
  if (sectionIdInput === null) return { sectionId: null, section: null };
  const sectionId = Number(sectionIdInput);
  if (!Number.isInteger(sectionId) || sectionId <= 0) return { error: "section_id must be a valid section" };
  if (semesterId === null) return { error: "Select the semester before the section" };
  const [rows] = await connection.query("SELECT id, section_code, semester_id, status FROM sections WHERE id = ? LIMIT 1", [sectionId]);
  if (!rows.length) return { error: "Section not found" };
  if (rows[0].status !== "Active") return { error: "Select an active section" };
  if (Number(rows[0].semester_id) !== semesterId) return { error: "The selected section belongs to another semester" };
  return { sectionId, section: rows[0].section_code };
}

const FREE_TEXT_SECTION_ERROR = "Choose the section from the Academic Structure sections (section_id)";

async function assignCourseToTeacher(req, res) {
  const teacherId = Number(req.params.id);
  const body = req.body || {};
  const courseId = Number(body.course_id);
  const academicYearId = body.academic_year_id === undefined || body.academic_year_id === null || body.academic_year_id === ""
    ? null : Number(body.academic_year_id);
  const semesterId = body.semester_id === undefined || body.semester_id === null || body.semester_id === ""
    ? null : Number(body.semester_id);
  let section = null;
  let sectionId = null;
  const sectionIdInput = body.section_id === undefined || body.section_id === "" ? null : body.section_id;
  const status = body.status === undefined ? "Active" : body.status;

  if (sectionIdInput === null && body.section != null && String(body.section).trim()) {
    return res.status(400).json({ error: FREE_TEXT_SECTION_ERROR });
  }

  if (!Number.isInteger(teacherId) || teacherId <= 0 || !Number.isInteger(courseId) || courseId <= 0 ||
      (academicYearId !== null && (!Number.isInteger(academicYearId) || academicYearId <= 0)) ||
      (semesterId !== null && (!Number.isInteger(semesterId) || semesterId <= 0)) ||
      !["Active", "Inactive"].includes(status)) {
    return res.status(400).json({ error: "Valid teacher, course, academic year, semester, and status values are required" });
  }

  let connection;
  try {
    connection = await db.promise().getConnection();
    await connection.beginTransaction();

    const [teacherRows] = await connection.query(
      `SELECT t.id FROM teachers t
       LEFT JOIN users u ON u.id = t.user_id
       WHERE t.id = ? AND LOWER(t.status) = 'active' AND LOWER(t.registration_status) = 'approved'
         AND (t.user_id IS NULL OR LOWER(u.status) = 'active')
       LIMIT 1 FOR UPDATE`,
      [teacherId]
    );
    if (!teacherRows.length) {
      await connection.rollback();
      return res.status(400).json({ error: "Only active teacher accounts can receive course assignments" });
    }

    const [courseRows] = await connection.query(
      "SELECT id, semester_id, department_id FROM courses WHERE id = ? LIMIT 1",
      [courseId]
    );
    if (!courseRows.length) {
      await connection.rollback();
      return res.status(404).json({ error: "Course not found" });
    }

    if (academicYearId !== null) {
      const [yearRows] = await connection.query("SELECT id FROM academic_years WHERE id = ? AND status = 'Active' LIMIT 1", [academicYearId]);
      if (!yearRows.length) {
        await connection.rollback();
        return res.status(400).json({ error: "Select an existing active academic year" });
      }
    }

    if (semesterId !== null) {
      const [semesterRows] = await connection.query("SELECT id, department_id FROM semesters WHERE id = ? AND status = 'Active' LIMIT 1", [semesterId]);
      if (!semesterRows.length) {
        await connection.rollback();
        return res.status(400).json({ error: "Select an existing active semester" });
      }
      if (courseRows[0].semester_id && Number(courseRows[0].semester_id) !== semesterId) {
        await connection.rollback();
        return res.status(400).json({ error: "The selected semester does not match this course" });
      }
      if (courseRows[0].department_id && semesterRows[0].department_id && Number(courseRows[0].department_id) !== Number(semesterRows[0].department_id)) {
        await connection.rollback();
        return res.status(400).json({ error: "The selected semester belongs to a different department" });
      }
    }

    if (sectionIdInput !== null) {
      const resolved = await resolveAssignmentSection(connection, sectionIdInput, semesterId);
      if (resolved.error) {
        await connection.rollback();
        return res.status(400).json({ error: resolved.error });
      }
      sectionId = resolved.sectionId;
      section = resolved.section;
    }

    const [existingRows] = await connection.query(
      `SELECT id, status FROM teacher_courses
       WHERE teacher_id = ? AND course_id = ?
         AND academic_year_id <=> ? AND semester_id <=> ?
         AND COALESCE(NULLIF(TRIM(section), ''), '') = COALESCE(NULLIF(TRIM(?), ''), '')
       LIMIT 1 FOR UPDATE`,
      [teacherId, courseId, academicYearId, semesterId, section]
    );

    if (existingRows.length) {
      const existing = existingRows[0];

      if (existing.status === "Inactive" && status === "Active") {
        await connection.query(
          "UPDATE teacher_courses SET status = 'Active', section_id = ? WHERE id = ?",
          [sectionId, existing.id]
        );
        await connection.commit();

        writeAuditLog(req, {
          action: "TEACHER_COURSE_ASSIGNMENT_REACTIVATED",
          entityType: "teacher_course_assignment",
          entityId: existing.id,
          newValues: { teacherId, courseId, academicYearId, semesterId, section, sectionId, status: "Active" },
        });

        return res.json({
          success: true,
          id: existing.id,
          teacher_id: teacherId,
          course_id: courseId,
          academic_year_id: academicYearId,
          semester_id: semesterId,
          section,
          section_id: sectionId,
          status: "Active",
          reactivated: true,
        });
      }

      await connection.rollback();
      return res.status(409).json({
        error: "An assignment record already exists for this course offering. Edit the existing record instead.",
      });
    }

    const [result] = await connection.query(
      `INSERT INTO teacher_courses
       (teacher_id, course_id, academic_year_id, semester_id, section, section_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [teacherId, courseId, academicYearId, semesterId, section, sectionId, status]
    );
    await connection.commit();

    writeAuditLog(req, {
      action: "TEACHER_COURSE_ASSIGNED",
      entityType: "teacher_course_assignment",
      entityId: result.insertId,
      newValues: { teacherId, courseId, academicYearId, semesterId, section, sectionId, status },
    });

    return res.status(201).json({
      success: true,
      id: result.insertId,
      teacher_id: teacherId,
      course_id: courseId,
      academic_year_id: academicYearId,
      semester_id: semesterId,
      section,
      section_id: sectionId,
      status,
    });
  } catch (err) {
    if (connection) await connection.rollback();
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "This teacher already has an assignment for the selected course offering" });
    }
    if (err.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(400).json({ error: "One or more selected academic records do not exist" });
    }
    console.error("Could not assign course to teacher:", err);
    return res.status(500).json({ error: "Could not assign course to teacher" });
  } finally {
    if (connection) connection.release();
  }
}

async function updateTeacherCourseAssignment(req, res) {
  const assignmentId = Number(req.params.assignmentId);
  if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
    return res.status(400).json({ error: "Valid assignmentId is required" });
  }

  let connection;
  try {
    connection = await db.promise().getConnection();
    await connection.beginTransaction();

    const [currentRows] = await connection.query(
      `SELECT id, teacher_id, course_id, academic_year_id, semester_id, section, section_id, status
       FROM teacher_courses WHERE id = ? LIMIT 1 FOR UPDATE`,
      [assignmentId]
    );
    if (!currentRows.length) {
      await connection.rollback();
      return res.status(404).json({ error: "Course assignment not found" });
    }
    const current = currentRows[0];
    const body = req.body || {};
    const teacherId = body.teacher_id === undefined ? Number(current.teacher_id) : Number(body.teacher_id);
    const courseId = body.course_id === undefined ? Number(current.course_id) : Number(body.course_id);
    const academicYearId = body.academic_year_id === undefined ? (current.academic_year_id == null ? null : Number(current.academic_year_id)) : (body.academic_year_id === null || body.academic_year_id === "" ? null : Number(body.academic_year_id));
    const semesterId = body.semester_id === undefined ? (current.semester_id == null ? null : Number(current.semester_id)) : (body.semester_id === null || body.semester_id === "" ? null : Number(body.semester_id));
    let section = current.section;
    let sectionId = current.section_id == null ? null : Number(current.section_id);
    let sectionToCheck = sectionId;
    if (body.section_id !== undefined) {
      sectionToCheck = body.section_id === "" ? null : body.section_id;
      if (sectionToCheck === null) { section = null; sectionId = null; }
    } else if (body.section !== undefined) {
      if (body.section != null && String(body.section).trim()) {
        await connection.rollback();
        return res.status(400).json({ error: FREE_TEXT_SECTION_ERROR });
      }
      section = null;
      sectionId = null;
      sectionToCheck = null;
    }
    const status = body.status === undefined ? current.status : body.status;

    if (!Number.isInteger(teacherId) || teacherId <= 0 || !Number.isInteger(courseId) || courseId <= 0 ||
        (academicYearId !== null && (!Number.isInteger(academicYearId) || academicYearId <= 0)) ||
        (semesterId !== null && (!Number.isInteger(semesterId) || semesterId <= 0)) ||
        !["Active", "Inactive"].includes(status)) {
      await connection.rollback();
      return res.status(400).json({ error: "Invalid assignment information" });
    }

    if (status === "Active") {
      const [teacherRows] = await connection.query(
        `SELECT t.id FROM teachers t LEFT JOIN users u ON u.id = t.user_id
         WHERE t.id = ? AND LOWER(t.status) = 'active' AND LOWER(t.registration_status) = 'approved'
           AND (t.user_id IS NULL OR LOWER(u.status) = 'active') LIMIT 1`,
        [teacherId]
      );
      if (!teacherRows.length) {
        await connection.rollback();
        return res.status(400).json({ error: "Only active teacher accounts can have active course assignments" });
      }
    }

    const [courseRows] = await connection.query("SELECT id, semester_id, department_id FROM courses WHERE id = ? LIMIT 1", [courseId]);
    if (!courseRows.length) {
      await connection.rollback();
      return res.status(404).json({ error: "Course not found" });
    }
    if (academicYearId !== null) {
      const [rows] = await connection.query("SELECT id FROM academic_years WHERE id = ? AND status = 'Active' LIMIT 1", [academicYearId]);
      if (!rows.length) {
        await connection.rollback();
        return res.status(400).json({ error: "Select an existing active academic year" });
      }
    }
    if (semesterId !== null) {
      const [rows] = await connection.query("SELECT id, department_id FROM semesters WHERE id = ? AND status = 'Active' LIMIT 1", [semesterId]);
      if (!rows.length) {
        await connection.rollback();
        return res.status(400).json({ error: "Select an existing active semester" });
      }
      if (courseRows[0].semester_id && Number(courseRows[0].semester_id) !== semesterId) {
        await connection.rollback();
        return res.status(400).json({ error: "The selected semester does not match this course" });
      }
      if (courseRows[0].department_id && rows[0].department_id && Number(courseRows[0].department_id) !== Number(rows[0].department_id)) {
        await connection.rollback();
        return res.status(400).json({ error: "The selected semester belongs to a different department" });
      }
    }

    if (sectionToCheck !== null) {
      const resolved = await resolveAssignmentSection(connection, sectionToCheck, semesterId);
      if (resolved.error) {
        await connection.rollback();
        return res.status(400).json({ error: resolved.error });
      }
      sectionId = resolved.sectionId;
      section = resolved.section;
    }

    const [duplicates] = await connection.query(
      `SELECT id FROM teacher_courses
       WHERE id <> ? AND teacher_id = ? AND course_id = ?
         AND academic_year_id <=> ? AND semester_id <=> ?
         AND COALESCE(NULLIF(TRIM(section), ''), '') = COALESCE(NULLIF(TRIM(?), ''), '')
       LIMIT 1 FOR UPDATE`,
      [assignmentId, teacherId, courseId, academicYearId, semesterId, section]
    );

    if (duplicates.length) {
      await connection.rollback();
      return res.status(409).json({
        error: "An assignment record already exists for this course offering. Edit the existing record instead.",
      });
    }

    await connection.query(
      `UPDATE teacher_courses SET teacher_id = ?, course_id = ?, academic_year_id = ?,
       semester_id = ?, section = ?, section_id = ?, status = ? WHERE id = ?`,
      [teacherId, courseId, academicYearId, semesterId, section, sectionId, status, assignmentId]
    );
    await connection.commit();

    writeAuditLog(req, {
      action: "TEACHER_COURSE_ASSIGNMENT_UPDATED",
      entityType: "teacher_course_assignment",
      entityId: assignmentId,
      oldValues: current,
      newValues: { teacherId, courseId, academicYearId, semesterId, section, sectionId, status },
    });
    return res.json({ success: true, id: assignmentId, teacher_id: teacherId, course_id: courseId, academic_year_id: academicYearId, semester_id: semesterId, section, section_id: sectionId, status });
  } catch (err) {
    if (connection) await connection.rollback();
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "This teacher already has an assignment for the selected course offering" });
    if (err.code === "ER_NO_REFERENCED_ROW_2") return res.status(400).json({ error: "One or more selected academic records do not exist" });
    console.error("Could not update course assignment:", err);
    return res.status(500).json({ error: "Could not update course assignment" });
  } finally {
    if (connection) connection.release();
  }
}

function deleteTeacherCourseAssignment(req, res) {
  const assignmentId = Number(req.params.assignmentId);

  if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
    return res.status(400).json({
      error: "Valid assignmentId is required",
    });
  }

  db.query(
    `SELECT id, teacher_id, course_id, academic_year_id, semester_id,
            section, status
     FROM teacher_courses
     WHERE id = ?
     LIMIT 1`,
    [assignmentId],
    (findErr, rows) => {
      if (findErr) {
        console.error("Failed to find course assignment:", findErr);

        return res.status(500).json({
          error: "Could not find course assignment",
        });
      }

      const oldAssignment = rows[0];

      if (!oldAssignment) {
        return res.status(404).json({
          error: "Course assignment not found",
        });
      }

      db.query(
        "UPDATE teacher_courses SET status = 'Inactive' WHERE id = ?",
        [assignmentId],
        (err, result) => {
          if (err) {
            console.error("Failed to delete course assignment:", err);

            return res.status(500).json({
              error: "Could not delete course assignment",
            });
          }

          if (!result.affectedRows) {
            return res.status(404).json({
              error: "Course assignment not found",
            });
          }

          writeAuditLog(req, {
            action: "TEACHER_COURSE_ASSIGNMENT_DELETED",
            entityType: "teacher_course_assignment",
            entityId: assignmentId,
            oldValues: oldAssignment,
          });

          return res.json({
            success: true,
            message: "Course assignment removed successfully",
          });
        }
      );
    }
  );
}

// Teacher self-service endpoints.
// Teacher identity comes only from requireTeacher middleware.

function getMyTeacherProfile(req, res) {
  const t = req.teacher;

  return res.json({
    id: t.id,
    teacherId: t.teacher_id,
    name: t.name,
    email: t.email,
    department: t.department,
    designation: t.designation,
  });
}

function getMyTeacherCourses(req, res) {
  db.query(
    `SELECT c.id, tc.id AS assignmentId, c.course_code, c.course_name, c.credits,
            tc.academic_year_id, tc.semester_id, tc.section
     FROM teacher_courses tc
     INNER JOIN courses c ON c.id = tc.course_id
     WHERE tc.teacher_id = ? AND tc.status = 'Active'
     ORDER BY c.course_code ASC`,
    [req.teacher.id],
    (err, rows) => {
      if (err) {
        console.error("Teacher courses error:", err);

        return res.status(500).json({
          error: "Could not load assigned courses",
        });
      }

      return res.json(rows);
    }
  );
}

// Active students of the teacher's active course assignments, limited to the assignment's
// section when it has one, as the attendance roster is (one parameter: teachers.id).
const MY_STUDENTS_SQL = `SELECT DISTINCT
       s.student_id AS studentId,
       s.name,
       s.email,
       s.course,
       s.year,
       s.status
     FROM teacher_courses tc
     INNER JOIN course_selections cs
       ON cs.course_id = tc.course_id
      AND cs.academic_year_id = tc.academic_year_id
      AND cs.semester_id = tc.semester_id
      AND cs.selection_status = 'Selected'
     INNER JOIN student_enrollments se
       ON se.student_id = cs.student_id
      AND se.academic_year_id = cs.academic_year_id
      AND se.semester_id = cs.semester_id
      AND se.status = 'Active'
      AND (tc.section_id IS NULL OR se.section_id = tc.section_id)
     INNER JOIN students s
       ON s.student_id = cs.student_id
     WHERE tc.teacher_id = ?
       AND tc.status = 'Active'
       AND s.status = 'Active'`;

function getMyTeacherStudents(req, res) {
  db.query(
    `${MY_STUDENTS_SQL}
     ORDER BY s.name ASC`,
    [req.teacher.id],
    (err, rows) => {
      if (err) {
        console.error("Teacher students error:", err);

        return res.status(500).json({
          error: "Could not load students for assigned courses",
        });
      }

      return res.json(rows);
    }
  );
}

function getMyTeacherTimetable(req, res) {
  db.query(
    `SELECT tt.id, tt.version_id, tt.day_of_week, tt.start_time, tt.end_time,
            tt.room, tt.room_id, tt.semester, tt.academic_year, tt.session_type,
            c.course_code, c.course_name, sec.section_code
     FROM timetable_entries tt
     LEFT JOIN courses c ON c.id = tt.course_id
     LEFT JOIN sections sec ON sec.id = tt.section_id
     LEFT JOIN timetable_versions tv ON tv.id = tt.version_id
     LEFT JOIN academic_years tay ON tay.id = tv.academic_year_id
     WHERE tt.teacher_id = ?
       AND (tt.version_id IS NULL OR tv.status = 'published')
       AND (tt.version_id IS NULL OR (tay.start_date <= ? AND tay.end_date >= ?))
       AND (tt.effective_from IS NULL OR tt.effective_from <= ?)
       AND (tt.effective_until IS NULL OR tt.effective_until >= ?)
     ORDER BY FIELD(tt.day_of_week,'Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'),
              tt.start_time ASC`,
    [req.teacher.id, localDate(), localDate(), localDate(), localDate()],
    (err, rows) => {
      if (err) {
        console.error("Teacher timetable error:", err);

        return res.status(500).json({
          error: "Could not load your timetable",
        });
      }

      return res.json(rows);
    }
  );
}

function parseProfileData(value) {
  if (!value) {
    return {};
  }

  if (typeof value === "object") {
    return value;
  }

  try {
    const parsed = JSON.parse(value);

    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

const PROFILE_FIELDS = ["name", "phone", "dateOfBirth", "gender", "qualification", "specialization", "experienceYears", "emergencyContactName", "emergencyContactPhone", "address", "bio"];


function getMyTeacherProfileForEdit(req, res) {
  const teacherId = req.teacher.id;
  db.query(
    `SELECT t.id, t.teacher_id, t.name, t.email, t.phone, t.department, t.designation,
            p.profile_data, r.id AS request_id, r.status AS request_status, r.admin_note
     FROM teachers t
     LEFT JOIN teacher_profiles p ON p.teacher_id = t.teacher_id
     LEFT JOIN teacher_profile_requests r ON r.teacher_id = t.id
     WHERE t.id = ? ORDER BY r.created_at DESC, r.id DESC LIMIT 1`,
    [teacherId],
    (err, rows) => {
      if (err) {
        console.error("Teacher profile load error:", err);
        return res.status(500).json({ error: "Could not load your profile" });
      }
      const row = rows[0];
      if (!row) return res.status(404).json({ error: "Teacher profile not found" });
      const approved = parseProfileData(row.profile_data);
      const profile = {
        teacherId: row.teacher_id, name: row.name, email: row.email, phone: row.phone || "",
        department: row.department, designation: row.designation, ...approved,
      };
      return res.json({ profile, request: row.request_id ? { id: row.request_id, status: row.request_status, admin_note: row.admin_note || "" } : null });
    }
  );
}

// A real calendar date (no 30 February) that is not in the future.
function isPastCalendarDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return false;
  return date.getTime() <= Date.now();
}

function submitMyTeacherProfile(req, res) {
  const teacherId = req.teacher.id;
  const body = req.body || {};
  const profile = {};
  for (const field of PROFILE_FIELDS) {
    let value = body[field] == null ? "" : String(body[field]).trim();
    const max = field === "address" ? 1000 : field === "bio" ? 2000 : 180;
    if (value.length > max) return res.status(400).json({ error: `${field} must be ${max} characters or fewer` });
    profile[field] = value;
  }
  if (!profile.name) return res.status(400).json({ error: "Full name is required" });
  if (profile.experienceYears && (!/^\d+$/.test(profile.experienceYears) || Number(profile.experienceYears) > 60)) {
    return res.status(400).json({ error: "Experience must be a whole number from 0 to 60" });
  }
  profile.experienceYears = profile.experienceYears === "" ? "" : Number(profile.experienceYears);
  if (profile.dateOfBirth && !isPastCalendarDate(profile.dateOfBirth)) return res.status(400).json({ error: "Enter a valid date of birth" });
  db.query("SELECT id FROM teacher_profile_requests WHERE teacher_id = ? AND status = 'Pending' LIMIT 1", [teacherId], (findErr, rows) => {
    if (findErr) return res.status(500).json({ error: "Could not verify pending profile requests" });
    if (rows.length) return res.status(409).json({ error: "You already have a profile update awaiting approval" });
    db.query(
      "INSERT INTO teacher_profile_requests (teacher_id, submitted_data, status) VALUES (?, ?, 'Pending')",
      [teacherId, JSON.stringify(profile)],
      (insertErr, result) => {
        if (insertErr) {
          console.error("Teacher profile submission error:", insertErr);
          return res.status(500).json({ error: "Could not submit profile changes" });
        }
        writeAuditLog(req, {
          action: "TEACHER_PROFILE_SUBMITTED",
          entityType: "teacher_profile_request",
          entityId: result.insertId,
          newValues: { teacher_id: teacherId, fields: Object.keys(profile).filter((key) => profile[key] !== "") },
        });
        return res.status(201).json({ message: "Profile changes submitted for administrator approval.", request: { id: result.insertId, status: "Pending", admin_note: "" } });
      }
    );
  });
}

function getTeacherProfileRequests(req, res) {
  db.query(
    `SELECT
       r.id,
       r.teacher_id,
       r.submitted_data,
       r.status,
       r.admin_note,
       r.created_at,
       t.teacher_id AS teacher_code,
       t.name AS current_name,
       t.email,
       t.phone,
       t.department,
       t.designation,
       p.profile_data AS current_profile_data
     FROM teacher_profile_requests r
     INNER JOIN teachers t ON t.id = r.teacher_id
     LEFT JOIN teacher_profiles p ON p.teacher_id = t.teacher_id
     WHERE r.status = 'Pending'
     ORDER BY r.created_at ASC`,
    (err, rows) => {
      if (err) {
        console.error("Teacher profile requests error:", err);

        return res.status(500).json({
          error: "Could not load teacher profile requests",
        });
      }

      return res.json(
        rows.map((row) => {
          const submitted = parseProfileData(row.submitted_data);
          const approved = parseProfileData(row.current_profile_data);

          const currentProfile = {
            teacherId: row.teacher_code,
            name: row.current_name || "",
            email: row.email || "",
            phone: row.phone || "",
            department: row.department || "",
            designation: row.designation || "",
            ...approved,
          };

          return {
            id: row.id,
            teacherId: row.teacher_code,
            currentName: row.current_name,
            email: row.email,
            currentProfile,
            submitted,
            status: row.status,
            adminNote: row.admin_note || "",
            createdAt: row.created_at,
          };
        })
      );
    }
  );
}


async function reviewTeacherProfileRequest(req, res) {
  const requestId = Number(req.params.requestId);
  const decision = String(req.body?.decision || "");
  const adminNote = String(req.body?.adminNote || "").trim().slice(0, 1000);

  if (
    !Number.isInteger(requestId) ||
    requestId < 1 ||
    !["Approved", "Rejected"].includes(decision)
  ) {
    return res.status(400).json({
      error: "Choose approve or reject for a valid request",
    });
  }

  let connection;

  try {
    connection = await db.promise().getConnection();
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT *
       FROM teacher_profile_requests
       WHERE id = ? AND status = 'Pending'
       LIMIT 1
       FOR UPDATE`,
      [requestId]
    );

    const request = rows[0];

    if (!request) {
      await connection.rollback();
      return res.status(404).json({
        error: "Pending profile request not found",
      });
    }

    if (decision === "Approved") {
      const [teacherRows] = await connection.query(
        "SELECT teacher_id FROM teachers WHERE id = ? LIMIT 1",
        [request.teacher_id]
      );

    if (!teacherRows.length) {
      await connection.rollback();
      return res.status(404).json({
    error: "Teacher record not found",
  });
}

const teacherCode = teacherRows[0].teacher_id;
      const data = parseProfileData(request.submitted_data);

      if (!Object.keys(data).length || !String(data.name || "").trim()) {
        await connection.rollback();
        return res.status(400).json({
          error: "Submitted profile data is invalid",
        });
      }

      const allowed = {};

      for (const field of PROFILE_FIELDS) {
        allowed[field] = data[field] ?? "";
      }

      await connection.query(
        `INSERT INTO teacher_profiles
          (teacher_id, profile_data, updated_by)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
           profile_data = VALUES(profile_data),
           updated_by = VALUES(updated_by),
           updated_at = CURRENT_TIMESTAMP`,
        [
          teacherCode,
          JSON.stringify(allowed),
          req.user?.id || null,
        ]
      );

      await connection.query(
        `UPDATE teachers
         SET name = ?, phone = ?
         WHERE id = ?`,
        [
          allowed.name,
          allowed.phone || null,
          request.teacher_id,
        ]
      );
    }

    const [updateResult] = await connection.query(
      `UPDATE teacher_profile_requests
       SET status = ?,
           admin_note = ?,
           reviewed_by = ?,
           reviewed_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'Pending'`,
      [
        decision,
        adminNote || null,
        req.user?.id || null,
        requestId,
      ]
    );

    if (!updateResult.affectedRows) {
      await connection.rollback();
      return res.status(409).json({
        error: "This request has already been reviewed",
      });
    }

    await connection.commit();

    writeAuditLog(req, {
      action: `TEACHER_PROFILE_${decision.toUpperCase()}`,
      entityType: "teacher_profile_request",
      entityId: requestId,
      newValues: {
        teacherId: request.teacher_id,
        decision,
        adminNote,
      },
    });

    return res.json({
      success: true,
      message: `Profile request ${decision.toLowerCase()}.`,
    });
  } catch (err) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Profile request rollback error:", rollbackError);
      }
    }

    console.error("Teacher profile review error:", err);

    return res.status(500).json({
      error: "Could not review profile request",
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
}


module.exports = {
  getTeachers,
  updateTeacher,
  deleteTeacher,
  getTeacherCourseAssignments,
  assignCourseToTeacher,
  updateTeacherCourseAssignment,
  deleteTeacherCourseAssignment,
  getMyTeacherProfile,
  getMyTeacherProfileForEdit,
  submitMyTeacherProfile,
  getTeacherProfileRequests,
  reviewTeacherProfileRequest,
  getMyTeacherCourses,
  getMyTeacherStudents,
  MY_STUDENTS_SQL,
  getMyTeacherTimetable,
};