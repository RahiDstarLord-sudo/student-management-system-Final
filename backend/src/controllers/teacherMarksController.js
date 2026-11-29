const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");

// An exam course is owned by a teacher when the teacher has an active
// assignment for that course.
const OWNED_EXAM_COURSE_SQL = `
  SELECT ec.id AS exam_course_id, ec.course_id, ec.max_marks, ec.examination_id,
         e.academic_year_id, e.semester_id,
         e.status AS exam_status, COALESCE(p.is_published, 0) AS is_published,
         COALESCE(ra.status, 'Draft') AS result_status, ra.review_note
  FROM exam_courses ec
  INNER JOIN examinations e ON e.id = ec.examination_id
  LEFT JOIN exam_result_publications p ON p.examination_id = e.id
  LEFT JOIN exam_result_approvals ra ON ra.exam_course_id = ec.id
  WHERE ec.id = ?
    AND EXISTS (
      SELECT 1 FROM teacher_courses tc
      WHERE tc.teacher_id = ?
        AND tc.course_id = ec.course_id
        AND LOWER(tc.status) = 'active'
        AND (tc.academic_year_id IS NULL OR e.academic_year_id IS NULL OR tc.academic_year_id = e.academic_year_id)
        AND (tc.semester_id IS NULL OR e.semester_id IS NULL OR tc.semester_id = e.semester_id)
    )
  LIMIT 1
`;

function parseExamCourseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function getMyExamCourses(req, res) {
  db.query(
    `SELECT ec.id AS exam_course_id, e.id AS examination_id, e.name AS exam_name,
            e.exam_type, e.status AS exam_status,
            DATE_FORMAT(e.start_date, '%Y-%m-%d') AS start_date,
            DATE_FORMAT(e.end_date, '%Y-%m-%d') AS end_date,
            c.course_code, c.course_name, ec.max_marks, ec.pass_marks,
            COALESCE(p.is_published, 0) AS is_published,
            COALESCE(ra.status, 'Draft') AS result_status, ra.review_note
     FROM exam_courses ec
     INNER JOIN examinations e ON e.id = ec.examination_id
     INNER JOIN courses c ON c.id = ec.course_id
     LEFT JOIN exam_result_publications p ON p.examination_id = e.id
     LEFT JOIN exam_result_approvals ra ON ra.exam_course_id = ec.id
     WHERE e.status <> 'Cancelled'
       AND EXISTS (
         SELECT 1 FROM teacher_courses tc
         WHERE tc.teacher_id = ?
           AND tc.course_id = ec.course_id
           AND LOWER(tc.status) = 'active'
           AND (tc.academic_year_id IS NULL OR e.academic_year_id IS NULL OR tc.academic_year_id = e.academic_year_id)
           AND (tc.semester_id IS NULL OR e.semester_id IS NULL OR tc.semester_id = e.semester_id)
       )
     ORDER BY e.start_date DESC, c.course_code ASC`,
    [req.teacher.id],
    (err, rows) => {
      if (err) {
        console.error("Teacher exam courses error:", err);
        return res.status(500).json({ error: "Could not load examination courses" });
      }

      return res.json(
        rows.map((row) => ({
          examCourseId: row.exam_course_id,
          examinationId: row.examination_id,
          examName: row.exam_name,
          examType: row.exam_type,
          examStatus: row.exam_status,
          startDate: row.start_date,
          endDate: row.end_date,
          courseCode: row.course_code,
          courseName: row.course_name,
          maxMarks: Number(row.max_marks),
          passMarks: Number(row.pass_marks),
          published: Boolean(Number(row.is_published)),
          resultStatus: row.result_status || "Draft",
          resultNote: row.review_note || null,
        }))
      );
    }
  );
}

function getMyExamCourseStudents(req, res) {
  const examCourseId = parseExamCourseId(req.params.examCourseId);

  if (!examCourseId) {
    return res.status(400).json({ error: "A valid examination course is required" });
  }

  db.query(OWNED_EXAM_COURSE_SQL, [examCourseId, req.teacher.id], (ownErr, owned) => {
    if (ownErr) {
      console.error("Teacher exam course ownership error:", ownErr);
      return res.status(500).json({ error: "Could not verify examination course" });
    }

    if (!owned.length) {
      return res.status(404).json({ error: "Examination course not found for your assignments" });
    }

    db.query(
      `SELECT DISTINCT s.student_id, s.name, er.marks, ep.status AS participation
       FROM course_selections cs
       INNER JOIN student_enrollments en
         ON en.student_id = cs.student_id
        AND en.academic_year_id = cs.academic_year_id
        AND en.semester_id = cs.semester_id
        AND LOWER(en.status) = 'active'
       INNER JOIN students s ON s.student_id = cs.student_id
       LEFT JOIN exam_results er
         ON er.exam_course_id = ? AND er.student_id = s.student_id
       LEFT JOIN exam_participations ep
         ON ep.exam_course_id = ? AND ep.student_id = s.student_id
       WHERE cs.course_id = ?
         AND LOWER(cs.selection_status) = 'selected'
       AND (? IS NULL OR cs.academic_year_id = ?)
       AND (? IS NULL OR cs.semester_id = ?)
       AND EXISTS (
         SELECT 1 FROM teacher_courses tc2
         WHERE tc2.teacher_id = ? AND tc2.course_id = cs.course_id AND LOWER(tc2.status) = 'active'
           AND (tc2.academic_year_id IS NULL OR tc2.academic_year_id = cs.academic_year_id)
           AND (tc2.semester_id IS NULL OR tc2.semester_id = cs.semester_id)
           AND (tc2.section_id IS NULL OR tc2.section_id = en.section_id)
       )
       ORDER BY s.name ASC`,
      [examCourseId, examCourseId, owned[0].course_id, owned[0].academic_year_id ?? null, owned[0].academic_year_id ?? null,
        owned[0].semester_id ?? null, owned[0].semester_id ?? null, req.teacher.id],
      (err, rows) => {
        if (err) {
          console.error("Teacher exam students error:", err);
          return res.status(500).json({ error: "Could not load eligible students" });
        }

        return res.json({
          maxMarks: Number(owned[0].max_marks),
          published: Boolean(Number(owned[0].is_published)),
          resultStatus: owned[0].result_status || "Draft",
          resultNote: owned[0].review_note || null,
          students: rows.map((row) => ({
            studentId: row.student_id,
            name: row.name,
            marks: row.marks === null ? null : Number(row.marks),
            participation: row.participation || null,
          })),
        });
      }
    );
  });
}

function saveMyExamMark(req, res) {
  const examCourseId = parseExamCourseId(req.params.examCourseId);
  const studentId = String((req.body && req.body.studentId) || "").trim();
  const marks = Number(req.body && req.body.marks);

  if (!examCourseId || !studentId || !Number.isFinite(marks) || marks < 0) {
    return res.status(400).json({ error: "Please provide a valid student and marks value" });
  }

  db.query(OWNED_EXAM_COURSE_SQL, [examCourseId, req.teacher.id], (ownErr, owned) => {
    if (ownErr) {
      console.error("Teacher mark ownership error:", ownErr);
      return res.status(500).json({ error: "Could not verify examination course" });
    }

    if (!owned.length) {
      return res.status(404).json({ error: "Examination course not found for your assignments" });
    }

    const examCourse = owned[0];

    if (examCourse.exam_status === "Cancelled") {
      return res.status(409).json({ error: "This examination is cancelled" });
    }

    if (Number(examCourse.is_published) === 1) {
      return res.status(409).json({ error: "Results are published; marks can no longer be changed" });
    }

    if (["Submitted", "Approved"].includes(examCourse.result_status)) {
      return res.status(409).json({ error: examCourse.result_status === "Approved"
        ? "These results are approved; an administrator must return them before marks change."
        : "These results are submitted for approval; they can change after an administrator returns them." });
    }

    if (marks > Number(examCourse.max_marks)) {
      return res.status(400).json({ error: `Marks cannot exceed ${Number(examCourse.max_marks)}` });
    }

    db.query(
      `SELECT 1
       FROM course_selections cs
       INNER JOIN student_enrollments en
         ON en.student_id = cs.student_id
        AND en.academic_year_id = cs.academic_year_id
        AND en.semester_id = cs.semester_id
        AND LOWER(en.status) = 'active'
       WHERE cs.student_id = ?
         AND cs.course_id = ?
         AND LOWER(cs.selection_status) = 'selected'
       AND (? IS NULL OR cs.academic_year_id = ?)
       AND (? IS NULL OR cs.semester_id = ?)
       AND EXISTS (
         SELECT 1 FROM teacher_courses tc2
         WHERE tc2.teacher_id = ? AND tc2.course_id = cs.course_id AND LOWER(tc2.status) = 'active'
           AND (tc2.academic_year_id IS NULL OR tc2.academic_year_id = cs.academic_year_id)
           AND (tc2.semester_id IS NULL OR tc2.semester_id = cs.semester_id)
           AND (tc2.section_id IS NULL OR tc2.section_id = en.section_id)
       )
       LIMIT 1`,
      [studentId, examCourse.course_id, examCourse.academic_year_id ?? null, examCourse.academic_year_id ?? null,
        examCourse.semester_id ?? null, examCourse.semester_id ?? null, req.teacher.id],
      (eligErr, eligible) => {
        if (eligErr) {
          console.error("Teacher mark eligibility error:", eligErr);
          return res.status(500).json({ error: "Could not verify student eligibility" });
        }

        if (!eligible.length) {
          return res.status(409).json({ error: "Student is not enrolled in this course" });
        }

        db.query(
          `SELECT er.id, er.marks, ep.status AS participation
           FROM (SELECT ? AS exam_course_id, ? AS student_id) k
           LEFT JOIN exam_results er ON er.exam_course_id = k.exam_course_id AND er.student_id = k.student_id
           LEFT JOIN exam_participations ep ON ep.exam_course_id = k.exam_course_id AND ep.student_id = k.student_id`,
          [examCourseId, studentId],
          (oldErr, lookupRows) => {
            if (oldErr) {
              console.error("Teacher mark lookup error:", oldErr);
              return res.status(500).json({ error: "Could not check existing marks" });
            }
            const lookup = Array.isArray(lookupRows) && lookupRows.length ? lookupRows[0] : {};
            if (lookup.participation === "Absent" || lookup.participation === "Exempted") {
              return res.status(409).json({ error: `This student is recorded as ${lookup.participation} for this examination; marks cannot be entered.` });
            }
            const oldRows = lookup.id ? [{ id: lookup.id, marks: lookup.marks }] : [];

            const oldMark = oldRows.length ? oldRows[0] : null;

            db.query(
              `INSERT INTO exam_results (exam_course_id, student_id, marks, entered_by)
               VALUES (?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE marks = VALUES(marks),
                 entered_by = VALUES(entered_by), updated_at = CURRENT_TIMESTAMP`,
              [examCourseId, studentId, marks, req.user.id],
              (saveErr) => {
                if (saveErr) {
                  console.error("Teacher mark save error:", saveErr);
                  return res.status(500).json({ error: "Could not save marks" });
                }

                writeAuditLog(req, {
                  action: oldMark ? "EXAM_MARK_UPDATED" : "EXAM_MARK_CREATED",
                  entityType: "exam_result",
                  entityId: oldMark ? oldMark.id : `${examCourseId}:${studentId}`,
                  oldValues: oldMark ? { examCourseId, studentId, marks: oldMark.marks } : null,
                  newValues: { examCourseId, studentId, marks, enteredBy: "teacher" },
                });

                return res.json({ success: true, message: "Marks saved successfully" });
              }
            );
          }
        );
      }
    );
  });
}

module.exports = { getMyExamCourses, getMyExamCourseStudents, saveMyExamMark };