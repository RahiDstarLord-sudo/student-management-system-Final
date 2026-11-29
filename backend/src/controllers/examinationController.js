
const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { isRealDate } = require("../utils/dateUtils");

const VALID_EXAM_TYPES = [
  "Midterm",
  "Final",
  "Quiz",
  "Practical",
  "Supplementary",
];

const VALID_EXAM_STATUSES = [
  "Upcoming",
  "Ongoing",
  "Completed",
  "Cancelled",
];

const EXAM_SELECT = `
  SELECT e.id, e.name, e.exam_type, e.academic_year, e.academic_year_id, e.semester_id,
         DATE_FORMAT(e.start_date, '%Y-%m-%d') AS start_date,
         DATE_FORMAT(e.end_date, '%Y-%m-%d') AS end_date,
         e.status, e.created_by, e.created_at, e.updated_at,
         s.semester_name, s.department_id, d.department_code,
         (SELECT COUNT(*) FROM exam_courses x WHERE x.examination_id = e.id) AS course_count
  FROM examinations e
  LEFT JOIN semesters s ON s.id = e.semester_id
  LEFT JOIN departments d ON d.id = s.department_id`;

// An examination belongs to an academic year and a semester (and through the semester, a
// department). Its dates must be real and inside the academic year.
async function resolveExamScope(body, current = null) {
  const name = String(body.name || "").trim();
  const examType = body.exam_type;
  const status = body.status;
  const startDate = String(body.start_date || "");
  const endDate = String(body.end_date || "");
  const yearId = Number(body.academic_year_id);
  const semesterId = Number(body.semester_id);

  if (!name || name.length > 150 || !VALID_EXAM_TYPES.includes(examType) || !VALID_EXAM_STATUSES.includes(status) ||
      !isRealDate(startDate) || !isRealDate(endDate) || startDate > endDate) {
    return { error: "Please provide valid examination details and dates." };
  }
  if (!Number.isInteger(yearId) || yearId < 1 || !Number.isInteger(semesterId) || semesterId < 1) {
    return { error: "Select the academic year and semester of the examination." };
  }
  const [years] = await db.promise().query(
    "SELECT id, year_name, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date FROM academic_years WHERE id = ? LIMIT 1",
    [yearId]
  );
  if (!years.length) return { error: "Select an existing academic year." };
  const [semesters] = await db.promise().query("SELECT id, status FROM semesters WHERE id = ? LIMIT 1", [semesterId]);
  const keepsSemester = current && Number(current.semester_id) === semesterId;
  if (!semesters.length || (semesters[0].status !== "Active" && !keepsSemester)) {
    return { error: "Select an active semester." };
  }
  const year = years[0];
  if ((year.start_date && startDate < year.start_date) || (year.end_date && endDate > year.end_date)) {
    return { error: `Examination dates must fall within the academic year (${year.start_date} to ${year.end_date}).` };
  }
  return { values: { name, examType, status, startDate, endDate, yearId, semesterId, yearName: year.year_name } };
}

async function getExaminations(req, res) {
  try {
    const [rows] = await db.promise().query(`${EXAM_SELECT} ORDER BY e.start_date DESC, e.id DESC`);
    return res.json(rows.map((row) => ({ ...row, course_count: Number(row.course_count || 0) })));
  } catch (err) {
    console.error("Examinations load error:", err);
    return res.status(500).json({ error: "Could not load examinations" });
  }
}

async function createExamination(req, res) {
  try {
    const scope = await resolveExamScope(req.body || {});
    if (scope.error) return res.status(400).json({ error: scope.error });
    const v = scope.values;
    const [result] = await db.promise().query(
      `INSERT INTO examinations
        (name, exam_type, academic_year, academic_year_id, semester_id, start_date, end_date, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [v.name, v.examType, v.yearName, v.yearId, v.semesterId, v.startDate, v.endDate, v.status, req.user.id]
    );
    writeAuditLog(req, {
      action: "EXAMINATION_CREATED",
      entityType: "examination",
      entityId: result.insertId,
      newValues: { name: v.name, exam_type: v.examType, academic_year_id: v.yearId, semester_id: v.semesterId, start_date: v.startDate, end_date: v.endDate, status: v.status },
    });
    const [rows] = await db.promise().query(`${EXAM_SELECT} WHERE e.id = ?`, [result.insertId]);
    return res.status(201).json(rows[0]);
  } catch (err) {
    console.error("Examination create error:", err);
    return res.status(500).json({ error: "Could not create examination" });
  }
}

async function updateExamination(req, res) {
  const examId = Number(req.params.id);
  if (!Number.isInteger(examId) || examId < 1) return res.status(400).json({ error: "Invalid examination" });
  try {
    const [currentRows] = await db.promise().query("SELECT * FROM examinations WHERE id = ? LIMIT 1", [examId]);
    if (!currentRows.length) return res.status(404).json({ error: "Examination not found" });
    const current = currentRows[0];
    const scope = await resolveExamScope(req.body || {}, current);
    if (scope.error) return res.status(400).json({ error: scope.error });
    const v = scope.values;
    if (Number(current.semester_id) !== v.semesterId) {
      const [mismatch] = await db.promise().query(
        `SELECT c.course_code FROM exam_courses x INNER JOIN courses c ON c.id = x.course_id
         WHERE x.examination_id = ? AND (c.semester_id IS NULL OR c.semester_id <> ?) LIMIT 1`,
        [examId, v.semesterId]
      );
      if (mismatch.length) {
        return res.status(409).json({ error: `${mismatch[0].course_code} is not a course of the new semester; remove it from the examination first.` });
      }
    }
    await db.promise().query(
      `UPDATE examinations
       SET name = ?, exam_type = ?, academic_year = ?, academic_year_id = ?, semester_id = ?, start_date = ?, end_date = ?, status = ?
       WHERE id = ?`,
      [v.name, v.examType, v.yearName, v.yearId, v.semesterId, v.startDate, v.endDate, v.status, examId]
    );
    const [rows] = await db.promise().query(`${EXAM_SELECT} WHERE e.id = ?`, [examId]);
    writeAuditLog(req, {
      action: "EXAMINATION_UPDATED",
      entityType: "examination",
      entityId: examId,
      oldValues: current,
      newValues: rows[0],
    });
    return res.json(rows[0]);
  } catch (err) {
    console.error("Examination update error:", err);
    return res.status(500).json({ error: "Could not update examination" });
  }
}

// An examination with courses (and so possibly marks) is kept; it can be set Cancelled instead.
async function deleteExamination(req, res) {
  const examId = Number(req.params.id);
  if (!Number.isInteger(examId) || examId < 1) return res.status(400).json({ error: "Invalid examination" });
  try {
    const [courses] = await db.promise().query("SELECT COUNT(*) AS n FROM exam_courses WHERE examination_id = ?", [examId]);
    if (Number(courses[0].n) > 0) {
      return res.status(409).json({ error: "This examination has courses. Remove them first, or set the examination to Cancelled." });
    }
    const [result] = await db.promise().query("DELETE FROM examinations WHERE id = ?", [examId]);
    if (!result.affectedRows) return res.status(404).json({ error: "Examination not found" });
    writeAuditLog(req, { action: "EXAMINATION_DELETED", entityType: "examination", entityId: examId });
    return res.json({ success: true });
  } catch (err) {
    console.error("Examination delete error:", err);
    return res.status(500).json({ error: "Could not delete examination" });
  }
}

function getExaminationCourses(req, res) {
  db.query(
    `SELECT ec.id, ec.id AS exam_course_id, ec.examination_id, ec.course_id,
            ec.max_marks, ec.pass_marks, c.course_code, c.course_name, c.credits
     FROM exam_courses ec
     JOIN courses c ON c.id = ec.course_id
     WHERE ec.examination_id = ?
     ORDER BY c.course_code`,
    [req.params.id],
    (err, rows) => {
      if (err) {
        console.error("Examination courses error:", err);
        return res.status(500).json({ error: "Could not load examination courses" });
      }
      res.json(rows);
    }
  );
}

// A course joins an examination of its own semester; a cancelled or completed examination
// takes no new courses.
async function assignCourseToExamination(req, res) {
  const examinationId = Number(req.params.id);
  const courseId = Number(req.body?.course_id);
  const maxMarks = Number(req.body?.max_marks);
  const passMarks = Number(req.body?.pass_marks);
  if (!Number.isInteger(examinationId) || examinationId < 1 || !Number.isInteger(courseId) || courseId < 1 ||
      !Number.isFinite(maxMarks) || maxMarks <= 0 || !Number.isFinite(passMarks) || passMarks < 0 || passMarks > maxMarks) {
    return res.status(400).json({ error: "Enter a valid course, maximum marks and pass marks." });
  }
  try {
    const [exams] = await db.promise().query("SELECT id, status, semester_id FROM examinations WHERE id = ? LIMIT 1", [examinationId]);
    if (!exams.length) return res.status(404).json({ error: "Examination or course not found." });
    if (["Cancelled", "Completed"].includes(exams[0].status)) {
      return res.status(409).json({ error: `A ${exams[0].status.toLowerCase()} examination takes no new courses.` });
    }
    const [courses] = await db.promise().query("SELECT id, course_code, course_name, semester_id FROM courses WHERE id = ? LIMIT 1", [courseId]);
    if (!courses.length) return res.status(404).json({ error: "Examination or course not found." });
    if (exams[0].semester_id !== null && Number(courses[0].semester_id) !== Number(exams[0].semester_id)) {
      return res.status(400).json({ error: "This course is not offered in the examination's semester." });
    }
    const [result] = await db.promise().query(
      "INSERT INTO exam_courses (examination_id, course_id, max_marks, pass_marks) VALUES (?, ?, ?, ?)",
      [examinationId, courseId, maxMarks, passMarks]
    );
    writeAuditLog(req, {
      action: "EXAMINATION_COURSE_ASSIGNED",
      entityType: "exam_course",
      entityId: result.insertId,
      newValues: { examinationId, courseId, maxMarks, passMarks },
    });
    return res.status(201).json({
      success: true, id: result.insertId, exam_course_id: result.insertId, examination_id: examinationId,
      course_id: courseId, course_code: courses[0].course_code, course_name: courses[0].course_name,
      max_marks: maxMarks, pass_marks: passMarks,
    });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "This course is already assigned to the examination." });
    console.error("Examination course assign error:", err);
    return res.status(500).json({ error: "Could not assign course to examination." });
  }
}

function removeCourseFromExamination(req, res) {
  db.query(
    "DELETE FROM exam_courses WHERE examination_id = ? AND course_id = ?",
    [req.params.id, req.params.courseId],
    (err, result) => {
      if (err) {
        if (err.code === "ER_ROW_IS_REFERENCED_2") return res.status(409).json({ error: "Marks or components already exist for this course; it cannot be removed." });
        console.error(err);
        return res.status(500).json({ error: "Could not remove assigned course." });
      }
      if (!result.affectedRows) return res.status(404).json({ error: "Assigned course not found." });
      
      writeAuditLog(req, {
        action: "EXAMINATION_COURSE_REMOVED",
        entityType: "exam_course",
        entityId: `${req.params.id}:${req.params.courseId}`,
        oldValues: {
          examinationId: req.params.id,
          courseId: req.params.courseId,
        },
      });
      res.json({ success: true });
    }
  );
}

module.exports = {
  getExaminations,
  createExamination,
  updateExamination,
  deleteExamination,
  getExaminationCourses,
  assignCourseToExamination,
  removeCourseFromExamination,
};
