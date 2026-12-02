// Student learning tools: my courses, assignments and submissions, course materials, course
// announcements, the anonymous course evaluation, admit cards, the digital ID card and the
// profile photo. A student only reaches the offerings of the courses they selected in their
// active enrollment (same rule the teacher's student list uses).
const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { notifyTeacher } = require("../utils/notify");
const { localDate } = require("../utils/dateUtils");
const { storedKey, removeStored, removeUploaded, sendStored } = require("../utils/uploads");
const { REDUCED_SQL, REFUNDED_SQL, balanceCents } = require("./feeController");
const { minimumAttendance } = require("./teacherLearningController");
const {
  RATING_KEYS,
  attendancePercent,
  submissionDecision,
  admitEligibility,
  validEvaluation,
} = require("../utils/learningRules");

const pool = () => db.promise();

const MY_OFFERINGS_SQL = `
  SELECT DISTINCT tc.id AS offeringId, tc.teacher_id, c.id AS courseId, c.course_code AS courseCode,
         c.course_name AS courseName, c.credits, t.name AS teacherName, t.designation AS teacherDesignation,
         t.email AS teacherEmail, sec.section_code AS sectionCode, ay.year_name AS academicYear,
         sem.semester_name AS semester
  FROM course_selections cs
  INNER JOIN student_enrollments se
    ON se.student_id = cs.student_id AND se.academic_year_id = cs.academic_year_id
   AND se.semester_id = cs.semester_id AND se.status = 'Active'
  INNER JOIN teacher_courses tc
    ON tc.course_id = cs.course_id AND tc.academic_year_id = cs.academic_year_id
   AND tc.semester_id = cs.semester_id AND tc.status = 'Active'
   AND (tc.section_id IS NULL OR se.section_id = tc.section_id)
  INNER JOIN courses c ON c.id = cs.course_id
  INNER JOIN teachers t ON t.id = tc.teacher_id
  LEFT JOIN sections sec ON sec.id = tc.section_id
  LEFT JOIN academic_years ay ON ay.id = cs.academic_year_id
  LEFT JOIN semesters sem ON sem.id = cs.semester_id
  WHERE cs.student_id = ? AND cs.selection_status = 'Selected'`;

function idParam(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function fail(res, err, message) {
  console.error(message, err);
  return res.status(500).json({ error: message });
}

async function myOfferings(studentId) {
  const [rows] = await pool().query(`${MY_OFFERINGS_SQL} ORDER BY c.course_code`, [studentId]);
  return rows;
}

async function myOfferingIds(studentId) {
  return (await myOfferings(studentId)).map((row) => row.offeringId);
}

function inList(ids) {
  return ids.length ? ids.map(() => "?").join(",") : "NULL";
}

/* ---------- My courses ---------- */

async function listMyCourses(req, res) {
  try {
    const offerings = await myOfferings(req.user.studentId);
    const ids = offerings.map((row) => row.offeringId);
    const counts = new Map();
    if (ids.length) {
      const [rows] = await pool().query(
        `SELECT tc.id,
                (SELECT COUNT(*) FROM course_materials m WHERE m.teacher_course_id = tc.id AND m.deleted_at IS NULL) AS materials,
                (SELECT COUNT(*) FROM course_assignments a WHERE a.teacher_course_id = tc.id AND a.deleted_at IS NULL AND a.status <> 'Draft') AS assignments,
                (SELECT COUNT(*) FROM course_announcements n WHERE n.teacher_course_id = tc.id AND n.deleted_at IS NULL) AS announcements
         FROM teacher_courses tc WHERE tc.id IN (${inList(ids)})`,
        ids
      );
      rows.forEach((row) => counts.set(row.id, row));
      const [attendance] = await pool().query(
        `SELECT ses.teacher_course_id AS id, SUM(ar.status = 'Present') AS present, SUM(ar.status = 'Late') AS late, SUM(ar.status = 'Absent') AS absent
         FROM attendance_records ar
         INNER JOIN attendance_sessions ses ON ses.id = ar.attendance_session_id AND ses.status <> 'Cancelled'
         WHERE ar.student_id = ? AND ses.teacher_course_id IN (${inList(ids)})
         GROUP BY ses.teacher_course_id`,
        [req.user.studentId, ...ids]
      );
      attendance.forEach((row) => {
        const entry = counts.get(row.id) || {};
        entry.attendance = attendancePercent(row);
        counts.set(row.id, entry);
      });
    }
    const minimum = await minimumAttendance();
    return res.json({
      minimumAttendance: minimum,
      courses: offerings.map((row) => {
        const extra = counts.get(row.offeringId) || {};
        return {
          offeringId: row.offeringId,
          courseId: row.courseId,
          courseCode: row.courseCode,
          courseName: row.courseName,
          credits: Number(row.credits),
          teacherName: row.teacherName,
          teacherDesignation: row.teacherDesignation,
          teacherEmail: row.teacherEmail,
          sectionCode: row.sectionCode,
          academicYear: row.academicYear,
          semester: row.semester,
          materials: Number(extra.materials || 0),
          assignments: Number(extra.assignments || 0),
          announcements: Number(extra.announcements || 0),
          attendance: extra.attendance === undefined ? null : extra.attendance,
        };
      }),
    });
  } catch (err) {
    return fail(res, err, "Could not load your courses");
  }
}

/* ---------- Assignments ---------- */

async function listMyAssignments(req, res) {
  try {
    const ids = await myOfferingIds(req.user.studentId);
    if (!ids.length) return res.json([]);
    const [rows] = await pool().query(
      `SELECT a.id, a.teacher_course_id, a.title, a.instructions, a.max_marks,
              DATE_FORMAT(a.due_at, '%Y-%m-%d %H:%i') AS due_at, a.allow_late, a.allow_resubmit,
              a.attachment_name, a.attachment_path IS NOT NULL AS has_attachment, a.status,
              c.course_code, c.course_name, t.name AS teacher_name,
              sub.id AS submission_id, DATE_FORMAT(sub.submitted_at, '%Y-%m-%d %H:%i') AS submitted_at,
              sub.is_late, sub.attempt, sub.file_name, sub.content, sub.marks, sub.feedback,
              DATE_FORMAT(sub.graded_at, '%Y-%m-%d %H:%i') AS graded_at
       FROM course_assignments a
       INNER JOIN teacher_courses tc ON tc.id = a.teacher_course_id
       INNER JOIN courses c ON c.id = tc.course_id
       INNER JOIN teachers t ON t.id = tc.teacher_id
       LEFT JOIN assignment_submissions sub ON sub.assignment_id = a.id AND sub.student_id = ?
       WHERE a.teacher_course_id IN (${inList(ids)}) AND a.deleted_at IS NULL AND a.status <> 'Draft'
       ORDER BY a.due_at ASC, a.id ASC`,
      [req.user.studentId, ...ids]
    );
    const now = new Date();
    return res.json(rows.map((row) => {
      const due = new Date(String(row.due_at).replace(" ", "T"));
      const submission = row.submission_id ? {
        id: row.submission_id,
        submittedAt: row.submitted_at,
        late: Boolean(Number(row.is_late)),
        attempt: Number(row.attempt),
        fileName: row.file_name,
        content: row.content || "",
        marks: row.marks === null ? null : Number(row.marks),
        feedback: row.feedback || "",
        gradedAt: row.graded_at,
      } : null;
      let state = "Open";
      if (submission && submission.marks !== null) state = "Graded";
      else if (submission) state = "Submitted";
      else if (row.status === "Closed") state = "Closed";
      else if (due < now) state = Number(row.allow_late) ? "Overdue" : "Missed";
      return {
        id: row.id,
        offeringId: row.teacher_course_id,
        title: row.title,
        instructions: row.instructions || "",
        maxMarks: Number(row.max_marks),
        dueAt: row.due_at,
        allowLate: Boolean(Number(row.allow_late)),
        allowResubmit: Boolean(Number(row.allow_resubmit)),
        attachmentName: row.attachment_name,
        hasAttachment: Boolean(Number(row.has_attachment)),
        status: row.status,
        courseCode: row.course_code,
        courseName: row.course_name,
        teacherName: row.teacher_name,
        state,
        submission,
      };
    }));
  } catch (err) {
    return fail(res, err, "Could not load your assignments");
  }
}

async function myAssignment(studentId, assignmentId) {
  const ids = await myOfferingIds(studentId);
  if (!ids.length) return null;
  const [rows] = await pool().query(
    `SELECT a.*, c.course_code, tc.teacher_id FROM course_assignments a
     INNER JOIN teacher_courses tc ON tc.id = a.teacher_course_id
     INNER JOIN courses c ON c.id = tc.course_id
     WHERE a.id = ? AND a.deleted_at IS NULL AND a.status <> 'Draft' AND a.teacher_course_id IN (${inList(ids)})`,
    [assignmentId, ...ids]
  );
  return rows[0] || null;
}

async function submitAssignment(req, res) {
  const assignmentId = idParam(req.params.id);
  try {
    const assignment = assignmentId ? await myAssignment(req.user.studentId, assignmentId) : null;
    if (!assignment) {
      removeUploaded(req);
      return res.status(404).json({ error: "Assignment not found" });
    }
    const content = String((req.body || {}).content || "").trim();
    if (content.length > 20000) {
      removeUploaded(req);
      return res.status(400).json({ error: "Your answer may be at most 20000 characters" });
    }
    const [existingRows] = await pool().query(
      "SELECT * FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?",
      [assignmentId, req.user.studentId]
    );
    const existing = existingRows[0] || null;
    if (!req.file && !content && !(existing && existing.file_path)) {
      return res.status(400).json({ error: "Attach a file or write your answer" });
    }
    const decision = submissionDecision(assignment, existing);
    if (!decision.ok) {
      removeUploaded(req);
      return res.status(decision.status).json({ error: decision.error });
    }
    if (existing) {
      await pool().query(
        `UPDATE assignment_submissions SET content = ?, file_path = ?, file_name = ?, file_size = ?, submitted_at = NOW(),
                is_late = ?, attempt = attempt + 1 WHERE id = ?`,
        [content || null, req.file ? storedKey(req.file) : existing.file_path, req.file ? req.file.originalname.slice(0, 255) : existing.file_name,
          req.file ? req.file.size : existing.file_size, decision.late ? 1 : 0, existing.id]
      );
      if (req.file && existing.file_path) removeStored(existing.file_path);
    } else {
      await pool().query(
        `INSERT INTO assignment_submissions (assignment_id, student_id, content, file_path, file_name, file_size, submitted_at, is_late)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), ?)`,
        [assignmentId, req.user.studentId, content || null, storedKey(req.file), req.file ? req.file.originalname.slice(0, 255) : null,
          req.file ? req.file.size : null, decision.late ? 1 : 0]
      );
    }
    writeAuditLog(req, {
      action: existing ? "ASSIGNMENT_RESUBMITTED" : "ASSIGNMENT_SUBMITTED", entityType: "course_assignment", entityId: assignmentId,
      newValues: { studentId: req.user.studentId, late: decision.late, file: req.file ? req.file.originalname : null },
    });
    if (!existing) {
      notifyTeacher(assignment.teacher_id, {
        title: `Submission received: ${assignment.title}`,
        message: `${assignment.course_code}: ${req.user.studentId}${decision.late ? " (late)" : ""}`,
        type: "Assignment",
      });
    }
    return res.status(existing ? 200 : 201).json({ message: decision.late ? "Submitted after the deadline (marked late)" : "Submitted", late: decision.late });
  } catch (err) {
    removeUploaded(req);
    return fail(res, err, "Could not submit your work");
  }
}

async function downloadMyAssignmentFile(req, res) {
  const assignmentId = idParam(req.params.id);
  try {
    const assignment = assignmentId ? await myAssignment(req.user.studentId, assignmentId) : null;
    if (!assignment || !assignment.attachment_path) return res.status(404).json({ error: "File not found" });
    return sendStored(res, assignment.attachment_path, assignment.attachment_name);
  } catch (err) {
    return fail(res, err, "Could not download the file");
  }
}

async function downloadMySubmissionFile(req, res) {
  const assignmentId = idParam(req.params.id);
  try {
    const [rows] = assignmentId ? await pool().query(
      "SELECT file_path, file_name FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?",
      [assignmentId, req.user.studentId]
    ) : [[]];
    if (!rows.length || !rows[0].file_path) return res.status(404).json({ error: "File not found" });
    return sendStored(res, rows[0].file_path, rows[0].file_name);
  } catch (err) {
    return fail(res, err, "Could not download the file");
  }
}

/* ---------- Materials and announcements ---------- */

async function listMyMaterials(req, res) {
  try {
    const ids = await myOfferingIds(req.user.studentId);
    if (!ids.length) return res.json([]);
    const [rows] = await pool().query(
      `SELECT m.id, m.teacher_course_id AS offeringId, m.title, m.description, m.week_no AS week, m.material_type AS type,
              m.file_name AS fileName, m.file_size AS fileSize, m.file_path IS NOT NULL AS hasFile, m.link_url AS link,
              m.created_at AS createdAt, c.course_code AS courseCode, c.course_name AS courseName
       FROM course_materials m
       INNER JOIN teacher_courses tc ON tc.id = m.teacher_course_id
       INNER JOIN courses c ON c.id = tc.course_id
       WHERE m.teacher_course_id IN (${inList(ids)}) AND m.deleted_at IS NULL
       ORDER BY c.course_code, COALESCE(m.week_no, 999), m.created_at DESC`,
      ids
    );
    return res.json(rows.map((row) => ({ ...row, hasFile: Boolean(Number(row.hasFile)), fileSize: row.fileSize ? Number(row.fileSize) : null, week: row.week === null ? null : Number(row.week) })));
  } catch (err) {
    return fail(res, err, "Could not load course materials");
  }
}

async function downloadMyMaterialFile(req, res) {
  const materialId = idParam(req.params.id);
  try {
    const ids = await myOfferingIds(req.user.studentId);
    const [rows] = materialId && ids.length ? await pool().query(
      `SELECT file_path, file_name FROM course_materials WHERE id = ? AND deleted_at IS NULL AND teacher_course_id IN (${inList(ids)})`,
      [materialId, ...ids]
    ) : [[]];
    if (!rows.length || !rows[0].file_path) return res.status(404).json({ error: "File not found" });
    return sendStored(res, rows[0].file_path, rows[0].file_name);
  } catch (err) {
    return fail(res, err, "Could not download the file");
  }
}

async function listMyAnnouncements(req, res) {
  try {
    const ids = await myOfferingIds(req.user.studentId);
    if (!ids.length) return res.json([]);
    const [rows] = await pool().query(
      `SELECT a.id, a.teacher_course_id AS offeringId, a.title, a.body, a.created_at AS createdAt,
              c.course_code AS courseCode, c.course_name AS courseName, t.name AS teacherName
       FROM course_announcements a
       INNER JOIN teacher_courses tc ON tc.id = a.teacher_course_id
       INNER JOIN courses c ON c.id = tc.course_id
       INNER JOIN teachers t ON t.id = tc.teacher_id
       WHERE a.teacher_course_id IN (${inList(ids)}) AND a.deleted_at IS NULL
       ORDER BY a.created_at DESC, a.id DESC LIMIT 100`,
      ids
    );
    return res.json(rows);
  } catch (err) {
    return fail(res, err, "Could not load course announcements");
  }
}

/* ---------- Course evaluation (anonymous) ---------- */

async function evaluationOpen() {
  const [rows] = await pool().query("SELECT setting_value FROM system_settings WHERE setting_key = 'evaluation.open' LIMIT 1");
  return !rows.length || ["1", "true", "yes"].includes(String(rows[0].setting_value).toLowerCase());
}

async function listMyEvaluations(req, res) {
  try {
    const offerings = await myOfferings(req.user.studentId);
    const ids = offerings.map((row) => row.offeringId);
    const [receipts] = ids.length ? await pool().query(
      `SELECT teacher_course_id FROM course_evaluation_receipts WHERE student_id = ? AND teacher_course_id IN (${inList(ids)})`,
      [req.user.studentId, ...ids]
    ) : [[]];
    const done = new Set(receipts.map((row) => row.teacher_course_id));
    return res.json({
      open: await evaluationOpen(),
      courses: offerings.map((row) => ({
        offeringId: row.offeringId, courseCode: row.courseCode, courseName: row.courseName,
        teacherName: row.teacherName, submitted: done.has(row.offeringId),
      })),
    });
  } catch (err) {
    return fail(res, err, "Could not load course evaluations");
  }
}

async function submitEvaluation(req, res) {
  const offeringId = idParam(req.params.offeringId);
  try {
    if (!(await evaluationOpen())) return res.status(409).json({ error: "Course evaluation is closed" });
    const ids = await myOfferingIds(req.user.studentId);
    if (!offeringId || !ids.includes(offeringId)) return res.status(404).json({ error: "Course not found" });
    const body = req.body || {};
    const error = validEvaluation(body);
    if (error) return res.status(400).json({ error });
    const connection = await pool().getConnection();
    try {
      await connection.beginTransaction();
      // The receipt (who) and the answer (what) are separate rows with no link between them.
      await connection.query("INSERT INTO course_evaluation_receipts (teacher_course_id, student_id) VALUES (?, ?)", [offeringId, req.user.studentId]);
      await connection.query(
        `INSERT INTO course_evaluations (teacher_course_id, ${RATING_KEYS.join(", ")}, comments, submitted_on)
         VALUES (?, ${RATING_KEYS.map(() => "?").join(", ")}, ?, CURDATE())`,
        [offeringId, ...RATING_KEYS.map((key) => Number(body[key])), String(body.comments || "").trim() || null]
      );
      await connection.commit();
    } catch (err) {
      await connection.rollback();
      if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "You have already evaluated this course" });
      throw err;
    } finally {
      connection.release();
    }
    return res.status(201).json({ message: "Thank you. Your evaluation was recorded anonymously." });
  } catch (err) {
    return fail(res, err, "Could not record your evaluation");
  }
}

/* ---------- Admit cards ---------- */

async function feeDueBy(studentId, date) {
  const [rows] = await pool().query(
    `SELECT f.amount, ${REDUCED_SQL} AS reduced, ${REFUNDED_SQL} AS refunded,
            (SELECT COALESCE(SUM(p.amount), 0) FROM fee_payments p WHERE p.fee_id = f.id) AS paid
     FROM fee_invoices f
     WHERE f.student_id = ? AND f.status = 'Active' AND f.due_date <= ?`,
    [studentId, date]
  );
  const cents = rows.reduce((sum, row) => sum + balanceCents(row.amount, row.reduced, row.paid, row.refunded), 0);
  return cents / 100;
}

async function myAttendanceOverall(studentId, offeringIds) {
  if (!offeringIds.length) return null;
  const [[row]] = await pool().query(
    `SELECT SUM(ar.status = 'Present') AS present, SUM(ar.status = 'Late') AS late, SUM(ar.status = 'Absent') AS absent
     FROM attendance_records ar
     INNER JOIN attendance_sessions ses ON ses.id = ar.attendance_session_id AND ses.status <> 'Cancelled'
     WHERE ar.student_id = ? AND ses.teacher_course_id IN (${inList(offeringIds)})`,
    [studentId, ...offeringIds]
  );
  return attendancePercent(row || {});
}

async function listMyAdmitCards(req, res) {
  try {
    const studentId = req.user.studentId;
    const offerings = await myOfferings(studentId);
    const courseIds = [...new Set(offerings.map((row) => row.courseId))];
    if (!courseIds.length) return res.json({ minimumAttendance: await minimumAttendance(), cards: [] });
    const [[enrollment]] = await pool().query(
      "SELECT section_id FROM student_enrollments WHERE student_id = ? AND status = 'Active' ORDER BY academic_year_id DESC, semester_id DESC LIMIT 1",
      [studentId]
    );
    const today = localDate();
    const [papers] = await pool().query(
      `SELECT e.id AS examId, e.name AS examName, e.exam_type AS examType, DATE_FORMAT(e.start_date, '%Y-%m-%d') AS startDate,
              DATE_FORMAT(e.end_date, '%Y-%m-%d') AS endDate, e.status,
              c.course_code AS courseCode, c.course_name AS courseName, c.credits,
              DATE_FORMAT(es.exam_date, '%Y-%m-%d') AS date, TIME_FORMAT(es.start_time, '%H:%i') AS startTime,
              TIME_FORMAT(es.end_time, '%H:%i') AS endTime, r.room_code AS room
       FROM examinations e
       INNER JOIN exam_courses ec ON ec.examination_id = e.id
       INNER JOIN courses c ON c.id = ec.course_id
       LEFT JOIN exam_schedules es ON es.exam_course_id = ec.id AND (es.section_id IS NULL OR es.section_id = ?)
       LEFT JOIN rooms r ON r.id = es.room_id
       WHERE e.status IN ('Upcoming', 'Ongoing') AND e.end_date >= ? AND ec.course_id IN (${inList(courseIds)})
       ORDER BY e.start_date, es.exam_date, es.start_time`,
      [enrollment ? enrollment.section_id : null, today, ...courseIds]
    );
    const minimum = await minimumAttendance();
    const attendance = await myAttendanceOverall(studentId, offerings.map((row) => row.offeringId));
    const exams = new Map();
    for (const paper of papers) {
      if (!exams.has(paper.examId)) {
        exams.set(paper.examId, { examId: paper.examId, examName: paper.examName, examType: paper.examType, startDate: paper.startDate, endDate: paper.endDate, status: paper.status, papers: [] });
      }
      exams.get(paper.examId).papers.push({ courseCode: paper.courseCode, courseName: paper.courseName, credits: Number(paper.credits), date: paper.date, startTime: paper.startTime, endTime: paper.endTime, room: paper.room });
    }
    const examIds = [...exams.keys()];
    const [overrides] = examIds.length ? await pool().query(
      `SELECT examination_id, reason FROM admit_card_overrides WHERE student_id = ? AND examination_id IN (${inList(examIds)})`,
      [studentId, ...examIds]
    ) : [[]];
    const overrideBy = new Map(overrides.map((row) => [row.examination_id, row]));
    const cards = [];
    for (const exam of exams.values()) {
      const feeDue = await feeDueBy(studentId, exam.startDate);
      cards.push({ ...exam, feeDue, attendance, ...admitEligibility({ feeDue, attendance, minimum, override: overrideBy.get(exam.examId) }) });
    }
    return res.json({ minimumAttendance: minimum, attendance, cards });
  } catch (err) {
    return fail(res, err, "Could not load your admit cards");
  }
}

/* ---------- Digital ID card and profile ---------- */

async function getMyIdCard(req, res) {
  try {
    const [[row]] = await pool().query(
      `SELECT s.student_id, s.name, s.email, s.course, s.year, s.status, s.created_at,
              d.department_name, d.department_code, sp.date_of_birth, sp.gender, sp.phone, sp.address,
              sp.guardian_name, sp.guardian_phone, sp.profile_photo IS NOT NULL AS has_photo,
              (SELECT sec.section_code FROM student_enrollments se LEFT JOIN sections sec ON sec.id = se.section_id
                WHERE se.student_id = s.student_id AND se.status = 'Active' ORDER BY se.academic_year_id DESC LIMIT 1) AS section_code,
              (SELECT DATE_FORMAT(ay.end_date, '%Y-%m-%d') FROM student_enrollments se INNER JOIN academic_years ay ON ay.id = se.academic_year_id
                WHERE se.student_id = s.student_id AND se.status = 'Active' ORDER BY ay.end_date DESC LIMIT 1) AS valid_until,
              (SELECT sem.semester_name FROM student_enrollments se INNER JOIN semesters sem ON sem.id = se.semester_id
                WHERE se.student_id = s.student_id AND se.status = 'Active' ORDER BY se.academic_year_id DESC, sem.semester_number DESC LIMIT 1) AS semester_name
       FROM students s
       LEFT JOIN departments d ON d.id = s.department_id
       LEFT JOIN student_profiles sp ON sp.student_id = s.student_id
       WHERE s.student_id = ? LIMIT 1`,
      [req.user.studentId]
    );
    if (!row) return res.status(404).json({ error: "Student record not found" });
    const dob = row.date_of_birth instanceof Date ? row.date_of_birth.toISOString().slice(0, 10) : row.date_of_birth;
    return res.json({
      studentId: row.student_id,
      name: row.name,
      email: row.email,
      program: row.course,
      year: row.year,
      status: row.status,
      department: row.department_name,
      departmentCode: row.department_code,
      section: row.section_code,
      semester: row.semester_name,
      dateOfBirth: dob || null,
      gender: row.gender,
      phone: row.phone,
      address: row.address,
      guardianName: row.guardian_name,
      guardianPhone: row.guardian_phone,
      hasPhoto: Boolean(Number(row.has_photo)),
      validUntil: row.valid_until,
      // What the QR code carries: enough for a guard to check the card against the registry.
      verification: `GREENFIELD-UNIVERSITY|${row.student_id}|${row.name}|${row.department_code || ""}|valid:${row.valid_until || ""}`,
    });
  } catch (err) {
    return fail(res, err, "Could not load your ID card");
  }
}

async function uploadMyPhoto(req, res) {
  if (!req.file) return res.status(400).json({ error: "Choose a photo (PNG, JPG or WEBP, at most 2 MB)" });
  try {
    const [[current]] = await pool().query("SELECT profile_photo FROM student_profiles WHERE student_id = ?", [req.user.studentId]);
    if (current) {
      await pool().query("UPDATE student_profiles SET profile_photo = ? WHERE student_id = ?", [storedKey(req.file), req.user.studentId]);
      if (current.profile_photo) removeStored(current.profile_photo);
    } else {
      await pool().query("INSERT INTO student_profiles (student_id, profile_photo) VALUES (?, ?)", [req.user.studentId, storedKey(req.file)]);
    }
    writeAuditLog(req, { action: "STUDENT_PHOTO_UPDATED", entityType: "student_profile", entityId: req.user.studentId });
    return res.json({ message: "Photo updated" });
  } catch (err) {
    removeUploaded(req);
    return fail(res, err, "Could not save your photo");
  }
}

async function getMyPhoto(req, res) {
  try {
    const [[row]] = await pool().query("SELECT profile_photo FROM student_profiles WHERE student_id = ?", [req.user.studentId]);
    if (!row || !row.profile_photo) return res.status(404).json({ error: "No photo" });
    return sendStored(res, row.profile_photo, "photo" + require("path").extname(row.profile_photo));
  } catch (err) {
    return fail(res, err, "Could not load your photo");
  }
}

/* ---------- Administrator: admit card overrides ---------- */

async function listAdmitOverrides(req, res) {
  try {
    const [rows] = await pool().query(
      `SELECT o.id, o.examination_id AS examId, e.name AS examName, o.student_id AS studentId, s.name AS studentName,
              o.reason, o.created_at AS createdAt
       FROM admit_card_overrides o
       INNER JOIN examinations e ON e.id = o.examination_id
       INNER JOIN students s ON s.student_id = o.student_id
       ORDER BY o.created_at DESC LIMIT 500`
    );
    return res.json(rows);
  } catch (err) {
    return fail(res, err, "Could not load admit card overrides");
  }
}

async function createAdmitOverride(req, res) {
  const examId = idParam((req.body || {}).examId);
  const studentId = String((req.body || {}).studentId || "").trim().toUpperCase();
  const reason = String((req.body || {}).reason || "").trim();
  if (!examId || !studentId) return res.status(400).json({ error: "Examination and student are required" });
  if (!reason || reason.length > 255) return res.status(400).json({ error: "A reason is required (at most 255 characters)" });
  try {
    const [[exam]] = await pool().query("SELECT id FROM examinations WHERE id = ?", [examId]);
    const [[student]] = await pool().query("SELECT student_id FROM students WHERE student_id = ?", [studentId]);
    if (!exam || !student) return res.status(404).json({ error: "Examination or student not found" });
    const [result] = await pool().query(
      "INSERT INTO admit_card_overrides (examination_id, student_id, reason, granted_by) VALUES (?, ?, ?, ?)",
      [examId, studentId, reason, req.user.id]
    );
    writeAuditLog(req, { action: "ADMIT_CARD_OVERRIDE_GRANTED", entityType: "admit_card_override", entityId: result.insertId, newValues: { examId, studentId, reason } });
    return res.status(201).json({ id: result.insertId, message: "Admit card allowed for this student" });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "This student already has an override for this examination" });
    return fail(res, err, "Could not save the override");
  }
}

async function deleteAdmitOverride(req, res) {
  const id = idParam(req.params.id);
  try {
    const [[row]] = id ? await pool().query("SELECT * FROM admit_card_overrides WHERE id = ?", [id]) : [[]];
    if (!row) return res.status(404).json({ error: "Override not found" });
    await pool().query("DELETE FROM admit_card_overrides WHERE id = ?", [id]);
    writeAuditLog(req, { action: "ADMIT_CARD_OVERRIDE_REMOVED", entityType: "admit_card_override", entityId: id, oldValues: { examId: row.examination_id, studentId: row.student_id, reason: row.reason } });
    return res.json({ message: "Override removed" });
  } catch (err) {
    return fail(res, err, "Could not remove the override");
  }
}

module.exports = {
  MY_OFFERINGS_SQL,
  listMyCourses,
  listMyAssignments,
  submitAssignment,
  downloadMyAssignmentFile,
  downloadMySubmissionFile,
  listMyMaterials,
  downloadMyMaterialFile,
  listMyAnnouncements,
  listMyEvaluations,
  submitEvaluation,
  listMyAdmitCards,
  getMyIdCard,
  uploadMyPhoto,
  getMyPhoto,
  listAdmitOverrides,
  createAdmitOverride,
  deleteAdmitOverride,
};
