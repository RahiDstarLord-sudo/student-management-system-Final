const DAY_INDEX = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };

export function getSelectedCourseIds(semesters = []) {
  return [...new Set(semesters.flatMap((semester) => Array.isArray(semester.selectedCourseIds) ? semester.selectedCourseIds : []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
}

export function getCurrentSemester(semesters = [], timetable = []) {
  const selected = semesters.filter((semester) => Array.isArray(semester.selectedCourseIds) && semester.selectedCourseIds.length > 0);
  const timetableIds = new Set(timetable.map((entry) => Number(entry.semester_id)).filter((id) => Number.isInteger(id) && id > 0));
  const matched = selected.find((semester) => timetableIds.has(Number(semester.id)));
  if (matched) return matched;
  return selected.length === 1 ? selected[0] : null;
}

const localYmd = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

// The holiday (from /my/holidays) that covers a date, or null.
export function holidayOn(holidays = [], date) {
  const day = typeof date === "string" ? date.slice(0, 10) : localYmd(date);
  return (Array.isArray(holidays) ? holidays : []).find((h) => h.start_date <= day && h.end_date >= day) || null;
}

// The next class meetings. A meeting that falls on a college holiday is not held, so the class's
// next meeting after the holiday is shown instead.
export function getUpcomingClasses(timetable = [], now = new Date(), limit = 5, holidays = []) {
  const upcoming = [];
  for (const entry of timetable) {
    const day = DAY_INDEX[entry.day_of_week];
    if (day === undefined || !entry.start_time) continue;
    const [hour, minute] = String(entry.start_time).split(":").map(Number);
    if (!Number.isInteger(hour) || !Number.isInteger(minute)) continue;
    const occurrence = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const daysAhead = (day - occurrence.getDay() + 7) % 7;
    occurrence.setDate(occurrence.getDate() + daysAhead);
    occurrence.setHours(hour, minute, 0, 0);
    if (occurrence <= now) occurrence.setDate(occurrence.getDate() + 7);
    for (let guard = 0; guard < 26 && holidayOn(holidays, occurrence); guard += 1) {
      occurrence.setDate(occurrence.getDate() + 7);
    }
    upcoming.push({ ...entry, upcomingAt: occurrence });
  }
  return upcoming.sort((a, b) => a.upcomingAt - b.upcomingAt).slice(0, limit);
}

export function getAttendanceSummary(records = []) {
  if (!Array.isArray(records) || records.length === 0) return { percent: null, attended: 0, recorded: 0 };
  const attended = records.filter((record) => record.status === "Present" || record.status === "Late").length;
  return { percent: Number(((attended / records.length) * 100).toFixed(1)), attended, recorded: records.length };
}

export function getUpcomingExams(exams = [], now = new Date(), limit = 5) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return (Array.isArray(exams) ? exams : [])
    .filter((exam) => {
      if (!exam.date) return false;
      const date = new Date(String(exam.date).slice(0, 10) + "T00:00:00");
      return !Number.isNaN(date.getTime()) && date >= today;
    })
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time || "").localeCompare(String(b.time || "")))
    .slice(0, limit);
}

export function getFeeSummary(invoices = []) {
  const total = (Array.isArray(invoices) ? invoices : []).filter((invoice) => invoice.status !== "Cancelled").reduce((summary, invoice) => ({
    amount: summary.amount + Math.round(Number(invoice.netAmount ?? invoice.amount ?? 0) * 100) / 100,
    paid: summary.paid + Math.round((Number(invoice.paid || 0) - Number(invoice.refunded || 0)) * 100) / 100,
    due: summary.due + Number(invoice.due || 0),
  }), { amount: 0, paid: 0, due: 0 });
  const r2 = (n) => Math.round(n * 100) / 100;
  return { amount: r2(total.amount), paid: r2(total.paid), due: r2(total.due) };
}
