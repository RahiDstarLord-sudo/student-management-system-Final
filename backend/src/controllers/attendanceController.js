const db = require("../config/db");
const { isRealDate } = require("../utils/dateUtils");
const { writeAuditLog } = require("../utils/auditLogger");

const ATTENDANCE_STATUSES = ["Present", "Absent", "Late"];

// Teachers record and correct their own class attendance for today and the previous
// TEACHER_CORRECTION_DAYS days; older attendance is corrected by an administrator.
const TEACHER_CORRECTION_DAYS = 7;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function localToday() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function daysBetween(from, to) {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);
}

// Students of one teacher-course assignment: they selected the course in the assignment's year
// and semester, hold an active enrollment for it, and are in the assignment's section when the
// assignment names one.
const ROSTER_FROM = `
     FROM teacher_courses tc
     INNER JOIN course_selections cs
       ON cs.course_id = tc.course_id
      AND (tc.academic_year_id IS NULL OR cs.academic_year_id = tc.academic_year_id)
      AND (tc.semester_id IS NULL OR cs.semester_id = tc.semester_id)
      AND LOWER(cs.selection_status) = 'selected'
     INNER JOIN student_enrollments se
       ON se.student_id = cs.student_id
      AND se.academic_year_id = cs.academic_year_id
      AND se.semester_id = cs.semester_id
      AND LOWER(se.status) = 'active'
      AND (tc.section_id IS NULL OR se.section_id = tc.section_id)
     INNER JOIN students s
       ON s.student_id = cs.student_id
      AND LOWER(s.status) = 'active'`;

// Weekdays on which the assignment's course is taught in a published timetable on that date.
const SCHEDULED_DAYS_SQL = `
  SELECT DISTINCT tt.day_of_week
  FROM timetable_entries tt
  INNER JOIN timetable_versions tv ON tv.id = tt.version_id AND tv.status = 'published'
  INNER JOIN teacher_courses tc ON tc.id = ?
  WHERE (tt.teacher_course_id = tc.id
         OR (tt.teacher_course_id IS NULL AND tt.teacher_id = tc.teacher_id AND tt.course_id = tc.course_id))
    AND (tt.effective_from IS NULL OR tt.effective_from <= ?)
    AND (tt.effective_until IS NULL OR tt.effective_until >= ?)`;

function getMyAttendance(req, res) {
  const month = String(req.query.month || "");

  if (!/^\d{4}-\d{2}$/.test(month)) {
    return res.status(400).json({ error: "Month must use YYYY-MM format" });
  }

  db.query(
    `SELECT DATE_FORMAT(ar.attendance_date, '%Y-%m-%d') AS date, ar.status,
            ar.attendance_session_id AS sessionId, c.course_code AS courseCode, c.course_name AS courseName
     FROM attendance_records ar
     LEFT JOIN attendance_sessions ses ON ses.id = ar.attendance_session_id
     LEFT JOIN teacher_courses tc ON tc.id = ses.teacher_course_id
     LEFT JOIN courses c ON c.id = tc.course_id
     WHERE ar.student_id = ? AND DATE_FORMAT(ar.attendance_date, '%Y-%m') = ?
     ORDER BY ar.attendance_date ASC, c.course_code ASC`,
    [req.user.studentId, month],
    (err, rows) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ error: "Database error" });
      }

      res.json(rows);
    }
  );
}

function getAttendanceByDate(req, res) {
  const date = String(req.query.date || "");

  if (!isRealDate(date)) {
    return res.status(400).json({
      error: "A valid date is required (YYYY-MM-DD)",
    });
  }

  db.query(
    `SELECT s.student_id AS studentId, s.name, s.email, s.course,
            a.status
     FROM students s
     LEFT JOIN attendance_records a
       ON a.student_id = s.student_id
      AND a.attendance_date = ?
      AND a.attendance_session_id IS NULL
     ORDER BY s.name ASC`,
    [date],
    (err, rows) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ error: "Database error" });
      }

      res.json(rows);
    }
  );
}

function summarizeAttendance(date, records) {
  const counts = {};

  records.forEach((record) => {
    counts[record.status] = (counts[record.status] || 0) + 1;
  });

  return { date, student_count: records.length, status_counts: counts };
}

function saveAttendance(req, res) {
  const { date, records } = req.body || {};

  if (!isRealDate(date) || !Array.isArray(records) || records.length === 0) {
    return res.status(400).json({
      error: "A valid date and attendance records are required",
    });
  }

  const seen = new Set();

  for (const record of records) {
    if (
      !record ||
      typeof record.studentId !== "string" ||
      !record.studentId.trim() ||
      !ATTENDANCE_STATUSES.includes(record.status) ||
      seen.has(record.studentId)
    ) {
      return res.status(400).json({
        error: "Each student must have one valid attendance status",
      });
    }

    seen.add(record.studentId);
  }

  db.getConnection((connectionErr, connection) => {
    if (connectionErr) {
      console.error(connectionErr);
      return res.status(500).json({ error: "Database connection error" });
    }

    connection.query(
      "SELECT student_id FROM students WHERE student_id IN (?)",
      [Array.from(seen)],
      (checkErr, foundStudents) => {
        if (checkErr || foundStudents.length !== seen.size) {
          connection.release();

          if (checkErr) console.error(checkErr);

          return res.status(checkErr ? 500 : 400).json({
            error: checkErr
              ? "Could not validate students"
              : "One or more student records were not found",
          });
        }

        connection.beginTransaction((beginErr) => {
          if (beginErr) {
            connection.release();
            console.error(beginErr);
            return res.status(500).json({
              error: "Could not start attendance save",
            });
          }

          const saveNext = (index) => {
            if (index >= records.length) {
              return connection.commit((commitErr) => {
                if (commitErr) {
                  return connection.rollback(() => {
                    connection.release();
                    console.error(commitErr);
                    res.status(500).json({
                      error: "Could not save attendance",
                    });
                  });
                }

                connection.release();
                writeAuditLog(req, {
                  action: "ATTENDANCE_SAVED",
                  entityType: "attendance",
                  newValues: summarizeAttendance(date, records),
                });
                res.json({ success: true, saved: records.length });
              });
            }

            const record = records[index];

            connection.query(
              `SELECT id FROM attendance_records
               WHERE student_id = ? AND attendance_date = ?
                 AND attendance_session_id IS NULL
               ORDER BY id DESC LIMIT 1`,
              [record.studentId, date],
              (findErr, existingRows) => {
                if (findErr) {
                  return connection.rollback(() => {
                    connection.release();
                    console.error(findErr);
                    res.status(500).json({ error: "Database error while checking attendance" });
                  });
                }

                const finishSave = (saveErr) => {
                  if (saveErr) {
                    return connection.rollback(() => {
                      connection.release();
                      console.error(saveErr);
                      res.status(500).json({ error: "Database error while saving attendance" });
                    });
                  }
                  saveNext(index + 1);
                };

                if (existingRows.length) {
                  connection.query(
                    "UPDATE attendance_records SET status = ? WHERE id = ?",
                    [record.status, existingRows[0].id],
                    finishSave
                  );
                } else {
                  connection.query(
                    `INSERT INTO attendance_records (student_id, attendance_date, status)
                     SELECT student_id, ?, ? FROM students WHERE student_id = ?`,
                    [date, record.status, record.studentId],
                    finishSave
                  );
                }
              }
            );
          };

          saveNext(0);
        });
      }
    );
  });
}


// Teacher attendance is scoped to one active teacher-course assignment.
// Each saved attendance record is linked to an attendance_sessions row, so
// the same student can have separate attendance for different courses.

function getTeacherAttendance(req, res) {
  const date = String(req.query.date || "");
  const teacherCourseId = Number(req.query.teacherCourseId);

  if (!isRealDate(date) || !Number.isInteger(teacherCourseId) || teacherCourseId < 1) {
    return res.status(400).json({
      error: "A valid date and assigned course are required",
    });
  }

  db.query(
    `SELECT DISTINCT
            s.student_id AS studentId,
            s.name,
            s.email,
            s.course,
            s.year,
            s.status AS studentStatus,
            a.status AS attendanceStatus,
            c.id AS courseId,
            c.course_code,
            c.course_name,
            tc.id AS assignmentId,
            tc.section,
            sec.section_code AS sectionCode,
            (SELECT ses.id
               FROM attendance_sessions ses
              WHERE ses.teacher_course_id = tc.id
                AND ses.attendance_date = ?
              ORDER BY ses.id DESC LIMIT 1) AS attendanceSessionId
${ROSTER_FROM}
     INNER JOIN courses c ON c.id = tc.course_id
     LEFT JOIN sections sec ON sec.id = se.section_id
     LEFT JOIN attendance_records a
       ON a.student_id = s.student_id
      AND (
        a.attendance_session_id = (
          SELECT ses2.id
          FROM attendance_sessions ses2
          WHERE ses2.teacher_course_id = tc.id
            AND ses2.attendance_date = ?
          ORDER BY ses2.id DESC LIMIT 1
        )
      )
     WHERE tc.id = ?
       AND tc.teacher_id = ?
       AND tc.status = 'Active'
     ORDER BY s.name ASC`,
    [date, date, teacherCourseId, req.teacher.id],
    (err, rows) => {
      if (err) {
        console.error("Teacher attendance load error:", err);
        return res.status(500).json({
          error: "Could not load attendance for this assigned course",
        });
      }

      return res.json(rows);
    }
  );
}


async function saveTeacherAttendance(req, res) {
  const { date, records } = req.body || {};
  const teacherCourseId = Number(req.body?.teacherCourseId);

  if (
    !isRealDate(date) ||
    !Number.isInteger(teacherCourseId) || teacherCourseId < 1 ||
    !Array.isArray(records) || records.length === 0
  ) {
    return res.status(400).json({ error: "A valid date, assigned course and attendance records are required" });
  }

  const seen = new Set();
  for (const record of records) {
    if (
      !record || typeof record.studentId !== "string" || !record.studentId.trim() ||
      !ATTENDANCE_STATUSES.includes(record.status) || seen.has(record.studentId)
    ) {
      return res.status(400).json({ error: "Each student must have one valid attendance status" });
    }
    seen.add(record.studentId);
  }

  const today = localToday();
  if (date > today) {
    return res.status(400).json({ error: "Attendance cannot be recorded for a future date." });
  }
  if (daysBetween(date, today) > TEACHER_CORRECTION_DAYS) {
    return res.status(403).json({
      error: `Attendance older than ${TEACHER_CORRECTION_DAYS} days can only be corrected by an administrator.`,
    });
  }

  let connection;
  let locked = false;
  let inTransaction = false;
  // One session per class and day: saves for the same class and day run one after another.
  const lockName = `gf_attendance_${teacherCourseId}_${date}`;

  try {
    connection = await db.promise().getConnection();
    const [lockRows] = await connection.query("SELECT GET_LOCK(?, 10) AS acquired", [lockName]);
    if (Number(lockRows[0]?.acquired) !== 1) {
      return res.status(409).json({ error: "Attendance for this class is being saved. Please try again." });
    }
    locked = true;

    const [assignmentRows] = await connection.query(
      "SELECT id FROM teacher_courses WHERE id = ? AND teacher_id = ? AND status = 'Active' LIMIT 1",
      [teacherCourseId, req.teacher.id]
    );
    if (!assignmentRows.length) {
      return res.status(403).json({ error: "You can only record attendance for your own active course assignments" });
    }

    const weekday = WEEKDAYS[new Date(date + "T00:00:00Z").getUTCDay()];
    const [scheduledRows] = await connection.query(SCHEDULED_DAYS_SQL, [teacherCourseId, date, date]);
    if (scheduledRows.length && !scheduledRows.some((row) => row.day_of_week === weekday)) {
      return res.status(400).json({
        error: `This course has no class on ${weekday} in the published timetable.`,
      });
    }

    const [rosterRows] = await connection.query(
      `SELECT DISTINCT s.student_id ${ROSTER_FROM}
       WHERE tc.id = ? AND s.student_id IN (?)`,
      [teacherCourseId, Array.from(seen)]
    );
    if (rosterRows.length !== seen.size) {
      return res.status(403).json({ error: "You can only record attendance for students in the selected assigned course" });
    }

    await connection.beginTransaction();
    inTransaction = true;

    const [sessionRows] = await connection.query(
      `SELECT id FROM attendance_sessions
        WHERE teacher_course_id = ? AND attendance_date = ?
        ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [teacherCourseId, date]
    );
    let sessionId;
    if (sessionRows.length) {
      sessionId = sessionRows[0].id;
    } else {
      const [insertResult] = await connection.query(
        `INSERT INTO attendance_sessions (teacher_course_id, attendance_date, status, created_by)
         VALUES (?, ?, 'Scheduled', ?)`,
        [teacherCourseId, date, req.user.id]
      );
      sessionId = insertResult.insertId;
    }

    const [existingRows] = await connection.query(
      "SELECT id, student_id, status FROM attendance_records WHERE attendance_session_id = ?",
      [sessionId]
    );
    const existing = new Map(existingRows.map((row) => [row.student_id, row]));
    const corrected = [];
    for (const record of records) {
      const previous = existing.get(record.studentId);
      if (previous) {
        if (previous.status !== record.status) {
          await connection.query("UPDATE attendance_records SET status = ? WHERE id = ?", [record.status, previous.id]);
          corrected.push({ studentId: record.studentId, from: previous.status, to: record.status });
        }
      } else {
        await connection.query(
          `INSERT INTO attendance_records (student_id, attendance_session_id, attendance_date, status)
           VALUES (?, ?, ?, ?)`,
          [record.studentId, sessionId, date, record.status]
        );
      }
    }

    await connection.query("UPDATE attendance_sessions SET status = 'Completed' WHERE id = ?", [sessionId]);
    await connection.commit();
    inTransaction = false;

    writeAuditLog(req, {
      action: "TEACHER_ATTENDANCE_SAVED",
      entityType: "attendance_session",
      entityId: sessionId,
      newValues: { teacher_course_id: teacherCourseId, ...summarizeAttendance(date, records), corrected },
    });
    return res.json({ success: true, saved: records.length, attendanceSessionId: sessionId, corrected: corrected.length });
  } catch (err) {
    if (inTransaction) await connection.rollback().catch(() => {});
    console.error("Teacher attendance save error:", err);
    return res.status(500).json({ error: "Could not save attendance" });
  } finally {
    if (connection) {
      if (locked) await connection.query("SELECT RELEASE_LOCK(?)", [lockName]).catch(() => {});
      connection.release();
    }
  }
}


function getAttendanceReport(req, res) {
  const from = String(req.query.from || "");
  const to = String(req.query.to || "");
  if (!isRealDate(from) || !isRealDate(to) || from > to) {
    return res.status(400).json({ error: "A valid date range is required" });
  }

  db.query(
    `SELECT tc.id AS assignmentId,
            c.course_name AS courseName,
            c.course_code AS courseCode,
            t.name AS teacherName,
            tc.section,
            SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS present,
            SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absent,
            SUM(CASE WHEN ar.status = 'Late' THEN 1 ELSE 0 END) AS late,
            COUNT(ar.id) AS total,
            ROUND(100 * SUM(CASE WHEN ar.status IN ('Present', 'Late') THEN 1 ELSE 0 END) / NULLIF(COUNT(ar.id), 0), 1) AS attendancePercentage
       FROM attendance_sessions ses
       INNER JOIN teacher_courses tc ON tc.id = ses.teacher_course_id
       INNER JOIN courses c ON c.id = tc.course_id
       LEFT JOIN teachers t ON t.id = tc.teacher_id
       LEFT JOIN attendance_records ar ON ar.attendance_session_id = ses.id
      WHERE ses.attendance_date BETWEEN ? AND ?
      GROUP BY tc.id, c.course_name, c.course_code, t.name, tc.section
      ORDER BY c.course_name ASC, t.name ASC`,
    [from, to],
    (err, rows) => {
      if (err) {
        console.error("Attendance report error:", err);
        return res.status(500).json({ error: "Could not generate attendance report" });
      }
      return res.json(rows);
    }
  );
}

module.exports = {
  getMyAttendance,
  getAttendanceByDate,
  getAttendanceReport,
  saveAttendance,
  getTeacherAttendance,
  saveTeacherAttendance,
};