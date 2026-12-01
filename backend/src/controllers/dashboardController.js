const db = require("../config/db");
const { gradeForPercentage, GRADE_SCALE } = require("../utils/gradeScale");
const { toCents, balanceCents, localToday, REDUCED_SQL, REFUNDED_SQL } = require("./feeController");
const { findHolidayOn } = require("../utils/holidayCalendar");

// Role dashboards. Every figure is counted from the database at request time; nothing is estimated.

const count = (rows, key = "n") => Number(rows[0] && rows[0][key]) || 0;
const rate = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : null);
const money = (cents) => Math.round(cents) / 100;

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const pad = (v) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// The academic year in force: an Active year that contains today, else the latest Active year.
async function currentAcademicYear(q, today) {
  const [rows] = await q(
    `SELECT id, year_name FROM academic_years WHERE LOWER(status) = 'active'
     ORDER BY (? BETWEEN start_date AND end_date) DESC, start_date DESC LIMIT 1`,
    [today]
  );
  return rows.length ? { id: rows[0].id, name: rows[0].year_name } : null;
}

async function attendanceBetween(q, from, to, extraWhere = "", params = []) {
  const [rows] = await q(
    `SELECT COUNT(*) AS marked, SUM(a.status = 'Present') AS present, SUM(a.status = 'Late') AS late, SUM(a.status = 'Absent') AS absent
     FROM attendance_records a WHERE a.attendance_date BETWEEN ? AND ? ${extraWhere}`,
    [from, to, ...params]
  );
  const r = rows[0] || {};
  const marked = Number(r.marked) || 0;
  const present = Number(r.present) || 0;
  const late = Number(r.late) || 0;
  return { marked, present, late, absent: Number(r.absent) || 0, rate: rate(present + late, marked) };
}

async function getAdminDashboard(req, res) {
  const q = (sql, params) => db.promise().query(sql, params);
  const today = localToday();
  try {
    const year = await currentAcademicYear(q, today);

    const [studentRows] = await q(
      `SELECT COUNT(*) AS total,
              SUM(registration_status = 'approved' AND LOWER(status) = 'active') AS active,
              SUM(registration_status = 'pending' AND name IS NOT NULL) AS pending
       FROM students`
    );
    const [teacherRows] = await q(
      `SELECT COUNT(*) AS total,
              SUM(registration_status = 'approved' AND status = 'Active') AS active,
              SUM(registration_status = 'pending') AS pending
       FROM teachers`
    );
    const [courseRows] = await q("SELECT COUNT(*) AS n FROM courses");
    const [assignmentRows] = await q(
      `SELECT COUNT(*) AS n FROM teacher_courses WHERE status = 'Active' ${year ? "AND academic_year_id = ?" : ""}`,
      year ? [year.id] : []
    );

    let enrollment = { academicYear: year, active: 0, withoutSection: 0, bySemester: [] };
    if (year) {
      const [bySemester] = await q(
        `SELECT sem.id, sem.semester_name, d.department_code, COUNT(*) AS students, SUM(se.section_id IS NULL) AS without_section
         FROM student_enrollments se
         INNER JOIN semesters sem ON sem.id = se.semester_id
         LEFT JOIN departments d ON d.id = sem.department_id
         WHERE se.academic_year_id = ? AND LOWER(se.status) = 'active'
         GROUP BY sem.id, sem.semester_name, d.department_code
         ORDER BY d.department_code, sem.semester_number`,
        [year.id]
      );
      enrollment = {
        academicYear: year,
        active: bySemester.reduce((sum, row) => sum + Number(row.students), 0),
        withoutSection: bySemester.reduce((sum, row) => sum + Number(row.without_section || 0), 0),
        bySemester: bySemester.map((row) => ({
          semesterId: row.id,
          semester: row.semester_name,
          department: row.department_code || null,
          students: Number(row.students),
        })),
      };
    }

    const attendance = {
      today: await attendanceBetween(q, today, today),
      last30Days: await attendanceBetween(q, daysAgo(29), today),
    };

    const [invoices] = await q(
      `SELECT f.amount, DATE_FORMAT(f.due_date, '%Y-%m-%d') AS due_date,
              (SELECT COALESCE(SUM(p.amount), 0) FROM fee_payments p WHERE p.fee_id = f.id) AS paid,
              ${REDUCED_SQL} AS reduced, ${REFUNDED_SQL} AS refunded
       FROM fee_invoices f WHERE f.status = 'Active'`
    );
    let invoiced = 0, collected = 0, reduced = 0, outstanding = 0, overdue = 0, openInvoices = 0, overdueInvoices = 0;
    for (const inv of invoices) {
      invoiced += toCents(inv.amount);
      collected += toCents(inv.paid) - toCents(inv.refunded);
      reduced += toCents(inv.reduced);
      const due = balanceCents(inv.amount, inv.reduced, inv.paid, inv.refunded);
      if (due > 0) {
        outstanding += due;
        openInvoices += 1;
        if (inv.due_date < today) { overdue += due; overdueInvoices += 1; }
      }
    }
    const [monthRows] = await q(
      `SELECT COALESCE(SUM(p.amount), 0) AS paid FROM fee_payments p
       INNER JOIN fee_invoices f ON f.id = p.fee_id AND f.status = 'Active'
       WHERE p.paid_at BETWEEN ? AND ?`,
      [`${today.slice(0, 8)}01`, today]
    );
    const [monthRefunds] = await q(
      `SELECT COALESCE(SUM(a.amount), 0) AS refunded FROM fee_adjustments a
       INNER JOIN fee_invoices f ON f.id = a.fee_id AND f.status = 'Active'
       WHERE a.adjustment_type = 'Refund' AND a.adjusted_at BETWEEN ? AND ?`,
      [`${today.slice(0, 8)}01`, today]
    );
    const finance = {
      invoices: invoices.length,
      invoiced: money(invoiced),
      collected: money(collected),
      waivedOrDiscounted: money(reduced),
      outstanding: money(outstanding),
      overdue: money(overdue),
      openInvoices,
      overdueInvoices,
      collectedThisMonth: money(toCents(monthRows[0].paid) - toCents(monthRefunds[0].refunded)),
    };

    // Academic performance: published examination results, graded on the institutional scale.
    const [results] = await q(
      `SELECT e.id AS examination_id, e.name, DATE_FORMAT(p.published_at, '%Y-%m-%d') AS published_on,
              er.marks, ec.max_marks, ec.pass_marks
       FROM exam_results er
       INNER JOIN exam_courses ec ON ec.id = er.exam_course_id
       INNER JOIN examinations e ON e.id = ec.examination_id AND e.status <> 'Cancelled'
       INNER JOIN exam_result_publications p ON p.examination_id = e.id AND p.is_published = 1`
    );
    const grades = new Map(GRADE_SCALE.map((g) => [g.grade, 0]));
    const exams = new Map();
    let passed = 0, percentSum = 0;
    for (const row of results) {
      const percentage = Number(row.max_marks) > 0 ? (Number(row.marks) / Number(row.max_marks)) * 100 : 0;
      const pass = Number(row.marks) >= Number(row.pass_marks);
      const grade = gradeForPercentage(percentage).grade;
      grades.set(grade, (grades.get(grade) || 0) + 1);
      if (pass) passed += 1;
      percentSum += percentage;
      if (!exams.has(row.examination_id)) exams.set(row.examination_id, { examinationId: row.examination_id, name: row.name, publishedOn: row.published_on, results: 0, passed: 0, percentSum: 0 });
      const exam = exams.get(row.examination_id);
      exam.results += 1;
      exam.percentSum += percentage;
      if (pass) exam.passed += 1;
    }
    const academics = {
      publishedExaminations: exams.size,
      results: results.length,
      passRate: rate(passed, results.length),
      averagePercentage: results.length ? Math.round((percentSum / results.length) * 10) / 10 : null,
      grades: [...grades.entries()].map(([grade, n]) => ({ grade, count: n })),
      recentExaminations: [...exams.values()]
        .sort((a, b) => String(b.publishedOn).localeCompare(String(a.publishedOn)))
        .slice(0, 5)
        .map((exam) => ({
          examinationId: exam.examinationId,
          name: exam.name,
          publishedOn: exam.publishedOn,
          results: exam.results,
          passRate: rate(exam.passed, exam.results),
          averagePercentage: Math.round((exam.percentSum / exam.results) * 10) / 10,
        })),
    };

    const [pendingRows] = await q(
      `SELECT
         (SELECT COUNT(*) FROM students WHERE registration_status = 'pending' AND name IS NOT NULL)
           + (SELECT COUNT(*) FROM teachers WHERE registration_status = 'pending') AS registrations,
         (SELECT COUNT(*) FROM course_selection_requests WHERE status = 'Pending') AS courseRequests,
         (SELECT COUNT(*) FROM leave_requests WHERE status = 'Pending') AS leaveRequests,
         (SELECT COUNT(*) FROM teacher_profile_requests WHERE status = 'Pending') AS profileRequests,
         (SELECT COUNT(*) FROM exam_result_approvals WHERE status = 'Submitted') AS resultApprovals,
         (SELECT COUNT(*) FROM timetable_versions WHERE status = 'draft') AS timetableDrafts`
    );
    const pending = Object.fromEntries(Object.entries(pendingRows[0]).map(([key, value]) => [key, Number(value) || 0]));

    res.json({
      today,
      people: {
        students: { total: count(studentRows, "total"), active: count(studentRows, "active"), pending: count(studentRows, "pending") },
        teachers: { total: count(teacherRows, "total"), active: count(teacherRows, "active"), pending: count(teacherRows, "pending") },
      },
      courses: { total: count(courseRows), activeAssignments: count(assignmentRows) },
      enrollment,
      attendance,
      finance,
      academics,
      pending,
    });
  } catch (err) {
    console.error("Admin dashboard error:", err);
    res.status(500).json({ error: "Could not load the dashboard" });
  }
}

/* BLOCK-AJ-TEACHER-DASHBOARD */

async function getTeacherDashboard(req, res) {
  const teacherId = req.teacher.id;
  const userId = req.user.id;
  const q = db.promise();
  // "Today" is the server's local date (as everywhere else in the API), not the database clock,
  // which may run in UTC: between midnight and 06:00 in Dhaka a UTC database is still on yesterday.
  const today = localToday();
  const weekday = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(`${today}T00:00:00Z`).getUTCDay()];

  try {
    // On a college holiday no class is held, so today's classes and attendance tasks are empty.
    const holidayToday = await findHolidayOn(q, today);

    const [assignmentRows] = await q.query(
      `SELECT c.id, tc.id AS assignmentId, c.course_code, c.course_name, c.credits,
              tc.academic_year_id, tc.semester_id, tc.section,
              tc.section_id AS sectionId, sec.section_code AS sectionCode
       FROM teacher_courses tc
       INNER JOIN courses c ON c.id = tc.course_id
       LEFT JOIN sections sec ON sec.id = tc.section_id
       WHERE tc.teacher_id = ? AND LOWER(tc.status) = 'active'
       ORDER BY c.course_code ASC, tc.id ASC`,
      [teacherId]
    );

    const [todayRows] = await q.query(
      `SELECT tt.id, tc.id AS assignmentId, c.id AS courseId,
              c.course_code AS courseCode, c.course_name AS courseName,
              COALESCE(sec.section_code, NULLIF(TRIM(tc.section), '')) AS sectionCode,
              TIME_FORMAT(tt.start_time, '%H:%i') AS startTime,
              TIME_FORMAT(tt.end_time, '%H:%i') AS endTime,
              tt.room, tt.semester, tt.academic_year AS academicYear,
              tt.session_type AS sessionType,
              ses.id AS attendanceSessionId, ses.status AS attendanceStatus
       FROM timetable_entries tt
       INNER JOIN teacher_courses tc
         ON tc.teacher_id = ?
        AND LOWER(tc.status) = 'active'
        AND (
          tt.teacher_course_id = tc.id
          OR (
            tt.teacher_course_id IS NULL
            AND tt.teacher_id = tc.teacher_id
            AND tt.course_id = tc.course_id
            AND (tc.section_id IS NULL OR tt.section_id IS NULL OR tt.section_id = tc.section_id)
          )
        )
       INNER JOIN courses c ON c.id = tc.course_id
       LEFT JOIN sections sec ON sec.id = COALESCE(tt.section_id, tc.section_id)
       LEFT JOIN timetable_versions tv ON tv.id = tt.version_id
       LEFT JOIN academic_years tay ON tay.id = tv.academic_year_id
       LEFT JOIN attendance_sessions ses
         ON ses.id = (
           SELECT MAX(ses2.id)
           FROM attendance_sessions ses2
           WHERE ses2.teacher_course_id = tc.id
             AND ses2.attendance_date = ?
         )
       WHERE tt.day_of_week = ?
         AND (tt.version_id IS NULL OR tv.status = 'published')
         AND (tt.version_id IS NULL OR (tay.start_date <= ? AND tay.end_date >= ?))
         AND (tt.effective_from IS NULL OR tt.effective_from <= ?)
         AND (tt.effective_until IS NULL OR tt.effective_until >= ?)
       ORDER BY tt.start_time ASC, c.course_code ASC`,
      [teacherId, today, weekday, today, today, today, today]
    );

    const [examRows] = await q.query(
      `SELECT ec.id AS examCourseId, e.id AS examinationId, e.name AS examName,
              e.exam_type AS examType, e.status AS examStatus,
              DATE_FORMAT(e.start_date, '%Y-%m-%d') AS startDate,
              DATE_FORMAT(e.end_date, '%Y-%m-%d') AS endDate,
              c.course_code AS courseCode, c.course_name AS courseName,
              COALESCE(ra.status, 'Draft') AS resultStatus,
              ra.review_note AS resultNote
       FROM exam_courses ec
       INNER JOIN examinations e ON e.id = ec.examination_id
       INNER JOIN courses c ON c.id = ec.course_id
       LEFT JOIN exam_result_publications p ON p.examination_id = e.id
       LEFT JOIN exam_result_approvals ra ON ra.exam_course_id = ec.id
       WHERE e.status <> 'Cancelled'
         AND COALESCE(p.is_published, 0) = 0
         AND COALESCE(ra.status, 'Draft') IN ('Draft', 'Returned', 'Submitted')
         AND EXISTS (
           SELECT 1
           FROM teacher_courses tc
           WHERE tc.teacher_id = ?
             AND tc.course_id = ec.course_id
             AND LOWER(tc.status) = 'active'
             AND (tc.academic_year_id IS NULL OR e.academic_year_id IS NULL OR tc.academic_year_id = e.academic_year_id)
             AND (tc.semester_id IS NULL OR e.semester_id IS NULL OR tc.semester_id = e.semester_id)
         )
       ORDER BY e.start_date ASC, c.course_code ASC`,
      [teacherId]
    );

    const [notificationRows] = await q.query(
      `SELECT id, title, message, notification_type AS type, is_read,
              DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS createdAt
       FROM notifications
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 5`,
      [userId]
    );

    const [unreadRows] = await q.query(
      "SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0",
      [userId]
    );

    const courses = assignmentRows.map((row) => ({
      ...row,
      credits: row.credits == null ? null : Number(row.credits),
    }));
    const todayClasses = (holidayToday ? [] : todayRows).map((row) => ({
      ...row,
      attendanceSessionId: row.attendanceSessionId || null,
      attendanceStatus: row.attendanceStatus || null,
      attendancePending: row.attendanceStatus !== "Completed",
    }));
    const pendingAttendance = new Map();
    for (const item of todayClasses) {
      if (item.attendancePending && !pendingAttendance.has(item.assignmentId)) {
        pendingAttendance.set(item.assignmentId, item);
      }
    }
    const sections = new Set(
      courses
        .map((item) => item.sectionId
          ? `id:${item.sectionId}`
          : String(item.section || "").trim()
            ? `legacy:${String(item.section).trim()}`
            : null)
        .filter(Boolean)
    );

    res.json({
      summary: {
        assignedCourses: new Set(courses.map((item) => item.id)).size,
        assignedSections: sections.size,
        todayClasses: todayClasses.length,
        attendanceTasks: pendingAttendance.size,
        examinationTasks: examRows.length,
        unreadNotifications: Number(unreadRows[0] && unreadRows[0].unread) || 0,
      },
      assignedCourses: courses,
      holidayToday,
      todayClasses,
      attendanceTasks: Array.from(pendingAttendance.values()),
      examinationTasks: examRows,
      notifications: notificationRows.map((row) => ({
        ...row,
        isRead: Boolean(Number(row.is_read)),
      })),
    });
  } catch (err) {
    console.error("Teacher dashboard error:", err);
    return res.status(500).json({ error: "Could not load the dashboard" });
  }
}

module.exports = { currentAcademicYear, attendanceBetween, getAdminDashboard, getTeacherDashboard };
