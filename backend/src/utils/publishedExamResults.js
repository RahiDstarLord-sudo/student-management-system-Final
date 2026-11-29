const db = require("../config/db");

// Same institutional grade scale already used by the result controllers.
const GRADE_SCALE = [
  { min: 80, grade: "A+", point: 5.0 },
  { min: 70, grade: "A", point: 4.0 },
  { min: 60, grade: "A-", point: 3.5 },
  { min: 50, grade: "B", point: 3.0 },
  { min: 40, grade: "C", point: 2.0 },
  { min: 33, grade: "D", point: 1.0 },
  { min: 0, grade: "F", point: 0.0 },
];

function gradeForPercentage(percentage) {
  return GRADE_SCALE.find((item) => percentage >= item.min) || GRADE_SCALE[GRADE_SCALE.length - 1];
}

// Published examination results for one student, in the shape used by the
// student results page. Only results of published, non-cancelled examinations.
function getPublishedExamResults(studentId, callback) {
  db.query(
    `SELECT c.course_code, c.course_name, c.credits, er.marks, ec.max_marks, ec.pass_marks,
            e.name AS exam_name, COALESCE(sem.semester_name, e.academic_year, 'Examination') AS semester
     FROM exam_results er
     INNER JOIN exam_courses ec ON ec.id = er.exam_course_id
     INNER JOIN examinations e ON e.id = ec.examination_id
     INNER JOIN exam_result_publications p ON p.examination_id = e.id AND p.is_published = 1
     INNER JOIN courses c ON c.id = ec.course_id
     LEFT JOIN semesters sem ON sem.id = e.semester_id
     WHERE er.student_id = ? AND e.status <> 'Cancelled'
     ORDER BY e.start_date ASC, c.course_code ASC`,
    [studentId],
    (err, rows) => {
      if (err) return callback(err);

      callback(
        null,
        rows.map((row) => {
          const max = Number(row.max_marks);
          const marks = Number(row.marks);
          const percentage = max > 0 ? (marks / max) * 100 : 0;
          const grade = gradeForPercentage(percentage);
          const passPercentage = max > 0 ? (Number(row.pass_marks) / max) * 100 : 0;

          return {
            course_code: row.course_code,
            course_name: row.course_name,
            semester: String(row.semester),
            exam_name: row.exam_name,
            credit: Number(row.credits) || 0,
            marks,
            max_marks: max,
            percentage: Number(percentage.toFixed(2)),
            grade: grade.grade,
            point: grade.point,
            status: percentage >= passPercentage ? "Pass" : "Fail",
          };
        })
      );
    }
  );
}

module.exports = { getPublishedExamResults, gradeForPercentage };