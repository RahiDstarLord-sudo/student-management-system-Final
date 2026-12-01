const db = require("../config/db");

// Same institutional grade scale already used by the result controllers.
const { gradeForPercentage } = require("./gradeScale");

// Course result rule (institutional decisions, 2026-12-01):
// - Weights: Quiz 10%, Midterm 30%, Final 50%, Practical 10%.
// - A course with no published Quiz or Practical: the weights of the parts it has are scaled up to
//   100% in the same proportion (Midterm and Final only: 37.5% and 62.5%).
// - A published Supplementary examination replaces the Final.
// - A course enters GPA/CGPA only when both its Midterm and its Final (or Supplementary) are
//   published; until then it is shown as "Final pending" or "Midterm result missing".
// - A student recorded Absent in a published examination scores 0 in it.
// Decided 2026-12-02 (Block BP, Claude's default, to confirm):
// - A student marked Exempted from an examination is not scored on it: the other parts are
//   weighted up (an Exempted Midterm lets the Final carry its weight), so the course can enter GPA.
//   An Exempted Final never puts the course in GPA.
// - Several published Quizzes of one course are averaged (by percentage), not only the latest.
const COURSE_WEIGHTS = { Quiz: 0.1, Midterm: 0.3, Final: 0.5, Practical: 0.1 };
const COURSE_PARTS = ["Quiz", "Midterm", "Final", "Practical"];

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

// A student recorded Absent in a published examination scores 0 in that examination; one marked
// Exempted is not scored on it.
const ABSENT_SQL = `
  SELECT c.id AS course_id, c.course_code, c.course_name, c.credits, 0 AS marks, ec.max_marks, ec.pass_marks,
         e.name AS exam_name, e.exam_type, e.academic_year_id, DATE_FORMAT(e.start_date, '%Y-%m-%d') AS start_date,
         COALESCE(sem.semester_name, e.academic_year, 'Examination') AS semester,
         (ep.status = 'Absent') AS absent, (ep.status = 'Exempted') AS exempted
  FROM exam_participations ep
  INNER JOIN exam_courses ec ON ec.id = ep.exam_course_id
  INNER JOIN examinations e ON e.id = ec.examination_id
  INNER JOIN exam_result_publications p ON p.examination_id = e.id AND p.is_published = 1
  INNER JOIN courses c ON c.id = ec.course_id
  LEFT JOIN semesters sem ON sem.id = e.semester_id
  WHERE ep.student_id = ? AND ep.status IN ('Absent', 'Exempted') AND e.status <> 'Cancelled'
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

const pct = (n) => `${Number(n.toFixed(1))}%`;

// Turns published examination rows into one row per course (all parts combined with the weights).
function combineCourseResults(rows) {
  const groups = new Map();
  const others = [];

  for (const row of rows) {
    const item = examRow(row);
    const type = item.exam_type === "Supplementary" ? "Supplementary" : item.exam_type;
    if (!COURSE_WEIGHTS[type] && type !== "Supplementary") {
      others.push({ ...item, in_gpa: false, status: `${item.status} (not in GPA)` });
      continue;
    }
    const key = `${row.course_id}|${row.academic_year_id}|${item.semester}`;
    const group = groups.get(key) || { exempted: {}, quizzes: [] };
    if (Number(row.exempted)) {
      group.exempted[type] = item; // not scored; the other parts carry its weight
    } else if (type === "Quiz") {
      group.quizzes.push(item);
    } else {
      group[type] = item; // rows are ordered by date: the latest examination of a type wins
    }
    groups.set(key, group);
  }

  const courses = [];
  for (const group of groups.values()) {
    if (group.quizzes.length) {
      // Several Quizzes: their percentages (and pass percentages) are averaged.
      const n = group.quizzes.length;
      const last = group.quizzes[n - 1];
      const percentage = group.quizzes.reduce((sum, q) => sum + q.percentage, 0) / n;
      group.Quiz = {
        ...last,
        exam_name: n > 1 ? `${n} Quizzes (average)` : last.exam_name,
        percentage: round2(percentage),
        pass_percentage: group.quizzes.reduce((sum, q) => sum + q.pass_percentage, 0) / n,
      };
    }
    const parts = { Quiz: group.Quiz, Midterm: group.Midterm, Final: group.Supplementary || group.Final, Practical: group.Practical };
    const exemptedParts = Object.keys(group.exempted);
    const base = parts.Final || parts.Midterm || parts.Quiz || parts.Practical || group.exempted[exemptedParts[0]];
    const common = {
      course_code: base.course_code, course_name: base.course_name, semester: base.semester, credit: base.credit,
      quiz_percentage: parts.Quiz ? parts.Quiz.percentage : null,
      midterm_percentage: parts.Midterm ? parts.Midterm.percentage : null,
      final_percentage: parts.Final ? parts.Final.percentage : null,
      practical_percentage: parts.Practical ? parts.Practical.percentage : null,
      supplementary: Boolean(group.Supplementary),
    };

    if ((parts.Midterm || group.exempted.Midterm) && parts.Final) {
      const present = COURSE_PARTS.filter((name) => parts[name]);
      const total = present.reduce((sum, name) => sum + COURSE_WEIGHTS[name], 0);
      let percentage = 0, passPercentage = 0;
      for (const name of present) {
        const w = COURSE_WEIGHTS[name] / total;
        percentage += parts[name].percentage * w;
        passPercentage += parts[name].pass_percentage * w;
      }
      const grade = gradeForPercentage(percentage);
      const label = present
        .map((name) => `${name === "Final" && group.Supplementary ? "Supplementary" : name} ${pct((COURSE_WEIGHTS[name] / total) * 100)}`)
        .join(" + ") + (exemptedParts.length ? ` (${exemptedParts.join(", ")} exempted)` : "");
      courses.push({
        ...common,
        exam_name: label,
        marks: round2(percentage),
        max_marks: 100,
        percentage: round2(percentage),
        grade: grade.grade,
        point: grade.point,
        status: percentage >= passPercentage ? "Pass" : "Fail",
        in_gpa: true,
      });
    } else {
      const shown = parts.Final || parts.Midterm || base;
      courses.push({
        ...common,
        exam_name: shown.exam_name,
        marks: shown.marks,
        max_marks: shown.max_marks,
        percentage: shown.percentage,
        grade: shown.grade,
        point: shown.point,
        status: parts.Final ? "Midterm result missing" : "Final pending",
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

module.exports = { getPublishedExamResults, gradeForPercentage, combineCourseResults, COURSE_WEIGHTS, COURSE_PARTS };
