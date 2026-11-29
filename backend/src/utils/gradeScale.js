// Single source of the institutional grade scale (percentage -> grade and point).
const GRADE_SCALE = [
  { min: 80, grade: "A+", point: 5.0 },
  { min: 70, grade: "A", point: 4.0 },
  { min: 60, grade: "A-", point: 3.5 },
  { min: 50, grade: "B", point: 3.0 },
  { min: 40, grade: "C", point: 2.0 },
  { min: 33, grade: "D", point: 1.0 },
  { min: 0, grade: "F", point: 0.0 },
];

function gradeForPercentage(value) {
  const percentage = Number(value) || 0;
  return GRADE_SCALE.find((item) => percentage >= item.min) || GRADE_SCALE[GRADE_SCALE.length - 1];
}

module.exports = { GRADE_SCALE, gradeForPercentage };
