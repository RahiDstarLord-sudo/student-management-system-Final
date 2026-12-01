const db = require("../config/db");

// Same institutional grade scale already used by the result controllers.
const { gradeForPercentage } = require("./gradeScale");

// Course result rule (institutional decision, 2026-12-01): the course mark is
// Midterm % x 0.40 + Final % x 0.60. A course enters GPA/CGPA only when its Final
// is published; until then it is shown as "Final pending". A Final without a
// published Midterm result is shown as "Midterm result missing" and stays out of
// GPA. Other examination types (Quiz, Practical, Supplementary) are shown but are
// not part of the course mark until a rule for them is decided.
const COURSE_WEIGHTS = { Midterm: 0.4, Final: 0.6 };

const RESULT_SQL = `
  SELECT c.id AS course_id, c.course_code, c.course_name, c.credits, er.marks, ec.max_marks, ec.pass_marks,
         e.name AS exam_name, e.exam_type, e.academic_year_id, DATE_FORMAT(e.start_date, '%Y-%m-%d') AS start_date,
         COALESCE(sem.semester_name, e.academic_year, 'Examination') AS semester, 0 AS absent
  FROM exam_results er
  INNER JOIN exam_courses ec ON ec.id = er.exam_course_id
  INNER JOIN examinations e ON e.id = ec.examination_id
  INNER JOIN exam_result_publications p ON p.examination_id = e.id AND p.is_published = 1
  INNER JOIN courses c ON c.id = ec.course_id
  LEFT JOIN semesters sem ON sem.id = e.semester_id
  WHERE er.student_id = ? AND e.status <> 'Cancelled'
  ORDER BY e.start_date ASC, c.course_code ASC`;

// A student recorded Absent in a published examination scores 0 in that examination.
const ABSENT_SQL = `
  SELECT c.id AS course_id, c.course_code, c.course_name, c.credits, 0 AS marks, ec.max_marks, ec.pass_marks,
         e.name AS exam_name, e.exam_type, e.academic_year_id, DATE_FORMAT(e.start_date, '%Y-%m-%d') AS start_date,
         COALESCE(sem.semester_name, e.academic_year, 'Examination') AS semester, 1 AS absent
  FROM exam_participations ep
  INNER JOIN exam_courses ec ON ec.id = ep.exam_course_id
  INNER JOIN examinations e ON e.id = ec.examination_id
  INNER JOIN exam_result_publications p ON p.examination_id = e.id AND p.is_published = 1
  INNER JOIN courses c ON c.id = ec.course_id
  LEFT JOIN semesters sem ON sem.id = e.semester_id
  WHERE ep.student_id = ? AND ep.status = 'Absent' AND e.status <> 'Cancelled'
    AND NOT EXISTS (SELECT 1 FROM exam_results er WHERE er.exam_course_id = ec.id AND er.student_id = ep.student_id)`;

function percentageOf(marks, max) {
  return max > 0 ? (marks / max) * 100 : 0;
}

function round2(value) {
  return Number(value.toFixed(2));
}

function examRow(row) {
  const max = Number(row.max_marks);
  const marks = Number(row.marks);
  const percentage = percentageOf(marks, max);
  const grade = gradeForPercentage(percentage);
  const passPercentage = percentageOf(Number(row.pass_marks), max);
  return {
    course_code: row.course_code,
    course_name: row.course_name,
    semester: String(row.semester),
    exam_name: row.exam_name,
    exam_type: row.exam_type || null,
    credit: Number(row.credits) || 0,
    marks,
    max_marks: max,
    percentage: round2(percentage),
    pass_percentage: passPercentage,
    absent: Boolean(Number(row.absent)),
    grade: grade.grade,
    point: grade.point,
    status: percentage >= passPercentage ? "Pass" : "Fail",
  };
}

// Turns published examination rows into one row per course (Midterm and Final combined),
// plus informational rows for other examination types.
function combineCourseResults(rows) {
  const groups = new Map();
  const others = [];

  for (const row of rows) {
    const item = examRow(row);
    if (!COURSE_WEIGHTS[item.exam_type]) {
      others.push({ ...item, in_gpa: false, status: `${item.status} (not in GPA)` });
      continue;
    }
    const key = `${row.course_id}|${row.academic_year_id}|${item.semester}`;
    const group = groups.get(key) || { Midterm: null, Final: null };
    group[item.exam_type] = item; // rows are ordered by date: the latest examination of a type wins
    groups.set(key, group);
  }

  const courses = [];
  for (const { Midterm: mid, Final: fin } of groups.values()) {
    const base = fin || mid;
    const common = { course_code: base.course_code, course_name: base.course_name, semester: base.semester, credit: base.credit };

    if (mid && fin) {
      const percentage = mid.percentage * COURSE_WEIGHTS.Midterm + fin.percentage * COURSE_WEIGHTS.Final;
      const passPercentage = mid.pass_percentage * COURSE_WEIGHTS.Midterm + fin.pass_percentage * COURSE_WEIGHTS.Final;
      const grade = gradeForPercentage(percentage);
      courses.push({
        ...common,
        exam_name: "Midterm 40% + Final 60%",
        marks: round2(percentage),
        max_marks: 100,
        percentage: round2(percentage),
        midterm_percentage: mid.percentage,
        final_percentage: fin.percentage,
        grade: grade.grade,
        point: grade.point,
        status: percentage >= passPercentage ? "Pass" : "Fail",
        in_gpa: true,
      });
    } else if (mid) {
      courses.push({
        ...common,
        exam_name: mid.exam_name,
        marks: mid.marks,
        max_marks: mid.max_marks,
        percentage: mid.percentage,
        midterm_percentage: mid.percentage,
        final_percentage: null,
        grade: mid.grade,
        point: mid.point,
        status: "Final pending",
        in_gpa: false,
      });
    } else {
      courses.push({
        ...common,
        exam_name: fin.exam_name,
        marks: fin.marks,
        max_marks: fin.max_marks,
        percentage: fin.percentage,
        midterm_percentage: null,
        final_percentage: fin.percentage,
        grade: fin.grade,
        point: fin.point,
        status: "Midterm result missing",
        in_gpa: false,
      });
    }
  }

  return [...courses, ...others];
}

// Published examination results for one student, in the shape used by the
// student results page. Only results of published, non-cancelled examinations.
function getPublishedExamResults(studentId, callback) {
  db.query(RESULT_SQL, [studentId], (err, rows) => {
    if (err) return callback(err);
    db.query(ABSENT_SQL, [studentId], (absentErr, absentRows) => {
      if (absentErr) return callback(absentErr);
      const all = [...rows, ...(absentRows || [])].sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)));
      callback(null, combineCourseResults(all));
    });
  });
}

module.exports = { getPublishedExamResults, gradeForPercentage, combineCourseResults, COURSE_WEIGHTS };
