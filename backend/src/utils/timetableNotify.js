const db = require("../config/db");
const { notifyUsersBySql } = require("./notify");

// Timetable notifications (Block BJ). They are sent after the change is saved and never undo or
// block it: a failure is logged and the counts come back as zero.

const fmtDate = (ymd) => {
  const d = new Date(`${String(ymd).slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? String(ymd || "")
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};
const holidayDates = (h) => (h.start_date === h.end_date ? fmtDate(h.start_date) : `${fmtDate(h.start_date)} to ${fmtDate(h.end_date)}`);

// Teachers with a class in the version, with an active login.
const VERSION_TEACHERS_SQL = `
  SELECT u.id FROM users u
  INNER JOIN teachers t ON t.user_id = u.id
  WHERE u.role = 'teacher' AND u.status = 'active'
    AND t.id IN (SELECT teacher_id FROM timetable_entries WHERE version_id = ? AND teacher_id IS NOT NULL)`;

// Students who see the version in their timetable: department of the version, a selected course
// that has a class in it, and an active enrollment in its year and semester.
const VERSION_STUDENTS_SQL = `
  SELECT u.id FROM users u
  INNER JOIN students s ON s.student_id = u.student_id
  WHERE u.role = 'student' AND u.status = 'active' AND s.department_id = ?
    AND EXISTS (
      SELECT 1 FROM course_selections cs
      INNER JOIN timetable_entries tt ON tt.course_id = cs.course_id AND tt.version_id = ?
      WHERE cs.student_id = s.student_id AND cs.academic_year_id = ? AND cs.semester_id = ?
        AND LOWER(cs.selection_status) = 'selected')
    AND EXISTS (
      SELECT 1 FROM student_enrollments se
      WHERE se.student_id = s.student_id AND se.academic_year_id = ? AND se.semester_id = ?
        AND LOWER(se.status) = 'active')`;

const ALL_ACTIVE_SQL = `
  SELECT id FROM users WHERE status = 'active' AND role IN ('teacher', 'student')
    AND (role <> 'student' OR student_id IS NOT NULL)`;

async function notifyTimetablePublished(versionId, { replaced = false } = {}) {
  try {
    const q = db.promise();
    const [rows] = await q.query(
      `SELECT tv.id, tv.version_number, tv.department_id, tv.academic_year_id, tv.semester_id,
              d.department_name, ay.year_name, s.semester_name
       FROM timetable_versions tv
       INNER JOIN departments d ON d.id = tv.department_id
       INNER JOIN academic_years ay ON ay.id = tv.academic_year_id
       INNER JOIN semesters s ON s.id = tv.semester_id
       WHERE tv.id = ? LIMIT 1`,
      [versionId]
    );
    if (!rows.length) return { teachers: 0, students: 0 };
    const v = rows[0];
    const scope = `${v.department_name}, ${v.semester_name} ${v.year_name}`;
    const title = replaced ? "Timetable updated" : "Timetable published";
    const lead = replaced
      ? `The class routine for ${scope} has changed (version ${v.version_number}).`
      : `The class routine for ${scope} is published.`;
    const teachers = await notifyUsersBySql(q, VERSION_TEACHERS_SQL, [versionId], {
      title,
      message: `${lead} Open My timetable to see your classes.`,
      type: "Timetable",
    });
    const students = await notifyUsersBySql(
      q,
      VERSION_STUDENTS_SQL,
      [v.department_id, versionId, v.academic_year_id, v.semester_id, v.academic_year_id, v.semester_id],
      { title, message: `${lead} Open Timetable to see your class routine.`, type: "Timetable" }
    );
    return { teachers, students };
  } catch (error) {
    console.error("Timetable notification error:", error.message);
    return { teachers: 0, students: 0 };
  }
}

// change: "added", "changed" or "removed". Only a holiday that has not ended is announced.
async function notifyHolidayChange(change, holiday, today) {
  if (!holiday || String(holiday.end_date) < String(today)) return 0;
  const dates = holidayDates(holiday);
  const text = {
    added: { title: `Holiday: ${holiday.title}`, message: `${dates}: ${holiday.title} (${holiday.holiday_type}). No classes are held.` },
    changed: { title: `Holiday changed: ${holiday.title}`, message: `${holiday.title} is now ${dates}. No classes are held on these dates.` },
    removed: { title: `Holiday cancelled: ${holiday.title}`, message: `${holiday.title} (${dates}) is no longer a holiday. Classes are held as in the timetable.` },
  }[change];
  if (!text) return 0;
  if (holiday.notes && change !== "removed") text.message += ` ${holiday.notes}`;
  try {
    return await notifyUsersBySql(db.promise(), ALL_ACTIVE_SQL, [], { ...text, type: "Holiday" });
  } catch (error) {
    console.error("Holiday notification error:", error.message);
    return 0;
  }
}

module.exports = { notifyTimetablePublished, notifyHolidayChange, holidayDates, VERSION_STUDENTS_SQL, VERSION_TEACHERS_SQL };
