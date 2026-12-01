const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { isRealDate } = require("../utils/dateUtils");
const { findHolidayOn } = require("../utils/holidayCalendar");

// Examination schedule (date, time, room, section per examination course), eligible students
// and participation records.

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const PARTICIPATION = ["Present", "Absent", "Exempted"];

function localToday() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const toTime = (value) => (String(value).length === 5 ? `${value}:00` : String(value).slice(0, 8));

// Students who may sit an examination course: they selected the course in the examination's
// academic year and semester and hold an active enrollment. sectionFilter limits the list to a
// section (or to the sections a teacher teaches).
function eligibleSql(extraWhere = "") {
  return `
    SELECT DISTINCT s.student_id AS studentId, s.name, en.section_id AS sectionId, sec.section_code AS sectionCode,
           p.status AS participation, p.remarks AS participationRemarks
    FROM exam_courses ec
    INNER JOIN examinations e ON e.id = ec.examination_id
    INNER JOIN course_selections cs
      ON cs.course_id = ec.course_id
     AND LOWER(cs.selection_status) = 'selected'
     AND (e.academic_year_id IS NULL OR cs.academic_year_id = e.academic_year_id)
     AND (e.semester_id IS NULL OR cs.semester_id = e.semester_id)
    INNER JOIN student_enrollments en
      ON en.student_id = cs.student_id
     AND en.academic_year_id = cs.academic_year_id
     AND en.semester_id = cs.semester_id
     AND LOWER(en.status) = 'active'
    INNER JOIN students s ON s.student_id = cs.student_id AND LOWER(s.status) = 'active'
    LEFT JOIN sections sec ON sec.id = en.section_id
    LEFT JOIN exam_participations p ON p.exam_course_id = ec.id AND p.student_id = s.student_id
    WHERE ec.id = ?${extraWhere}
    ORDER BY s.name ASC`;
}

const TEACHER_SECTIONS = `
      AND EXISTS (
        SELECT 1 FROM teacher_courses tc
        WHERE tc.teacher_id = ? AND tc.course_id = ec.course_id AND LOWER(tc.status) = 'active'
          AND (tc.academic_year_id IS NULL OR tc.academic_year_id = cs.academic_year_id)
          AND (tc.semester_id IS NULL OR tc.semester_id = cs.semester_id)
          AND (tc.section_id IS NULL OR tc.section_id = en.section_id)
      )`;

async function loadExamCourse(conn, examCourseId) {
  const [rows] = await conn.query(
    `SELECT ec.id, ec.examination_id, ec.course_id, c.course_code, e.status AS exam_status, e.semester_id,
            e.academic_year_id, DATE_FORMAT(e.start_date, '%Y-%m-%d') AS start_date,
            DATE_FORMAT(e.end_date, '%Y-%m-%d') AS end_date, COALESCE(p.is_published, 0) AS is_published,
            COALESCE(ra.status, 'Draft') AS result_status
     FROM exam_courses ec
     INNER JOIN examinations e ON e.id = ec.examination_id
     INNER JOIN courses c ON c.id = ec.course_id
     LEFT JOIN exam_result_publications p ON p.examination_id = e.id
     LEFT JOIN exam_result_approvals ra ON ra.exam_course_id = ec.id
     WHERE ec.id = ? LIMIT 1`,
    [examCourseId]
  );
  return rows[0] || null;
}

const SCHEDULE_SELECT = `
  SELECT sch.id, sch.exam_course_id AS examCourseId, sch.section_id AS sectionId, sec.section_code AS sectionCode,
         DATE_FORMAT(sch.exam_date, '%Y-%m-%d') AS examDate,
         TIME_FORMAT(sch.start_time, '%H:%i') AS startTime, TIME_FORMAT(sch.end_time, '%H:%i') AS endTime,
         sch.room_id AS roomId, r.room_code AS roomCode, sch.notes, c.course_code AS courseCode, c.course_name AS courseName
  FROM exam_schedules sch
  INNER JOIN exam_courses ec ON ec.id = sch.exam_course_id
  INNER JOIN courses c ON c.id = ec.course_id
  LEFT JOIN sections sec ON sec.id = sch.section_id
  LEFT JOIN rooms r ON r.id = sch.room_id`;

async function listSchedules(req, res) {
  const examId = Number(req.params.id);
  if (!Number.isInteger(examId) || examId < 1) return res.status(400).json({ error: "Invalid examination" });
  try {
    const [rows] = await db.promise().query(
      `${SCHEDULE_SELECT} WHERE ec.examination_id = ? ORDER BY sch.exam_date, sch.start_time, c.course_code`,
      [examId]
    );
    return res.json(rows);
  } catch (err) {
    console.error("Exam schedule list error:", err);
    return res.status(500).json({ error: "Could not load the examination schedule" });
  }
}

// Validates a schedule and returns the values to store, or { status, error }.
async function validateSchedule(conn, body, scheduleId = null) {
  const examCourseId = Number(body.exam_course_id);
  const sectionId = body.section_id === undefined || body.section_id === null || body.section_id === "" ? null : Number(body.section_id);
  const roomId = body.room_id === undefined || body.room_id === null || body.room_id === "" ? null : Number(body.room_id);
  const examDate = String(body.exam_date || "");
  const start = String(body.start_time || "");
  const end = String(body.end_time || "");
  const notes = String(body.notes || "").trim().slice(0, 255) || null;

  if (!Number.isInteger(examCourseId) || examCourseId < 1 ||
      (sectionId !== null && (!Number.isInteger(sectionId) || sectionId < 1)) ||
      (roomId !== null && (!Number.isInteger(roomId) || roomId < 1))) {
    return { status: 400, error: "Choose the examination course, and a valid section and room." };
  }
  if (!isRealDate(examDate) || !CLOCK.test(start) || !CLOCK.test(end) || toTime(start) >= toTime(end)) {
    return { status: 400, error: "Enter a real date and a start time before the end time." };
  }

  const course = await loadExamCourse(conn, examCourseId);
  if (!course) return { status: 404, error: "Examination course not found." };
  if (["Cancelled", "Completed"].includes(course.exam_status)) {
    return { status: 409, error: `A ${course.exam_status.toLowerCase()} examination cannot be scheduled.` };
  }
  if (examDate < course.start_date || examDate > course.end_date) {
    return { status: 400, error: `The date must fall within the examination period (${course.start_date} to ${course.end_date}).` };
  }
  const holiday = await findHolidayOn(conn, examDate);
  if (holiday) {
    return { status: 400, error: `${examDate} is a holiday (${holiday.title}). Choose another date for this paper.` };
  }

  if (sectionId !== null) {
    const [sections] = await conn.query("SELECT id, status, semester_id FROM sections WHERE id = ? LIMIT 1", [sectionId]);
    if (!sections.length || sections[0].status !== "Active" ||
        (course.semester_id !== null && Number(sections[0].semester_id) !== Number(course.semester_id))) {
      return { status: 400, error: "Choose an active section of the examination's semester." };
    }
  }

  // Either one schedule for the whole course or one per section.
  const [existing] = await conn.query(
    "SELECT id, section_id FROM exam_schedules WHERE exam_course_id = ?" + (scheduleId ? " AND id <> ?" : ""),
    scheduleId ? [examCourseId, scheduleId] : [examCourseId]
  );
  if (existing.some((row) => (row.section_id === null ? null : Number(row.section_id)) === sectionId)) {
    return { status: 409, error: sectionId === null ? "This course is already scheduled for all students." : "This section is already scheduled for this course." };
  }
  if ((sectionId === null && existing.length) || (sectionId !== null && existing.some((row) => row.section_id === null))) {
    return { status: 409, error: "A course is scheduled either for all students or per section, not both." };
  }

  const [eligible] = await conn.query(
    `SELECT COUNT(*) AS n FROM (${eligibleSql(sectionId === null ? "" : " AND en.section_id = ?")}) AS x`,
    sectionId === null ? [examCourseId] : [examCourseId, sectionId]
  );
  const candidates = Number(eligible[0].n || 0);

  let roomCode = null;
  if (roomId !== null) {
    const [rooms] = await conn.query("SELECT id, room_code, capacity, status FROM rooms WHERE id = ? LIMIT 1", [roomId]);
    if (!rooms.length || rooms[0].status !== "Active") return { status: 400, error: "Choose an active room." };
    roomCode = rooms[0].room_code;
    const capacity = rooms[0].capacity == null ? null : Number(rooms[0].capacity);
    if (capacity !== null && capacity > 0 && candidates > capacity) {
      return { status: 400, error: `${roomCode} seats ${capacity}, but ${candidates} students sit this examination.` };
    }
    const [roomClash] = await conn.query(
      `SELECT c.course_code FROM exam_schedules sch
       INNER JOIN exam_courses ec ON ec.id = sch.exam_course_id INNER JOIN courses c ON c.id = ec.course_id
       WHERE sch.room_id = ? AND sch.exam_date = ? AND sch.start_time < ? AND sch.end_time > ?${scheduleId ? " AND sch.id <> ?" : ""}
       LIMIT 1`,
      scheduleId ? [roomId, examDate, toTime(end), toTime(start), scheduleId] : [roomId, examDate, toTime(end), toTime(start)]
    );
    if (roomClash.length) return { status: 409, error: `${roomCode} is already used by the ${roomClash[0].course_code} examination at that time.` };
  }

  if (sectionId !== null) {
    const [sectionClash] = await conn.query(
      `SELECT c.course_code FROM exam_schedules sch
       INNER JOIN exam_courses ec ON ec.id = sch.exam_course_id INNER JOIN courses c ON c.id = ec.course_id
       WHERE sch.section_id = ? AND sch.exam_date = ? AND sch.start_time < ? AND sch.end_time > ?${scheduleId ? " AND sch.id <> ?" : ""}
       LIMIT 1`,
      scheduleId ? [sectionId, examDate, toTime(end), toTime(start), scheduleId] : [sectionId, examDate, toTime(end), toTime(start)]
    );
    if (sectionClash.length) return { status: 409, error: `This section already sits the ${sectionClash[0].course_code} examination at that time.` };
  }

  return { values: { examCourseId, sectionId, roomId, examDate, start: toTime(start), end: toTime(end), notes, examinationId: course.examination_id } };
}

async function createSchedule(req, res) {
  const examId = Number(req.params.id);
  let conn;
  try {
    conn = await db.promise().getConnection();
    await conn.query("SELECT GET_LOCK('gf_exam_schedule', 10)");
    const checked = await validateSchedule(conn, req.body || {});
    if (checked.error) return res.status(checked.status).json({ error: checked.error });
    const v = checked.values;
    if (v.examinationId !== examId) return res.status(400).json({ error: "The course does not belong to this examination." });
    const [result] = await conn.query(
      `INSERT INTO exam_schedules (exam_course_id, section_id, exam_date, start_time, end_time, room_id, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [v.examCourseId, v.sectionId, v.examDate, v.start, v.end, v.roomId, v.notes, req.user.id]
    );
    writeAuditLog(req, { action: "EXAM_SCHEDULE_CREATED", entityType: "exam_schedule", entityId: result.insertId, newValues: v });
    const [rows] = await conn.query(`${SCHEDULE_SELECT} WHERE sch.id = ?`, [result.insertId]);
    return res.status(201).json(rows[0]);
  } catch (err) {
    console.error("Exam schedule create error:", err);
    return res.status(500).json({ error: "Could not save the examination schedule" });
  } finally {
    if (conn) {
      await conn.query("SELECT RELEASE_LOCK('gf_exam_schedule')").catch(() => {});
      conn.release();
    }
  }
}

async function updateSchedule(req, res) {
  const scheduleId = Number(req.params.scheduleId);
  if (!Number.isInteger(scheduleId) || scheduleId < 1) return res.status(400).json({ error: "Invalid schedule" });
  let conn;
  try {
    conn = await db.promise().getConnection();
    await conn.query("SELECT GET_LOCK('gf_exam_schedule', 10)");
    const [current] = await conn.query("SELECT * FROM exam_schedules WHERE id = ? LIMIT 1", [scheduleId]);
    if (!current.length) return res.status(404).json({ error: "Schedule not found" });
    const checked = await validateSchedule(conn, { ...req.body, exam_course_id: current[0].exam_course_id }, scheduleId);
    if (checked.error) return res.status(checked.status).json({ error: checked.error });
    const v = checked.values;
    await conn.query(
      `UPDATE exam_schedules SET section_id = ?, exam_date = ?, start_time = ?, end_time = ?, room_id = ?, notes = ? WHERE id = ?`,
      [v.sectionId, v.examDate, v.start, v.end, v.roomId, v.notes, scheduleId]
    );
    writeAuditLog(req, { action: "EXAM_SCHEDULE_UPDATED", entityType: "exam_schedule", entityId: scheduleId, oldValues: current[0], newValues: v });
    const [rows] = await conn.query(`${SCHEDULE_SELECT} WHERE sch.id = ?`, [scheduleId]);
    return res.json(rows[0]);
  } catch (err) {
    console.error("Exam schedule update error:", err);
    return res.status(500).json({ error: "Could not save the examination schedule" });
  } finally {
    if (conn) {
      await conn.query("SELECT RELEASE_LOCK('gf_exam_schedule')").catch(() => {});
      conn.release();
    }
  }
}

async function deleteSchedule(req, res) {
  const scheduleId = Number(req.params.scheduleId);
  if (!Number.isInteger(scheduleId) || scheduleId < 1) return res.status(400).json({ error: "Invalid schedule" });
  try {
    const [current] = await db.promise().query("SELECT * FROM exam_schedules WHERE id = ? LIMIT 1", [scheduleId]);
    if (!current.length) return res.status(404).json({ error: "Schedule not found" });
    await db.promise().query("DELETE FROM exam_schedules WHERE id = ?", [scheduleId]);
    writeAuditLog(req, { action: "EXAM_SCHEDULE_DELETED", entityType: "exam_schedule", entityId: scheduleId, oldValues: current[0] });
    return res.json({ success: true });
  } catch (err) {
    console.error("Exam schedule delete error:", err);
    return res.status(500).json({ error: "Could not remove the examination schedule" });
  }
}

async function getEligibleStudents(req, res) {
  const examCourseId = Number(req.params.examCourseId);
  if (!Number.isInteger(examCourseId) || examCourseId < 1) return res.status(400).json({ error: "Invalid examination course" });
  try {
    const course = await loadExamCourse(db.promise(), examCourseId);
    if (!course || course.examination_id !== Number(req.params.id)) return res.status(404).json({ error: "Examination course not found" });
    const [students] = await db.promise().query(eligibleSql(), [examCourseId]);
    return res.json({ courseCode: course.course_code, published: Boolean(Number(course.is_published)), students });
  } catch (err) {
    console.error("Exam eligibility error:", err);
    return res.status(500).json({ error: "Could not load eligible students" });
  }
}

// Shared by the administrator and the teacher routes. Participation is recorded from the
// first day of the examination and is locked once results are published.
async function saveParticipation(req, res, { examCourseId, teacherId }) {
  const records = req.body?.records;
  if (!Array.isArray(records) || records.length === 0) return res.status(400).json({ error: "Participation records are required" });
  const seen = new Set();
  for (const record of records) {
    const remarks = record && record.remarks != null ? String(record.remarks) : "";
    if (!record || typeof record.studentId !== "string" || !record.studentId.trim() || !PARTICIPATION.includes(record.status) ||
        seen.has(record.studentId) || remarks.length > 255) {
      return res.status(400).json({ error: "Each student needs one status: Present, Absent or Exempted (remarks up to 255 characters)" });
    }
    seen.add(record.studentId);
  }
  let conn;
  let inTransaction = false;
  try {
    conn = await db.promise().getConnection();
    const course = await loadExamCourse(conn, examCourseId);
    if (!course) return res.status(404).json({ error: "Examination course not found" });
    if (course.exam_status === "Cancelled") return res.status(409).json({ error: "This examination is cancelled" });
    if (Number(course.is_published) === 1) return res.status(409).json({ error: "Results are published; participation can no longer change" });
    if (["Submitted", "Approved"].includes(course.result_status)) {
      return res.status(409).json({ error: `These results are ${course.result_status.toLowerCase()}; participation can change after they are returned` });
    }
    if (localToday() < course.start_date) return res.status(409).json({ error: `Participation is recorded from the first examination day (${course.start_date}).` });

    const [eligible] = await conn.query(
      eligibleSql(teacherId ? TEACHER_SECTIONS : ""),
      teacherId ? [examCourseId, teacherId] : [examCourseId]
    );
    const allowed = new Map(eligible.map((row) => [row.studentId, row]));
    if (records.some((record) => !allowed.has(record.studentId))) {
      return res.status(teacherId ? 403 : 400).json({ error: "Only eligible students of this examination course can be recorded" });
    }

    await conn.beginTransaction();
    inTransaction = true;
    const changes = [];
    for (const record of records) {
      const previous = allowed.get(record.studentId).participation || null;
      const remarks = record.remarks ? String(record.remarks).trim() || null : null;
      await conn.query(
        `INSERT INTO exam_participations (exam_course_id, student_id, status, remarks, recorded_by)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status), remarks = VALUES(remarks), recorded_by = VALUES(recorded_by)`,
        [examCourseId, record.studentId, record.status, remarks, req.user.id]
      );
      if (previous !== record.status) changes.push({ studentId: record.studentId, from: previous, to: record.status });
    }
    await conn.commit();
    inTransaction = false;
    writeAuditLog(req, {
      action: "EXAM_PARTICIPATION_SAVED",
      entityType: "exam_course",
      entityId: examCourseId,
      newValues: { recordedBy: teacherId ? "teacher" : "administrator", count: records.length, changes },
    });
    return res.json({ success: true, saved: records.length, changed: changes.length });
  } catch (err) {
    if (inTransaction) await conn.rollback().catch(() => {});
    console.error("Exam participation save error:", err);
    return res.status(500).json({ error: "Could not save participation" });
  } finally {
    if (conn) conn.release();
  }
}

async function saveParticipationAsAdmin(req, res) {
  const examCourseId = Number(req.params.examCourseId);
  if (!Number.isInteger(examCourseId) || examCourseId < 1) return res.status(400).json({ error: "Invalid examination course" });
  const course = await loadExamCourse(db.promise(), examCourseId).catch(() => null);
  if (!course || course.examination_id !== Number(req.params.id)) return res.status(404).json({ error: "Examination course not found" });
  return saveParticipation(req, res, { examCourseId, teacherId: null });
}

async function saveParticipationAsTeacher(req, res) {
  const examCourseId = Number(req.params.examCourseId);
  if (!Number.isInteger(examCourseId) || examCourseId < 1) return res.status(400).json({ error: "Invalid examination course" });
  return saveParticipation(req, res, { examCourseId, teacherId: req.teacher.id });
}

module.exports = {
  eligibleSql,
  listSchedules,
  createSchedule,
  updateSchedule,
  deleteSchedule,
  getEligibleStudents,
  saveParticipationAsAdmin,
  saveParticipationAsTeacher,
};
