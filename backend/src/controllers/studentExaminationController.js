const db = require("../config/db");

// Student: examinations for the student's own selected courses in an active enrollment.
function getMyExaminations(req, res) {
  const studentId = req.user && req.user.studentId;

  if (!studentId) {
    return res.status(403).json({ error: "Student account required." });
  }

  res.set("Cache-Control", "private, no-store");

  const sql = `
    SELECT e.id AS examination_id, e.name AS exam_name, e.exam_type, e.status,
           DATE_FORMAT(e.start_date, '%Y-%m-%d') AS start_date,
           DATE_FORMAT(e.end_date, '%Y-%m-%d') AS end_date,
           c.course_code, c.course_name
    FROM exam_courses ec
    INNER JOIN examinations e ON e.id = ec.examination_id
    INNER JOIN courses c ON c.id = ec.course_id
    INNER JOIN course_selections cs
      ON cs.course_id = ec.course_id
     AND cs.student_id = ?
     AND LOWER(cs.selection_status) = 'selected'
    INNER JOIN student_enrollments en
      ON en.student_id = cs.student_id
     AND en.academic_year_id = cs.academic_year_id
     AND en.semester_id = cs.semester_id
     AND LOWER(en.status) = 'active'
    WHERE e.status <> 'Cancelled'
      AND (e.semester_id IS NULL OR e.semester_id = cs.semester_id)
      AND (e.academic_year_id IS NULL OR e.academic_year_id = cs.academic_year_id)
    ORDER BY e.start_date ASC, c.course_code ASC
  `;

  db.query(sql, [studentId], (err, rows) => {
    if (err) {
      console.error("Student examinations error:", err);
      return res.status(500).json({ error: "Could not load examinations" });
    }

    return res.json(
      rows.map((row) => ({
        examId: row.examination_id,
        examName: row.exam_name,
        examType: row.exam_type,
        status: row.status,
        date: row.start_date,
        endDate: row.end_date,
        code: row.course_code,
        courseName: row.course_name,
      }))
    );
  });
}

module.exports = { getMyExaminations };