const db = require("../config/db");
const { gradeForPercentage, GRADE_SCALE } = require("../utils/gradeScale");
const { toCents, balanceCents, localToday, REDUCED_SQL, REFUNDED_SQL } = require("./feeController");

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

module.exports = { currentAcademicYear, attendanceBetween, getAdminDashboard };
