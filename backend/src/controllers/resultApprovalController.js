const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { eligibleSql } = require("./examScheduleController");

// Result approval per examination course: Draft (no row) -> Submitted -> Approved, or Returned
// with a note. Marks and participation change only in Draft or Returned.

const LOCKED = ["Submitted", "Approved"];

async function getResultStatus(conn, examCourseId) {
  const [rows] = await conn.query("SELECT status, review_note FROM exam_result_approvals WHERE exam_course_id = ? LIMIT 1", [examCourseId]);
  return rows.length ? { status: rows[0].status, note: rows[0].review_note } : { status: "Draft", note: null };
}

function lockedMessage(status) {
  return status === "Approved"
    ? "These results are approved; an administrator must return them before marks change."
    : "These results are submitted for approval; they can change after an administrator returns them.";
}

async function completeness(conn, examCourseId, teacherId = null) {
  const teacherFilter = teacherId ? `
      AND EXISTS (
        SELECT 1 FROM teacher_courses tc
        WHERE tc.teacher_id = ? AND tc.course_id = ec.course_id AND LOWER(tc.status) = 'active'
          AND (tc.academic_year_id IS NULL OR tc.academic_year_id = cs.academic_year_id)
          AND (tc.semester_id IS NULL OR tc.semester_id = cs.semester_id)
      )` : "";
  const [students] = await conn.query(eligibleSql(teacherFilter), teacherId ? [examCourseId, teacherId] : [examCourseId]);
  const [marked] = await conn.query("SELECT student_id FROM exam_results WHERE exam_course_id = ?", [examCourseId]);
  const withMarks = new Set(marked.map((row) => row.student_id));
  const missing = students.filter((s) => !withMarks.has(s.studentId) && !["Absent", "Exempted"].includes(s.participation));
  return { eligible: students.length, marked: students.filter((s) => withMarks.has(s.studentId)).length, missing: missing.length };
}

async function loadCourse(conn, examCourseId) {
  const [rows] = await conn.query(
    `SELECT ec.id, ec.examination_id, ec.course_id, c.course_code, e.status AS exam_status, COALESCE(p.is_published, 0) AS is_published
     FROM exam_courses ec INNER JOIN examinations e ON e.id = ec.examination_id INNER JOIN courses c ON c.id = ec.course_id
     LEFT JOIN exam_result_publications p ON p.examination_id = e.id
     WHERE ec.id = ? LIMIT 1`,
    [examCourseId]
  );
  return rows[0] || null;
}

// Moves a course to Submitted. A course is submitted only when every eligible student has marks
// or a recorded Absent or Exempted participation.
async function submit(req, res, examCourseId, teacherId) {
  let conn;
  try {
    conn = await db.promise().getConnection();
    const course = await loadCourse(conn, examCourseId);
    if (!course) return res.status(404).json({ error: "Examination course not found" });
    if (teacherId) {
      const [owns] = await conn.query(
        `SELECT 1 FROM teacher_courses tc INNER JOIN examinations e ON e.id = ?
         WHERE tc.teacher_id = ? AND tc.course_id = ? AND LOWER(tc.status) = 'active'
           AND (tc.academic_year_id IS NULL OR e.academic_year_id IS NULL OR tc.academic_year_id = e.academic_year_id)
           AND (tc.semester_id IS NULL OR e.semester_id IS NULL OR tc.semester_id = e.semester_id) LIMIT 1`,
        [course.examination_id, teacherId, course.course_id]
      );
      if (!owns.length) return res.status(404).json({ error: "Examination course not found for your assignments" });
    }
    if (course.exam_status === "Cancelled") return res.status(409).json({ error: "This examination is cancelled" });
    if (Number(course.is_published) === 1) return res.status(409).json({ error: "Results are already published" });
    const current = await getResultStatus(conn, examCourseId);
    if (LOCKED.includes(current.status)) return res.status(409).json({ error: `These results are already ${current.status.toLowerCase()}.` });
    const counts = await completeness(conn, examCourseId);
    if (counts.eligible === 0) return res.status(400).json({ error: "This course has no eligible students." });
    if (counts.missing > 0) {
      return res.status(400).json({ error: `${counts.missing} eligible student(s) have neither marks nor a recorded Absent or Exempted participation.` });
    }
    await conn.query(
      `INSERT INTO exam_result_approvals (exam_course_id, status, submitted_by, submitted_at, reviewed_by, reviewed_at, review_note)
       VALUES (?, 'Submitted', ?, NOW(), NULL, NULL, NULL)
       ON DUPLICATE KEY UPDATE status = 'Submitted', submitted_by = VALUES(submitted_by), submitted_at = NOW(),
         reviewed_by = NULL, reviewed_at = NULL, review_note = NULL`,
      [examCourseId, req.user.id]
    );
    writeAuditLog(req, {
      action: "EXAM_RESULTS_SUBMITTED",
      entityType: "exam_course",
      entityId: examCourseId,
      oldValues: { status: current.status },
      newValues: { status: "Submitted", by: teacherId ? "teacher" : "administrator", ...counts },
    });
    return res.json({ success: true, status: "Submitted" });
  } catch (err) {
    console.error("Result submit error:", err);
    return res.status(500).json({ error: "Could not submit the results" });
  } finally {
    if (conn) conn.release();
  }
}

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

async function submitAsTeacher(req, res) {
  const examCourseId = parseId(req.params.examCourseId);
  if (!examCourseId) return res.status(400).json({ error: "Invalid examination course" });
  return submit(req, res, examCourseId, req.teacher.id);
}

async function submitAsAdmin(req, res) {
  const examCourseId = parseId(req.params.examCourseId);
  if (!examCourseId) return res.status(400).json({ error: "Invalid examination course" });
  return submit(req, res, examCourseId, null);
}

async function review(req, res, decision) {
  const examCourseId = parseId(req.params.examCourseId);
  if (!examCourseId) return res.status(400).json({ error: "Invalid examination course" });
  const note = String(req.body?.note || "").trim();
  if (decision === "Returned" && (note.length < 5 || note.length > 500)) {
    return res.status(400).json({ error: "A note of 5 to 500 characters is required to return results" });
  }
  if (note.length > 500) return res.status(400).json({ error: "The note can be at most 500 characters" });
  let conn;
  try {
    conn = await db.promise().getConnection();
    const course = await loadCourse(conn, examCourseId);
    if (!course) return res.status(404).json({ error: "Examination course not found" });
    if (Number(course.is_published) === 1) return res.status(409).json({ error: "Results are published; unpublish them first" });
    const current = await getResultStatus(conn, examCourseId);
    if (decision === "Approved" && current.status !== "Submitted") {
      return res.status(409).json({ error: "Only submitted results can be approved" });
    }
    if (decision === "Returned" && !LOCKED.includes(current.status)) {
      return res.status(409).json({ error: "Only submitted or approved results can be returned" });
    }
    const [result] = await conn.query(
      `UPDATE exam_result_approvals SET status = ?, reviewed_by = ?, reviewed_at = NOW(), review_note = ?
       WHERE exam_course_id = ? AND status = ?`,
      [decision, req.user.id, note || null, examCourseId, current.status]
    );
    if (!result.affectedRows) return res.status(409).json({ error: "The results changed meanwhile; reload and try again" });
    writeAuditLog(req, {
      action: decision === "Approved" ? "EXAM_RESULTS_APPROVED" : "EXAM_RESULTS_RETURNED",
      entityType: "exam_course",
      entityId: examCourseId,
      oldValues: { status: current.status },
      newValues: { status: decision, note: note || null },
    });
    return res.json({ success: true, status: decision });
  } catch (err) {
    console.error("Result review error:", err);
    return res.status(500).json({ error: "Could not update the results" });
  } finally {
    if (conn) conn.release();
  }
}

const approveResults = (req, res) => review(req, res, "Approved");
const returnResults = (req, res) => review(req, res, "Returned");

async function listApprovals(req, res) {
  const examinationId = parseId(req.query.examinationId);
  if (!examinationId) return res.status(400).json({ error: "A valid examination is required" });
  try {
    const conn = db.promise();
    const [courses] = await conn.query(
      `SELECT ec.id AS examCourseId, c.course_code AS courseCode, c.course_name AS courseName,
              COALESCE(a.status, 'Draft') AS status, a.review_note AS note,
              DATE_FORMAT(a.submitted_at, '%Y-%m-%d %H:%i') AS submittedAt, DATE_FORMAT(a.reviewed_at, '%Y-%m-%d %H:%i') AS reviewedAt
       FROM exam_courses ec INNER JOIN courses c ON c.id = ec.course_id
       LEFT JOIN exam_result_approvals a ON a.exam_course_id = ec.id
       WHERE ec.examination_id = ? ORDER BY c.course_code`,
      [examinationId]
    );
    const rows = [];
    for (const course of courses) rows.push({ ...course, ...(await completeness(conn, course.examCourseId)) });
    return res.json(rows);
  } catch (err) {
    console.error("Result approvals error:", err);
    return res.status(500).json({ error: "Could not load result approvals" });
  }
}

// Courses of an examination whose results are not approved yet.
async function findUnapprovedCourses(examinationId) {
  const [rows] = await db.promise().query(
    `SELECT c.course_code, COALESCE(a.status, 'Draft') AS status
     FROM exam_courses ec INNER JOIN courses c ON c.id = ec.course_id
     LEFT JOIN exam_result_approvals a ON a.exam_course_id = ec.id
     WHERE ec.examination_id = ? AND COALESCE(a.status, 'Draft') <> 'Approved'
     ORDER BY c.course_code`,
    [examinationId]
  );
  return rows;
}

module.exports = {
  LOCKED,
  getResultStatus,
  lockedMessage,
  submitAsTeacher,
  submitAsAdmin,
  approveResults,
  returnResults,
  listApprovals,
  findUnapprovedCourses,
};
