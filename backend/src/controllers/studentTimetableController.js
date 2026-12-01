const db = require("../config/db");
const { localDate } = require("../utils/dateUtils");

function getMyTimetable(req, res) {
  const studentId = req.user && req.user.studentId;

  if (!studentId) {
    return res.status(403).json({ error: "Student account required." });
  }

  res.set('Cache-Control', 'private, no-store');

  const sql = `
    SELECT
      tt.id,
      tt.day_of_week,
      TIME_FORMAT(tt.start_time, '%H:%i') AS start_time,
      TIME_FORMAT(tt.end_time, '%H:%i') AS end_time,
      tt.course_id,
      tt.teacher_id,
      tt.room_id,
      tt.section_id,
      sec.section_code,
      sec.section_name,
      tt.session_type,
      tt.effective_from,
      tt.effective_until,
      c.course_code,
      c.course_name,
      t.name AS teacher_name,
      COALESCE(r.room_code, tt.room) AS room,
      tv.id AS version_id,
      tv.title AS timetable_title,
      tv.version_number,
      tv.academic_year_id,
      tv.semester_id
    FROM course_selections cs
    INNER JOIN students stu
      ON stu.student_id = cs.student_id
    INNER JOIN timetable_versions tv
      ON tv.academic_year_id = cs.academic_year_id
     AND tv.semester_id = cs.semester_id
     AND tv.department_id = stu.department_id
     AND tv.status = 'published'
    INNER JOIN timetable_entries tt
      ON tt.version_id = tv.id
     AND tt.course_id = cs.course_id
    LEFT JOIN courses c ON c.id = tt.course_id
    LEFT JOIN teachers t ON t.id = tt.teacher_id
    LEFT JOIN rooms r ON r.id = tt.room_id
    LEFT JOIN sections sec ON sec.id = tt.section_id
    WHERE cs.student_id = ?
      AND LOWER(cs.selection_status) = 'selected'
      AND EXISTS (
        SELECT 1
        FROM student_enrollments active_se
        WHERE active_se.student_id = cs.student_id
          AND active_se.academic_year_id = cs.academic_year_id
          AND active_se.semester_id = cs.semester_id
          AND LOWER(active_se.status) = 'active'
      )
      AND (tt.effective_from IS NULL OR tt.effective_from <= ?)
      AND (tt.effective_until IS NULL OR tt.effective_until >= ?)
      AND (
        tt.section_id IS NULL
        OR EXISTS (
          SELECT 1
          FROM student_enrollments se
          WHERE se.student_id = cs.student_id
            AND se.academic_year_id = cs.academic_year_id
            AND se.semester_id = cs.semester_id
            AND se.section_id = tt.section_id
            AND LOWER(se.status) = 'active'
        )
      )
    ORDER BY
      FIELD(
        tt.day_of_week,
        'Monday', 'Tuesday', 'Wednesday', 'Thursday',
        'Friday', 'Saturday', 'Sunday'
      ),
      tt.start_time ASC,
      c.course_code ASC
  `;

  const today = localDate();
  db.query(sql, [studentId, today, today], (err, rows) => {
    if (err) {
      console.error("Student timetable query failed:", err);
      return res.status(500).json({
        error: "Unable to load your timetable."
      });
    }

    return res.json({
      student_id: studentId,
      count: rows.length,
      timetable: rows
    });
  });
}

module.exports = { getMyTimetable };
