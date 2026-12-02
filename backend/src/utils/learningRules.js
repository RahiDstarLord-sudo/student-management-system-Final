// Pure rules for the learning modules (assignments, admit cards, evaluations, performance).
// Kept free of the database so they can be unit tested.
const { GRADE_SCALE, gradeForPercentage } = require("./gradeScale");

const DEFAULT_MINIMUM_ATTENDANCE = 75;
const EVALUATION_MIN_RESPONSES = 3;

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(Number(value) * factor) / factor;
}

// Late counts as attended. Returns null when no class has been held yet.
function attendancePercent({ present = 0, late = 0, absent = 0 } = {}) {
  const total = Number(present) + Number(late) + Number(absent);
  if (!total) return null;
  return round(((Number(present) + Number(late)) / total) * 100);
}

function toTime(value) {
  if (value instanceof Date) return value.getTime();
  const text = String(value || "").replace(" ", "T");
  const time = new Date(text).getTime();
  return Number.isNaN(time) ? NaN : time;
}

function isLate(dueAt, at = new Date()) {
  return toTime(at) > toTime(dueAt);
}

// Can a student hand in (or hand in again) now? Returns { ok, late, error }.
function submissionDecision(assignment, existing, now = new Date()) {
  if (!assignment || assignment.deleted_at) return { ok: false, error: "Assignment not found", status: 404 };
  if (assignment.status !== "Published") return { ok: false, error: "This assignment is not open for submission", status: 409 };
  const late = isLate(assignment.due_at, now);
  if (late && !Number(assignment.allow_late)) return { ok: false, error: "The deadline has passed and late submissions are not accepted", status: 409 };
  if (existing) {
    if (existing.marks !== null && existing.marks !== undefined) return { ok: false, error: "Your submission has already been graded", status: 409 };
    if (!Number(assignment.allow_resubmit)) return { ok: false, error: "This assignment does not accept a second submission", status: 409 };
  }
  return { ok: true, late };
}

function validMarks(marks, maxMarks) {
  const value = Number(marks);
  return marks !== "" && marks !== null && marks !== undefined && Number.isFinite(value) && value >= 0 && value <= Number(maxMarks)
    && Math.round(value * 100) === value * 100;
}

// Admit card for one examination. feeDue is the unpaid balance (taka) of invoices due by the
// examination's first day.
function admitEligibility({ feeDue = 0, attendance = null, minimum = DEFAULT_MINIMUM_ATTENDANCE, override = null }) {
  const reasons = [];
  if (Number(feeDue) > 0) reasons.push({ code: "fee_due", message: `Fees of ৳${Number(feeDue).toLocaleString("en-US")} are due` });
  if (attendance !== null && Number(attendance) < Number(minimum)) {
    reasons.push({ code: "attendance", message: `Attendance ${attendance}% is below the required ${minimum}%` });
  }
  if (override) return { eligible: true, overridden: reasons.length > 0, reasons, overrideReason: override.reason || null };
  return { eligible: reasons.length === 0, overridden: false, reasons, overrideReason: null };
}

const RATING_KEYS = ["rating_clarity", "rating_preparation", "rating_engagement", "rating_fairness", "rating_overall"];

function validEvaluation(body = {}) {
  for (const key of RATING_KEYS) {
    const value = Number(body[key]);
    if (!Number.isInteger(value) || value < 1 || value > 5) return `${key.replace("rating_", "")} must be a whole number from 1 to 5`;
  }
  if (body.comments !== undefined && body.comments !== null && String(body.comments).length > 2000) return "Comments may be at most 2000 characters";
  return null;
}

// Averages are shown only with enough answers that no single student can be singled out.
function evaluationSummary(rows = [], minimum = EVALUATION_MIN_RESPONSES) {
  const responses = rows.length;
  if (responses < minimum) return { responses, hidden: true, minimum, averages: null, comments: [] };
  const averages = {};
  for (const key of RATING_KEYS) {
    averages[key.replace("rating_", "")] = round(rows.reduce((sum, row) => sum + Number(row[key]), 0) / responses, 2);
  }
  const comments = rows.map((row) => String(row.comments || "").trim()).filter(Boolean);
  // Shuffle-free but order-free: sorted alphabetically so the order says nothing about who wrote them.
  comments.sort((a, b) => a.localeCompare(b));
  return { responses, hidden: false, minimum, averages, comments };
}

function gradeDistribution(percentages = []) {
  const counts = new Map(GRADE_SCALE.map((item) => [item.grade, 0]));
  for (const value of percentages) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) continue;
    const { grade } = gradeForPercentage(value);
    counts.set(grade, counts.get(grade) + 1);
  }
  return GRADE_SCALE.map((item) => ({ grade: item.grade, count: counts.get(item.grade) }));
}

function average(values = []) {
  const list = values.filter((value) => value !== null && value !== undefined && !Number.isNaN(Number(value))).map(Number);
  if (!list.length) return null;
  return round(list.reduce((sum, value) => sum + value, 0) / list.length);
}

module.exports = {
  DEFAULT_MINIMUM_ATTENDANCE,
  EVALUATION_MIN_RESPONSES,
  RATING_KEYS,
  attendancePercent,
  isLate,
  submissionDecision,
  validMarks,
  admitEligibility,
  validEvaluation,
  evaluationSummary,
  gradeDistribution,
  average,
  round,
};
