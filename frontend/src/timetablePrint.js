// Printable class routine. Opens the timetable as a one-page weekly grid (days down the side,
// class times across the top) in a new window and starts the browser's print dialog, where it can
// also be saved as a PDF. Only what the page already shows is printed.

const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hhmm = (value) => String(value || "").slice(0, 5);
const niceDate = (ymd) => {
  const d = new Date(`${String(ymd).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? String(ymd || "") : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

// Days and time slots of a routine. Days follow the Bangladesh week (Saturday first) and only
// days with a class are shown; a slot is one start-end pair.
export function routineGrid(entries = []) {
  const list = (Array.isArray(entries) ? entries : []).filter((e) => e && DAYS.includes(e.day_of_week));
  const slots = Array.from(new Set(list.map((e) => `${hhmm(e.start_time)}-${hhmm(e.end_time)}`))).sort();
  const days = DAYS.filter((day) => list.some((e) => e.day_of_week === day));
  const cell = (day, slot) => list
    .filter((e) => e.day_of_week === day && `${hhmm(e.start_time)}-${hhmm(e.end_time)}` === slot)
    .sort((a, b) => String(a.course_code || "").localeCompare(String(b.course_code || "")));
  return { days, slots, cell };
}

function holidayRows(holidays) {
  const list = (Array.isArray(holidays) ? holidays : []);
  if (!list.length) return "";
  return `<h2>Holidays (no classes)</h2><table class="hol"><tbody>${list.map((h) => {
    const range = h.start_date === h.end_date ? niceDate(h.start_date) : `${niceDate(h.start_date)} – ${niceDate(h.end_date)}`;
    return `<tr><td>${escapeHtml(range)}</td><td>${escapeHtml(h.title)}</td><td>${escapeHtml(h.holiday_type || "")}</td></tr>`;
  }).join("")}</tbody></table>`;
}

// options: title, subtitle, entries (timetable rows with day_of_week, start_time, end_time,
// course_code, course_name, section_code, room, teacher_name), holidays, show ("teacher" or
// "section" lines to include in a cell).
export function printTimetable({ title, subtitle = "", entries = [], holidays = [], show = ["section", "teacher", "room"] }) {
  const { days, slots, cell } = routineGrid(entries);
  const line = (e) => {
    const parts = [];
    if (show.includes("section") && e.section_code) parts.push(`Sec ${e.section_code}`);
    if (show.includes("room") && e.room) parts.push(e.room);
    if (show.includes("teacher") && e.teacher_name) parts.push(e.teacher_name);
    const type = e.session_type && e.session_type !== "lecture" ? ` <em>${escapeHtml(e.session_type === "lab" ? "Lab" : e.session_type)}</em>` : "";
    return `<div class="cls"><b>${escapeHtml(e.course_code || "Class")}</b>${type}<span>${escapeHtml(e.course_name || "")}</span><small>${escapeHtml(parts.join(" · "))}</small></div>`;
  };
  const grid = days.length
    ? `<table class="grid"><thead><tr><th>Day</th>${slots.map((s) => `<th>${escapeHtml(s.replace("-", " – "))}</th>`).join("")}</tr></thead>
<tbody>${days.map((day) => `<tr><th>${day}</th>${slots.map((s) => `<td>${cell(day, s).map(line).join("")}</td>`).join("")}</tr>`).join("")}</tbody></table>`
    : `<p class="empty">There are no classes in this timetable.</p>`;
  const printed = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

  const win = window.open("", "_blank", "width=1100,height=800");
  if (!win) return false;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
@page{size:A4 landscape;margin:11mm}
*{box-sizing:border-box}
body{font-family:Inter,Arial,sans-serif;color:#1d2d3c;margin:18px;font-size:11px}
header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #2c827b;padding-bottom:8px;margin-bottom:12px}
h1{font-size:18px;margin:0}header p{margin:3px 0 0;color:#566570;font-size:12px}header small{color:#7b8792}
h2{font-size:13px;margin:16px 0 6px}
table{width:100%;border-collapse:collapse}
.grid th,.grid td{border:1px solid #cfd8dc;padding:5px;vertical-align:top}
.grid thead th{background:#eef5f4;font-size:10.5px;white-space:nowrap}
.grid tbody th{background:#f6f8f9;text-align:left;width:86px;font-size:11px}
.cls{padding:3px 0}.cls+.cls{border-top:1px dashed #d6dde0;margin-top:3px;padding-top:5px}
.cls b{font-size:11px}.cls em{font-style:normal;font-size:9.5px;background:#eef5f4;color:#2c6f69;border-radius:3px;padding:0 4px;margin-left:4px}
.cls span{display:block;color:#3b4b57}.cls small{display:block;color:#6b7780;font-size:9.5px}
.hol td{border-bottom:1px solid #e4e9eb;padding:4px 6px}.hol td:first-child{width:200px;white-space:nowrap}
.empty{color:#7b8792}
footer{margin-top:14px;color:#8a969e;font-size:9.5px}
@media print{body{margin:0}.grid tr{page-break-inside:avoid}}
</style></head><body>
<header><div><h1>${escapeHtml(title)}</h1>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}</div><small>Greenfield College · printed ${escapeHtml(printed)}</small></header>
${grid}
${holidayRows(holidays)}
<footer>Class routine from the college timetable. Classes are not held on the holidays listed.</footer>
<script>window.onload=function(){window.print();}</script></body></html>`);
  win.document.close();
  return true;
}
