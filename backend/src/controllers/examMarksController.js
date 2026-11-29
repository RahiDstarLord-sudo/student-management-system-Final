
const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { eligibleSql } = require("./examScheduleController");

function getMarksSetup(req, res) {
  db.query(
    `SELECT id, name, academic_year, status FROM examinations ORDER BY start_date DESC, id DESC`,
    (examErr, examinations) => {
      if (examErr) return res.status(500).json({ error: "Could not load examinations" });
      db.query(
        `SELECT ec.id AS exam_course_id, ec.examination_id, ec.max_marks, ec.pass_marks,
                c.id AS course_id, c.course_code, c.course_name
         FROM exam_courses ec
         INNER JOIN courses c ON c.id = ec.course_id
         ORDER BY c.course_code ASC`,
        (courseErr, examCourses) => {
          if (courseErr) return res.status(500).json({ error: "Could not load examination courses" });
          res.json({ examinations, examCourses });
        }
      );
    }
  );
}

function getExamCourseMarks(req, res) {
  const examCourseId = Number(req.query.examCourseId);
  if (!Number.isInteger(examCourseId) || examCourseId < 1) {
    return res.status(400).json({ error: "A valid examination course is required" });
  }
  db.query(
    `SELECT er.id, er.student_id, s.name AS student_name, er.marks
     FROM exam_results er
     INNER JOIN students s ON s.student_id = er.student_id
     WHERE er.exam_course_id = ?
     ORDER BY s.name ASC`,
    [examCourseId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: "Could not load saved examination marks" });
      res.json(rows);
    }
  );
}

function saveExamCourseMark(req, res) {
  const examCourseId = Number(req.body?.examCourseId);
  const studentId = String(req.body?.studentId || "").trim();
  const marks = Number(req.body?.marks);

  if (!Number.isInteger(examCourseId) || examCourseId < 1 || !studentId || !Number.isFinite(marks) || marks < 0) {
    return res.status(400).json({ error: "Please provide a valid course, student and marks value" });
  }

  db.query(
    `SELECT ec.id, ec.max_marks, e.status AS exam_status, COALESCE(p.is_published, 0) AS is_published,
            COALESCE(ra.status, 'Draft') AS result_status
     FROM exam_courses ec
     INNER JOIN examinations e ON e.id = ec.examination_id
     LEFT JOIN exam_result_publications p ON p.examination_id = e.id
     LEFT JOIN exam_result_approvals ra ON ra.exam_course_id = ec.id
     WHERE ec.id = ?`,
    [examCourseId],
    (courseErr, courses) => {
      if (courseErr) return res.status(500).json({ error: "Could not validate examination course" });
      if (!courses.length) return res.status(404).json({ error: "Examination course not found" });
      if (courses[0].exam_status === "Cancelled") return res.status(409).json({ error: "This examination is cancelled" });
      if (Number(courses[0].is_published) === 1) return res.status(409).json({ error: "Results are published; unpublish them before changing marks" });
      if (["Submitted", "Approved"].includes(courses[0].result_status)) {
        return res.status(409).json({ error: `These results are ${courses[0].result_status.toLowerCase()}; return them before changing marks` });
      }
      if (marks > Number(courses[0].max_marks)) return res.status(400).json({ error: `Marks cannot exceed ${courses[0].max_marks}` });

      db.query(
        `SELECT * FROM (${eligibleSql()}) AS eligible WHERE eligible.studentId = ?`,
        [examCourseId, studentId],
        (studentErr, students) => {
          if (studentErr) return res.status(500).json({ error: "Could not validate student" });
          if (!students.length) return res.status(409).json({ error: "This student is not eligible for this examination course" });
          if (["Absent", "Exempted"].includes(students[0].participation)) {
            return res.status(409).json({ error: `This student is recorded as ${students[0].participation} for this examination; marks cannot be entered.` });
          }

          db.query(
            `SELECT id, marks FROM exam_results
             WHERE exam_course_id = ? AND student_id = ?`,
            [examCourseId, studentId],
            (oldErr, oldRows) => {
              if (oldErr) {
                return res.status(500).json({
                  error: "Could not check existing examination marks",
                });
              }

              const oldMark = oldRows.length ? oldRows[0] : null;

              db.query(
                `INSERT INTO exam_results (exam_course_id, student_id, marks, entered_by)
                 VALUES (?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE marks = VALUES(marks), entered_by = VALUES(entered_by), updated_at = CURRENT_TIMESTAMP`,
                [examCourseId, studentId, marks, req.user?.id || null],
                (saveErr) => {
                  if (saveErr) {
                    return res.status(500).json({
                      error: "Could not save examination marks",
                    });
                  }

                  writeAuditLog(req, {
                    action: oldMark ? "EXAM_MARK_UPDATED" : "EXAM_MARK_CREATED",
                    entityType: "exam_result",
                    entityId: oldMark
                      ? oldMark.id
                      : `${examCourseId}:${studentId}`,
                    oldValues: oldMark
                      ? {
                          examCourseId,
                          studentId,
                          marks: oldMark.marks,
                        }
                      : null,
                    newValues: {
                      examCourseId,
                      studentId,
                      marks,
                    },
                  });

                  res.json({
                    success: true,
                    message: "Examination marks saved successfully",
                  });
                }
              );
            }
          );
        }
      );
    }
  );
}

module.exports = { getMarksSetup, getExamCourseMarks, saveExamCourseMark };
