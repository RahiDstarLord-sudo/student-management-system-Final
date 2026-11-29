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
           c.course_code, c.course_name,
           DATE_FORMAT(sch.exam_date, '%Y-%m-%d') AS exam_date,
           TIME_FORMAT(sch.start_time, '%H:%i') AS start_time, TIME_FORMAT(sch.end_time, '%H:%i') AS end_time,
           r.room_code, ep.status AS participation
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
    LEFT JOIN exam_schedules sch
      ON sch.exam_course_id = ec.id
     AND (sch.section_id IS NULL OR sch.section_id = en.section_id)
    LEFT JOIN rooms r ON r.id = sch.room_id
    LEFT JOIN exam_participations ep ON ep.exam_course_id = ec.id AND ep.student_id = cs.student_id
    WHERE e.status <> 'Cancelled'
      AND (e.semester_id IS NULL OR e.semester_id = cs.semester_id)
      AND (e.academic_year_id IS NULL OR e.academic_year_id = cs.academic_year_id)
    ORDER BY COALESCE(sch.exam_date, e.start_date) ASC, sch.start_time ASC, c.course_code ASC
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
        date: row.exam_date || row.start_date,
        time: row.start_time ? `${row.start_time}\u2013${row.end_time}` : null,
        room: row.room_code || null,
        participation: row.participation || null,
        endDate: row.end_date,
        code: row.course_code,
        courseName: row.course_name,
      }))
    );
  });
}

module.exports = { getMyExaminations };