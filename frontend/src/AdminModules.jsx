import React, { useCallback, useEffect, useMemo, useState } from "react";
import "./AdminModules.css";
import { API_BASE } from "./services/apiConfig";
import ExamSchedulePanel from "./ExamSchedulePanel";
import { printTimetable } from "./timetablePrint";
import { downloadXlsx, timetableSheets } from "./xlsxExport";

const headers = () => ({
  Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
  "Content-Type": "application/json",
});

function useResource(path) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}${path}`, { headers: headers() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load records.");
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => { refresh(); }, [refresh]);
  return { items, setItems, loading, error, refresh };
}

function PageIntro({ eyebrow, title, description, action }) {
  return <div className="module-intro"><div><span className="module-eyebrow">{eyebrow}</span><h2>{title}</h2><p>{description}</p></div>{action}</div>;
}
function Stat({ label, value, note }) {
  return <article className="module-stat"><span>{label}</span><strong>{value}</strong><small>{note}</small></article>;
}
function Status({ children }) {
  const value = String(children || "").toLowerCase();
  return <span className={`module-status ${value.replace(/\s+/g, "-")}`}>{children}</span>;
}
function EmptyState({ title, message }) {
  return <div className="module-empty"><span className="module-empty-icon">◇</span><strong>{title}</strong><p>{message}</p></div>;
}
function Modal({ title, onClose, children }) {
  return <div className="module-modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}><section className="module-modal" role="dialog" aria-modal="true" aria-label={title}><header><div><span className="module-eyebrow">GREENFIELD COLLEGE</span><h3>{title}</h3></div><button className="module-icon-button" onClick={onClose} aria-label="Close">×</button></header>{children}</section></div>;
}
function Field({ label, children }) { return <label className="module-field"><span>{label}</span>{children}</label>; }
function FormActions({ onCancel, busy, label = "Save changes" }) { return <div className="module-form-actions"><button type="button" className="module-button module-button-quiet" onClick={onCancel}>Cancel</button><button className="module-button module-button-primary" disabled={busy}>{busy ? "Saving…" : label}</button></div>; }

const emptyExam = { name: "", exam_type: "Midterm", academic_year_id: "", semester_id: "", start_date: "", end_date: "", status: "Upcoming" };
export function ExaminationsPage() {
  const { items, loading, error, refresh } = useResource("/examinations");
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyExam);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [courseModal, setCourseModal] = useState(null);
  const [availableCourses, setAvailableCourses] = useState([]);
  const [examCourses, setExamCourses] = useState([]);
  const [courseForm, setCourseForm] = useState({ course_id: "", max_marks: "100", pass_marks: "33" });
  const [courseBusy, setCourseBusy] = useState(false);
  const [courseLoading, setCourseLoading] = useState(false);
  const [courseError, setCourseError] = useState("");
  const [examYears, setExamYears] = useState([]);
  const [examSemesters, setExamSemesters] = useState([]);
  useEffect(() => {
    Promise.all([
      fetch(`${API_BASE}/academic-years`, { headers: headers() }).then(r => r.json()).catch(() => []),
      fetch(`${API_BASE}/semesters`, { headers: headers() }).then(r => r.json()).catch(() => [])
    ]).then(([years, semesters]) => {
      setExamYears(Array.isArray(years) ? years : []);
      setExamSemesters(Array.isArray(semesters) ? semesters : []);
    });
  }, []);
  const filtered = useMemo(() => items.filter(x => `${x.name} ${x.exam_type} ${x.academic_year} ${x.department_code || ""} ${x.semester_name || ""}`.toLowerCase().includes(query.toLowerCase())), [items, query]);

  async function openCourseManager(exam) {
    setCourseModal(exam);
    setCourseError("");
    setCourseForm({ course_id: "", max_marks: "100", pass_marks: "33" });
    setCourseLoading(true);
    try {
      const [courseResponse, assignedResponse] = await Promise.all([
        fetch(`${API_BASE}/courses`, { headers: headers() }),
        fetch(`${API_BASE}/examinations/${exam.id}/courses`, { headers: headers() }),
      ]);
      const [courseData, assignedData] = await Promise.all([
        courseResponse.json(), assignedResponse.json(),
      ]);
      if (!courseResponse.ok) throw new Error(courseData.error || "Could not load courses.");
      if (!assignedResponse.ok) throw new Error(assignedData.error || "Could not load assigned courses.");
      setAvailableCourses(Array.isArray(courseData) ? courseData : []);
      setExamCourses(Array.isArray(assignedData) ? assignedData : []);
    } catch (err) {
      setCourseError(err.message || "Could not load course assignments.");
    } finally {
      setCourseLoading(false);
    }
  }

  async function addExamCourse(e) {
    e.preventDefault();
    if (!courseModal) return;
    setCourseBusy(true);
    setCourseError("");
    try {
      const response = await fetch(`${API_BASE}/examinations/${courseModal.id}/courses`, {
        method: "POST", headers: headers(), body: JSON.stringify(courseForm),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not assign course.");
      setExamCourses(current => [...current, data].sort((x, y) => String(x.course_code).localeCompare(String(y.course_code))));
      setCourseForm({ course_id: "", max_marks: "100", pass_marks: "33" });
    } catch (err) {
      setCourseError(err.message || "Could not assign course.");
    } finally {
      setCourseBusy(false);
    }
  }

  async function removeExamCourse(examCourseId) {
    if (!courseModal || !window.confirm("Remove this course from the examination?")) return;
    setCourseError("");
    try {
      const response = await fetch(`${API_BASE}/examinations/${courseModal.id}/courses/${examCourseId}`, { method: "DELETE", headers: headers() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not remove course.");
      setExamCourses(current => current.filter(item => Number(item.course_id) !== Number(examCourseId)));
    } catch (err) {
      setCourseError(err.message || "Could not remove course.");
    }
  }
  const openForm = exam => { setEditing(exam); setForm(exam ? { name: exam.name, exam_type: exam.exam_type, status: exam.status, academic_year_id: exam.academic_year_id ? String(exam.academic_year_id) : "", semester_id: exam.semester_id ? String(exam.semester_id) : "", start_date: exam.start_date || "", end_date: exam.end_date || "" } : emptyExam); setModal(true); };
  async function save(e) { e.preventDefault(); setBusy(true); setNotice(""); try { const response = await fetch(`${API_BASE}/examinations${editing ? `/${editing.id}` : ""}`, { method: editing ? "PUT" : "POST", headers: headers(), body: JSON.stringify(form) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Unable to save exam."); setModal(false); await refresh(); setNotice(editing ? "Examination updated." : "Examination created."); } catch (err) { setNotice(err.message); } finally { setBusy(false); } }
  async function remove(id) { if (!window.confirm("Delete this examination? An examination with courses cannot be deleted; set it to Cancelled instead.")) return; try { const r = await fetch(`${API_BASE}/examinations/${id}`, { method: "DELETE", headers: headers() }); const d = await r.json(); if (!r.ok) throw new Error(d.error || "Could not delete exam."); await refresh(); } catch (e) { setNotice(e.message); } }
  return <div className="module-page"><PageIntro eyebrow="ACADEMIC MANAGEMENT" title="Examinations" description="Plan examination periods and keep academic schedules organised." action={<button className="module-button module-button-primary" onClick={() => openForm(null)}>＋ Create examination</button>} />
    <div className="module-stats"><Stat label="Total examinations" value={items.length} note="Across academic years"/><Stat label="Upcoming" value={items.filter(x => x.status === "Upcoming").length} note="Scheduled to take place"/><Stat label="Completed" value={items.filter(x => x.status === "Completed").length} note="Finished examination periods"/></div>
    <section className="module-panel"><div className="module-toolbar"><div><h3>Examination register</h3><p>Manage exam dates, type and current status</p></div><input className="module-search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search examinations…"/></div>
      {notice && <div className="module-notice">{notice}</div>}{error && <div className="module-error">{error}</div>}
      {loading ? <div className="module-loading">Loading examinations…</div> : filtered.length ? <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Examination</th><th>Type</th><th>Academic year</th><th>Semester</th><th>Start date</th><th>End date</th><th>Status</th><th/></tr></thead><tbody>{filtered.map(x => <tr key={x.id}><td><strong>{x.name}</strong><small>EXM-{String(x.id).padStart(4,"0")}</small></td><td>{x.exam_type}</td><td>{x.academic_year}</td><td>{x.semester_name ? `${x.department_code || ""} ${x.semester_name}`.trim() : "Not set"}</td><td>{x.start_date}</td><td>{x.end_date}</td><td><Status>{x.status}</Status></td><td><div className="module-row-actions"><button onClick={() => openCourseManager(x)}>Courses</button><button onClick={() => openForm(x)}>Edit</button><button className="danger" onClick={() => remove(x.id)}>Delete</button></div></td></tr>)}</tbody></table></div> : <EmptyState title="No examinations yet" message="Create your first examination to start managing the academic calendar."/>}
    </section>
    {modal && <Modal title={editing ? "Edit examination" : "Create examination"} onClose={() => setModal(false)}><form className="module-form" onSubmit={save}><Field label="Examination name"><input required maxLength="150" value={form.name} onChange={e => setForm({...form,name:e.target.value})} placeholder="e.g. Midterm Assessment"/></Field><div className="module-form-grid"><Field label="Examination type"><select value={form.exam_type} onChange={e => setForm({...form,exam_type:e.target.value})}><option>Midterm</option><option>Final</option><option>Quiz</option><option>Practical</option><option>Supplementary</option></select></Field><Field label="Academic year"><select required value={form.academic_year_id} onChange={e => setForm({...form,academic_year_id:e.target.value})}><option value="">Select academic year</option>{examYears.map(y => <option key={y.id} value={y.id}>{y.year_name}</option>)}</select></Field><Field label="Semester"><select required value={form.semester_id} onChange={e => setForm({...form,semester_id:e.target.value})}><option value="">Select semester</option>{examSemesters.filter(s => s.status === "Active" || String(s.id) === String(form.semester_id)).map(s => <option key={s.id} value={s.id}>{s.department_code ? `${s.department_code} - ` : ""}{s.semester_name}</option>)}</select></Field><Field label="Start date"><input type="date" required value={form.start_date} onChange={e => setForm({...form,start_date:e.target.value})}/></Field><Field label="End date"><input type="date" required min={form.start_date || undefined} value={form.end_date} onChange={e => setForm({...form,end_date:e.target.value})}/></Field><Field label="Status"><select value={form.status} onChange={e => setForm({...form,status:e.target.value})}><option>Upcoming</option><option>Ongoing</option><option>Completed</option><option>Cancelled</option></select></Field></div><FormActions onCancel={() => setModal(false)} busy={busy} label={editing ? "Update examination" : "Create examination"}/></form></Modal>}
    {courseModal && <Modal title={`Courses · ${courseModal.name}`} onClose={() => setCourseModal(null)}>
      <div className="module-form">
        {courseError && <div className="module-error">{courseError}</div>}
        {courseLoading ? <div className="module-loading">Loading courses…</div> : <>
          <form className="module-form" onSubmit={addExamCourse}>
            <Field label="Select course"><select required value={courseForm.course_id} onChange={e => setCourseForm({...courseForm,course_id:e.target.value})}><option value="">Choose a course</option>{availableCourses.filter(c => !examCourses.some(ec => Number(ec.course_id) === Number(c.id)) && (!courseModal.semester_id || Number(c.semester_id) === Number(courseModal.semester_id))).map(c => <option key={c.id} value={c.id}>{c.course_code} — {c.course_name}</option>)}</select></Field>
            <div className="module-form-grid">
              <Field label="Maximum marks"><input type="number" min="0.01" max="99999.99" step="0.01" required value={courseForm.max_marks} onChange={e => setCourseForm({...courseForm,max_marks:e.target.value})}/></Field>
              <Field label="Pass marks"><input type="number" min="0" max={courseForm.max_marks || undefined} step="0.01" required value={courseForm.pass_marks} onChange={e => setCourseForm({...courseForm,pass_marks:e.target.value})}/></Field>
            </div>
            <FormActions onCancel={() => setCourseModal(null)} busy={courseBusy} label="Assign course"/>
          </form>
          <div className="module-toolbar"><div><h3>Assigned courses</h3><p>{examCourses.length} course(s) linked to this examination</p></div></div>
          {examCourses.length ? <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Course</th><th>Maximum</th><th>Pass</th><th/></tr></thead><tbody>{examCourses.map(item => <tr key={item.id}><td><strong>{item.course_code}</strong><small>{item.course_name}</small></td><td>{Number(item.max_marks).toFixed(2)}</td><td>{Number(item.pass_marks).toFixed(2)}</td><td><button className="module-text-button danger" type="button" onClick={() => removeExamCourse(item.course_id)}>Remove</button></td></tr>)}</tbody></table></div> : <EmptyState title="No courses assigned" message="Choose a course above to include it in this examination."/>}
          {examCourses.length > 0 && <ExamSchedulePanel exam={courseModal} examCourses={examCourses} />}
        </>}
      </div>
    </Modal>}
  </div>;
}

const emptySlot = {
  day_of_week: "Monday",
  start_time: "09:00",
  end_time: "10:00",
  course_id: "",
  teacher_id: "",
  room: "",
  room_id: "",
  section_id: "",
  session_type: "lecture",
  effective_from: "",
  effective_until: "",
  semester: "1st Semester",
  academic_year: "2026–2027"
};

// One line for the administrator after a Draft is created, with what a copy changed.
function copyReportText(data, source) {
  const copied = Number(data.copied_entries || 0);
  if (!data.carried_forward) {
    return copied ? `New timetable Draft created with ${copied} classes copied.` : "New timetable Draft created.";
  }
  const r = data.copy_report || {};
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : /(s|ss|x|ch|sh)$/.test(word) ? "es" : "s"}`;
  const parts = [`New Draft created with ${plural(copied, "class")} copied from ${source?.year_name || "the earlier year"}.`];
  parts.push(`Teachers: ${r.teachers_kept || 0} kept, ${r.teachers_cleared || 0} left empty (not assigned to the course this year).`);
  if ((r.sections_matched || 0) + (r.sections_cleared || 0)) {
    parts.push(`Sections: ${r.sections_matched || 0} matched by code, ${r.sections_cleared || 0} left empty.`);
  }
  if (r.rooms_cleared) parts.push(`${plural(r.rooms_cleared, "inactive room")} left empty.`);
  parts.push("Fill the empty fields before publishing.");
  return parts.join(" ");
}

const HOLIDAY_TYPES = ["Public holiday", "College holiday", "Semester break", "Other"];
const emptyHoliday = { title: "", holiday_type: "Public holiday", start_date: "", end_date: "", notes: "" };
const holidayRange = h => {
  const fmt = d => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return h.start_date === h.end_date ? fmt(h.start_date) : `${fmt(h.start_date)} – ${fmt(h.end_date)}`;
};
const holidayLength = h => Math.round((Date.parse(`${h.end_date}T00:00:00Z`) - Date.parse(`${h.start_date}T00:00:00Z`)) / 86400000) + 1;
const todayText = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function HolidayCalendarPanel() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(String(thisYear));
  const { items, loading, error, refresh } = useResource(`/timetable/holidays?year=${year}`);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyHoliday);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");
  const today = todayText();

  const open = holiday => {
    setEditing(holiday);
    setForm(holiday ? { ...emptyHoliday, ...holiday, notes: holiday.notes || "" } : emptyHoliday);
    setFormError("");
    setModal(true);
  };

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      const response = await fetch(`${API_BASE}/timetable/holidays${editing ? `/${editing.id}` : ""}`, {
        method: editing ? "PUT" : "POST",
        headers: headers(),
        body: JSON.stringify({ ...form, end_date: form.end_date || form.start_date })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save the holiday.");
      setModal(false);
      await refresh();
      const recorded = Number(data.recorded_attendance_sessions || 0);
      const sent = Number(data.notified || 0);
      setNotice(`${data.holiday.title} ${editing ? "updated" : "added"} (${data.days} day${data.days === 1 ? "" : "s"}).` +
        (sent ? ` ${sent} teacher and student account${sent === 1 ? " was" : "s were"} notified.` : "") +
        (recorded ? ` Attendance was already taken for ${recorded} class${recorded === 1 ? "" : "es"} in these dates; it is kept. Review it in Attendance Reports if those classes did not take place.` : ""));
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(holiday) {
    if (!window.confirm(`Remove ${holiday.title} from the calendar? Classes will be held on these dates again.`)) return;
    try {
      const response = await fetch(`${API_BASE}/timetable/holidays/${holiday.id}`, { method: "DELETE", headers: headers() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not remove the holiday.");
      await refresh();
      const sent = Number(data.notified || 0);
      setNotice(`${holiday.title} removed.` + (sent ? ` ${sent} teacher and student account${sent === 1 ? " was" : "s were"} notified that classes are held.` : ""));
    } catch (err) {
      setNotice(err.message);
    }
  }

  const totalDays = items.reduce((sum, h) => sum + holidayLength(h), 0);

  return (
    <section className="module-panel">
      <div className="module-toolbar">
        <div>
          <h3>Holiday calendar</h3>
          <p>College-wide days without classes. Teachers cannot take class attendance and no examination paper can be set on these dates.</p>
        </div>
        <div className="module-row-actions tt-toolbar-actions">
          <select className="module-search tt-year-select" value={year} onChange={e => setYear(e.target.value)} aria-label="Calendar year">
            {[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <button className="module-button module-button-primary" onClick={() => open(null)}>+ Add holiday</button>
        </div>
      </div>
      {notice && <div className="module-notice">{notice}</div>}
      {error && <div className="module-error">{error}</div>}
      {loading ? <div className="module-loading">Loading holidays...</div> : items.length ? (
        <>
          <p className="tt-panel-note">{items.length} holiday{items.length === 1 ? "" : "s"} in {year} · {totalDays} day{totalDays === 1 ? "" : "s"} without classes</p>
          <div className="module-table-wrap">
            <table className="module-table">
              <thead><tr><th>Dates</th><th>Holiday</th><th>Type</th><th>Days</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {items.map(h => {
                  const state = h.end_date < today ? "Past" : h.start_date <= today ? "Today" : "Upcoming";
                  return (
                    <tr key={h.id}>
                      <td><strong>{holidayRange(h)}</strong></td>
                      <td><strong>{h.title}</strong>{h.notes && <small>{h.notes}</small>}</td>
                      <td>{h.holiday_type}</td>
                      <td>{holidayLength(h)}</td>
                      <td><Status>{state === "Today" ? "Ongoing" : state === "Past" ? "Completed" : "Upcoming"}</Status></td>
                      <td>
                        <div className="module-row-actions">
                          <button onClick={() => open(h)}>Edit</button>
                          <button className="danger" onClick={() => remove(h)}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <EmptyState title={`No holidays in ${year}`} message="Add public holidays, college holidays and semester breaks so the timetable, attendance and examinations skip them." />
      )}

      {modal && (
        <Modal title={editing ? "Edit holiday" : "Add holiday"} onClose={() => setModal(false)}>
          <form className="module-form" onSubmit={save}>
            {formError && <div className="module-error">{formError}</div>}
            <Field label="Name">
              <input required maxLength="150" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Victory Day" />
            </Field>
            <div className="module-form-grid">
              <Field label="Type">
                <select value={form.holiday_type} onChange={e => setForm({ ...form, holiday_type: e.target.value })}>
                  {HOLIDAY_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </Field>
              <span />
              <Field label="First day">
                <input type="date" required value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value, end_date: form.end_date && form.end_date < e.target.value ? e.target.value : form.end_date })} />
              </Field>
              <Field label="Last day (empty for one day)">
                <input type="date" min={form.start_date || undefined} value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} />
              </Field>
            </div>
            <Field label="Notes (optional)">
              <textarea rows="2" maxLength="500" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="e.g. Classes resume on 3 January" />
            </Field>
            <FormActions onCancel={() => setModal(false)} busy={busy} label={editing ? "Save holiday" : "Add holiday"} />
          </form>
        </Modal>
      )}
    </section>
  );
}

function TeacherWorkloadPanel({ version, refreshKey }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [limitModal, setLimitModal] = useState(null); // { kind: "teacher", teacher } or { kind: "default" }
  const [limitValue, setLimitValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    if (!version) { setData(null); return; }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/timetable/workload?version_id=${version.id}`, { headers: headers() });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load teacher workload.");
      setData(body);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [version?.id]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const openLimit = target => {
    setLimitModal(target);
    setFormError("");
    setLimitValue(target.kind === "default" ? String(data?.default_hours ?? "") : (target.teacher.own_limit == null ? "" : String(target.teacher.own_limit)));
  };

  async function saveLimit(e) {
    e.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      const isDefault = limitModal.kind === "default";
      const response = await fetch(
        `${API_BASE}/timetable/workload/${isDefault ? "default" : `teachers/${limitModal.teacher.teacher_id}`}`,
        { method: "PUT", headers: headers(), body: JSON.stringify(isDefault ? { hours: limitValue } : { max_weekly_hours: limitValue === "" ? null : limitValue }) }
      );
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not save the limit.");
      setLimitModal(null);
      await load();
      setNotice(isDefault
        ? `College default set to ${body.default_hours} hours a week.`
        : body.max_weekly_hours == null
          ? `${limitModal.teacher.name} now follows the college default.`
          : `${limitModal.teacher.name}'s limit set to ${body.max_weekly_hours} hours a week.`);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const teachers = data?.teachers || [];
  const over = teachers.filter(t => t.over_limit).length;

  return (
    <section className="module-panel">
      <div className="module-toolbar">
        <div>
          <h3>Teacher workload</h3>
          <p>Weekly teaching hours of each teacher in this timetable, with their classes in other published timetables. A class that takes a teacher over the limit cannot be saved or published.</p>
        </div>
        <div className="tt-default-limit">
          <span>College default</span>
          <strong>{data ? `${data.default_hours} h / week` : "—"}</strong>
          <button className="module-text-button" onClick={() => openLimit({ kind: "default" })} disabled={!data}>Change</button>
        </div>
      </div>
      {notice && <div className="module-notice">{notice}</div>}
      {error && <div className="module-error">{error}</div>}
      {!version ? (
        <EmptyState title="Select a timetable version" message="Workload is shown for a versioned timetable." />
      ) : loading && !data ? (
        <div className="module-loading">Loading workload...</div>
      ) : teachers.length ? (
        <>
          {over > 0 && <div className="module-error">{over} teacher{over === 1 ? " is" : "s are"} above the weekly limit. This timetable cannot be published until the load is reduced or the limit raised.</div>}
          <div className="module-table-wrap">
            <table className="module-table">
              <thead><tr><th>Teacher</th><th>This timetable</th><th>Other timetables</th><th>Weekly total</th><th>Limit</th><th>Load</th><th>Actions</th></tr></thead>
              <tbody>
                {teachers.map(t => {
                  const percent = t.limit ? Math.min(100, Math.round((t.weekly_hours / t.limit) * 100)) : 0;
                  return (
                    <tr key={t.teacher_id}>
                      <td><strong>{t.name}</strong><small>{t.teacher_code}</small></td>
                      <td>{t.version_hours} h</td>
                      <td>{t.other_hours ? `${t.other_hours} h` : "—"}</td>
                      <td><strong>{t.weekly_hours} h</strong></td>
                      <td>{t.limit} h<small>{t.own_limit == null ? "College default" : "Own limit"}</small></td>
                      <td>
                        <div className={`tt-load ${t.over_limit ? "is-over" : percent >= 85 ? "is-near" : ""}`} title={`${percent}% of the limit`}>
                          <span style={{ width: `${percent}%` }} />
                        </div>
                        <small className={t.over_limit ? "tt-over-text" : ""}>{t.over_limit ? "Over the limit" : `${percent}% of limit`}</small>
                      </td>
                      <td><div className="module-row-actions"><button onClick={() => openLimit({ kind: "teacher", teacher: t })}>Set limit</button></div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <EmptyState title="No teachers in this timetable" message="Teachers appear here when classes with a teacher are added." />
      )}

      {limitModal && (
        <Modal title={limitModal.kind === "default" ? "College default limit" : `Weekly limit for ${limitModal.teacher.name}`} onClose={() => setLimitModal(null)}>
          <form className="module-form" onSubmit={saveLimit}>
            {formError && <div className="module-error">{formError}</div>}
            <Field label="Hours per week">
              <input type="number" min="1" max="60" step="0.5" required={limitModal.kind === "default"} value={limitValue}
                onChange={e => setLimitValue(e.target.value)} placeholder={limitModal.kind === "default" ? "e.g. 20" : `Empty: college default (${data?.default_hours} h)`} />
            </Field>
            <p className="module-field-hint">
              {limitModal.kind === "default"
                ? "Applies to every teacher without a limit of their own. Classes already saved are not changed; the limit is checked when a class is added or edited and when a timetable is published."
                : "Leave empty to follow the college default. Classes already saved are not changed; the limit is checked when a class is added or edited and when a timetable is published."}
            </p>
            <FormActions onCancel={() => setLimitModal(null)} busy={busy} label="Save limit" />
          </form>
        </Modal>
      )}
    </section>
  );
}

const GRID_DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const PX_PER_MIN = 1.1;
const SNAP_MIN = 15;
const toMin = t => { const [h, m] = String(t || "0:0").slice(0, 5).split(":").map(Number); return h * 60 + m; };
const toClock = n => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

// Side-by-side lanes for classes that overlap on one day.
function laneLayout(list) {
  const sorted = [...list].sort((a, b) => toMin(a.start_time) - toMin(b.start_time));
  const laneEnds = [];
  const placed = sorted.map(item => {
    const start = toMin(item.start_time);
    let lane = laneEnds.findIndex(end => end <= start);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(0); }
    laneEnds[lane] = toMin(item.end_time);
    return { item, lane };
  });
  return { placed, lanes: Math.max(1, laneEnds.length) };
}

function WeekGrid({ items, sections, editable, busyId, onMove }) {
  const [drag, setDrag] = useState(null); // { item, grabMin }
  const [hover, setHover] = useState(null); // { day, start }
  const starts = items.map(i => toMin(i.start_time));
  const ends = items.map(i => toMin(i.end_time));
  const first = Math.max(0, Math.min(8 * 60, ...starts) - 60) - (Math.max(0, Math.min(8 * 60, ...starts) - 60) % 60);
  const last = Math.min(24 * 60, Math.max(17 * 60, ...ends) + 60);
  // The weekend days (Friday, Saturday) are shown only when they have a class.
  const shown = GRID_DAYS.filter(d => !["Friday", "Saturday"].includes(d) || items.some(i => i.day_of_week === d));
  const height = (last - first) * PX_PER_MIN;
  const hours = [];
  for (let m = first; m < last; m += 60) hours.push(m);
  const sectionCode = id => sections.find(s => String(s.id) === String(id))?.section_code;

  const dropTarget = (e, day) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const raw = (e.clientY - rect.top) / PX_PER_MIN + first - (drag?.grabMin || 0);
    const length = drag ? toMin(drag.item.end_time) - toMin(drag.item.start_time) : 60;
    const start = Math.min(Math.max(first, Math.round(raw / SNAP_MIN) * SNAP_MIN), last - length);
    return { day, start, end: start + length };
  };

  return (
    <div className="tt-grid-wrap">
      <div className="tt-grid" style={{ gridTemplateColumns: `56px repeat(${shown.length}, minmax(120px, 1fr))` }}>
        <div className="tt-grid-corner" />
        {shown.map(d => <div key={d} className="tt-grid-dayhead">{d}</div>)}
        <div className="tt-grid-hours" style={{ height }}>
          {hours.map(m => <span key={m} style={{ top: (m - first) * PX_PER_MIN }}>{toClock(m)}</span>)}
        </div>
        {shown.map(d => {
          const { placed, lanes } = laneLayout(items.filter(i => i.day_of_week === d));
          const ghost = hover && hover.day === d && drag;
          return (
            <div key={d} className={`tt-grid-day ${ghost ? "is-target" : ""}`} style={{ height }}
              onDragOver={editable ? e => { e.preventDefault(); const t = dropTarget(e, d); if (!hover || hover.day !== t.day || hover.start !== t.start) setHover(t); } : undefined}
              onDragLeave={editable ? e => { if (!e.currentTarget.contains(e.relatedTarget)) setHover(null); } : undefined}
              onDrop={editable ? e => { e.preventDefault(); const t = dropTarget(e, d); const it = drag?.item; setDrag(null); setHover(null); if (it) onMove(it, t.day, toClock(t.start), toClock(t.end)); } : undefined}>
              {hours.map(m => <i key={m} className="tt-grid-line" style={{ top: (m - first) * PX_PER_MIN }} />)}
              {ghost && (
                <div className="tt-grid-ghost" style={{ top: (hover.start - first) * PX_PER_MIN, height: (hover.end - hover.start) * PX_PER_MIN }}>
                  {toClock(hover.start)}–{toClock(hover.end)}
                </div>
              )}
              {placed.map(({ item, lane }) => {
                const top = (toMin(item.start_time) - first) * PX_PER_MIN;
                const h = Math.max(28, (toMin(item.end_time) - toMin(item.start_time)) * PX_PER_MIN);
                const code = sectionCode(item.section_id);
                return (
                  <div key={item.id}
                    className={`tt-grid-class ${item.session_type === "lab" ? "is-lab" : ""} ${busyId === item.id ? "is-busy" : ""} ${editable ? "is-draggable" : ""}`}
                    style={{ top, height: h, left: `calc(${(lane / lanes) * 100}% + 3px)`, width: `calc(${100 / lanes}% - 6px)` }}
                    draggable={editable && !busyId}
                    onDragStart={e => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setDrag({ item, grabMin: Math.round((e.clientY - rect.top) / PX_PER_MIN) });
                      e.dataTransfer.effectAllowed = "move";
                      try { e.dataTransfer.setData("text/plain", String(item.id)); } catch { /* some browsers need data */ }
                    }}
                    onDragEnd={() => { setDrag(null); setHover(null); }}
                    title={`${item.course_code || ""} ${item.course_name || ""}\n${String(item.start_time).slice(0, 5)}–${String(item.end_time).slice(0, 5)}${item.teacher_name ? `\n${item.teacher_name}` : ""}${item.room ? `\n${item.room}` : ""}`}>
                    <strong>{item.course_code || "Class"}</strong>
                    <span>{String(item.start_time).slice(0, 5)}–{String(item.end_time).slice(0, 5)}</span>
                    <small>{[code && `Sec ${code}`, item.room, item.teacher_name].filter(Boolean).join(" · ")}</small>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {editable && <p className="tt-grid-hint">Drag a class to move it, in steps of 15 minutes. Touch screens: use Edit in the List view.</p>}
    </div>
  );
}

function ChangeRequestsPanel({ onChanged }) {
  const [status, setStatus] = useState("Pending");
  const { items, loading, error, refresh } = useResource(`/timetable/change-requests${status === "All" ? "" : `?status=${status}`}`);
  const [review, setReview] = useState(null); // { request, action }
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const open = (request, action) => { setReview({ request, action }); setNote(""); setFormError(""); };

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      const response = await fetch(`${API_BASE}/timetable/change-requests/${review.request.id}/${review.action}`, {
        method: "PATCH", headers: headers(), body: JSON.stringify({ review_note: note })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save the decision.");
      setReview(null);
      await refresh();
      onChanged?.();
      setNotice(review.action === "approve"
        ? `Approved: ${review.request.course_code} moves from ${data.from} to ${data.to}. The teacher and ${data.notified_students} student${data.notified_students === 1 ? "" : "s"} were notified.`
        : `Rejected. ${review.request.teacher_name} was notified.`);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="module-panel">
      <div className="module-toolbar">
        <div>
          <h3>Class change requests</h3>
          <p>Teachers ask to move a class of a published timetable. Approving moves the class for every week, after the same checks as any timetable entry.</p>
        </div>
        <div className="module-tabs">
          {["Pending", "Approved", "Rejected", "All"].map(s => <button key={s} className={status === s ? "active" : ""} onClick={() => setStatus(s)}>{s}</button>)}
        </div>
      </div>
      {notice && <div className="module-notice">{notice}</div>}
      {error && <div className="module-error">{error}</div>}
      {loading ? <div className="module-loading">Loading requests...</div> : items.length ? (
        <div className="module-table-wrap">
          <table className="module-table">
            <thead><tr><th>Teacher</th><th>Class</th><th>Now</th><th>Asked for</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {items.map(r => (
                <tr key={r.id}>
                  <td><strong>{r.teacher_name}</strong><small>{r.created_at}</small></td>
                  <td><strong>{r.course_code || "—"}</strong><small>{[r.course_name, r.section_code && `Section ${r.section_code}`].filter(Boolean).join(" · ")}</small></td>
                  <td>{r.current_day ? <>{r.current_day}<small>{r.current_start}–{r.current_end}{r.current_room ? ` · ${r.current_room}` : ""}</small></> : "—"}</td>
                  <td><strong>{r.proposed_day}</strong><small>{r.proposed_start}–{r.proposed_end}{r.proposed_room ? ` · ${r.proposed_room}` : ""}</small></td>
                  <td className="tt-wrap-cell">{r.reason}{r.review_note && <small>Note: {r.review_note}</small>}</td>
                  <td><Status>{r.status}</Status></td>
                  <td>
                    {r.status === "Pending" ? (
                      <div className="module-row-actions">
                        <button onClick={() => open(r, "approve")}>Approve</button>
                        <button className="danger" onClick={() => open(r, "reject")}>Reject</button>
                      </div>
                    ) : <small>{r.reviewed_at || ""}</small>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title={status === "Pending" ? "No requests waiting" : "No requests here"} message="Teachers send requests from My timetable in the teacher portal." />
      )}

      {review && (
        <Modal title={review.action === "approve" ? "Approve class change" : "Reject class change"} onClose={() => setReview(null)}>
          <form className="module-form" onSubmit={submit}>
            {formError && <div className="module-error">{formError}</div>}
            <p className="module-field-hint">
              {review.request.teacher_name} · {review.request.course_code}: {review.request.current_day} {review.request.current_start}–{review.request.current_end} → {review.request.proposed_day} {review.request.proposed_start}–{review.request.proposed_end}
            </p>
            <Field label={review.action === "approve" ? "Note to the teacher (optional)" : "Reason for the teacher"}>
              <textarea rows="3" maxLength="500" required={review.action === "reject"} minLength={review.action === "reject" ? 5 : undefined}
                value={note} onChange={e => setNote(e.target.value)} />
            </Field>
            {review.action === "approve" && <p className="module-field-hint">The class moves in the published timetable now. The teacher and the class's students get a notification.</p>}
            <FormActions onCancel={() => setReview(null)} busy={busy} label={review.action === "approve" ? "Approve and move" : "Reject request"} />
          </form>
        </Modal>
      )}
    </section>
  );
}

export function TimetablePage() {
  const [publishConflicts, setPublishConflicts] = useState([]);
  const [versions, setVersions] = useState([]);
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [items, setItems] = useState([]);
  const [courses, setCourses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [sections, setSections] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [scopeOptions, setScopeOptions] = useState({ departments: [], years: [], semesters: [] });
  const [scopeModal, setScopeModal] = useState(false);
  const [scope, setScope] = useState({ department_id: "", academic_year_id: "", semester_id: "" });
  const [loading, setLoading] = useState(true);
  const [versionLoading, setVersionLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [day, setDay] = useState("All days");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptySlot);
  const [view, setView] = useState("schedule");
  const [pendingRequests, setPendingRequests] = useState(0);
  const loadPendingCount = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE}/timetable/change-requests?status=Pending`, { headers: headers() });
      const data = await response.json();
      if (response.ok && Array.isArray(data)) setPendingRequests(data.length);
    } catch { /* the tab works without the count */ }
  }, []);
  useEffect(() => { loadPendingCount(); }, [loadPendingCount]);
  const [copyFromId, setCopyFromId] = useState("");
  const [extraDays, setExtraDays] = useState([]);
  const [layout, setLayout] = useState(() => {
    try { return localStorage.getItem("gf.timetable.layout") === "grid" ? "grid" : "list"; } catch { return "list"; }
  });
  const chooseLayout = value => {
    setLayout(value);
    try { localStorage.setItem("gf.timetable.layout", value); } catch { /* remembered for this visit only */ }
  };

  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  const selectedVersion = versions.find(
    version => String(version.id) === String(selectedVersionId)
  );

  const isLegacy = selectedVersionId === "legacy";
  const canEdit = isLegacy || selectedVersion?.status === "draft";

  // A versioned entry uses the version's courses and sections, and a teacher assigned to the course.
  const sameId = (a, b) => String(a ?? "") === String(b ?? "");
  const versionCourses = !selectedVersion ? courses : courses.filter(c =>
    (sameId(c.department_id, selectedVersion.department_id) && sameId(c.semester_id, selectedVersion.semester_id)) ||
    sameId(c.id, form.course_id));
  const versionSections = sections.filter(section =>
    (String(section.status).toLowerCase() === "active" && (!selectedVersion || sameId(section.semester_id, selectedVersion.semester_id))) ||
    sameId(section.id, form.section_id));
  const assignedTeacherIds = assignments
    .filter(item => item.status === "Active" && sameId(item.course_id, form.course_id) &&
      (!selectedVersion || ((item.academic_year_id == null || sameId(item.academic_year_id, selectedVersion.academic_year_id)) &&
        (item.semester_id == null || sameId(item.semester_id, selectedVersion.semester_id)))) &&
      (item.section_id == null || sameId(item.section_id, form.section_id)))
    .map(item => String(item.teacher_id));
  const courseTeachers = !selectedVersion ? teachers : teachers.filter(t =>
    assignedTeacherIds.includes(String(t.id)) || sameId(t.id, form.teacher_id));

  const refreshVersions = async (preferredId = null) => {
    setVersionLoading(true);
    try {
      const response = await fetch(`${API_BASE}/timetable/versions`, {
        headers: headers()
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load timetable versions.");

      const list = Array.isArray(data) ? data : [];
      setVersions(list);

      const preferred = preferredId ?? selectedVersionId;
      const preferredExists = list.some(v => String(v.id) === String(preferred));

      if (preferredExists) {
        setSelectedVersionId(String(preferred));
      } else if (!selectedVersionId || selectedVersionId === "legacy") {
        const firstDraft = list.find(v => v.status === "draft");
        const firstVersion = firstDraft || list[0];
        setSelectedVersionId(firstVersion ? String(firstVersion.id) : "legacy");
      }
    } catch (err) {
      setError(err.message || "Could not load timetable versions.");
    } finally {
      setVersionLoading(false);
    }
  };

  useEffect(() => {
    refreshVersions();
    Promise.all([
      fetch(`${API_BASE}/courses`, { headers: headers() }),
      fetch(`${API_BASE}/teachers`, { headers: headers() }),
      fetch(`${API_BASE}/academic-structure/rooms`, { headers: headers() }),
      fetch(`${API_BASE}/academic-structure/sections`, { headers: headers() }),
      fetch(`${API_BASE}/teachers/course-assignments`, { headers: headers() }),
      fetch(`${API_BASE}/departments`, { headers: headers() }),
      fetch(`${API_BASE}/academic-years`, { headers: headers() }),
      fetch(`${API_BASE}/semesters`, { headers: headers() })
    ])
      .then(async responses => {
        const results = await Promise.all(responses.map(r => r.json()));
        if (Array.isArray(results[0])) setCourses(results[0]);
        if (Array.isArray(results[1])) setTeachers(results[1]);
        if (Array.isArray(results[2])) setRooms(results[2]);
        if (Array.isArray(results[3])) setSections(results[3]);
        if (Array.isArray(results[4])) setAssignments(results[4]);
        setScopeOptions({
          departments: Array.isArray(results[5]) ? results[5].filter(d => d.status === "Active") : [],
          years: Array.isArray(results[6]) ? results[6] : [],
          semesters: Array.isArray(results[7]) ? results[7].filter(s => s.status === "Active") : []
        });
      })
      .catch(() => {});
  }, []);

  const refreshEntries = async () => {
    if (!selectedVersionId) return;

    setLoading(true);
    setError("");

    try {
      const query = selectedVersionId === "legacy"
        ? "?version_id=legacy"
        : `?version_id=${encodeURIComponent(selectedVersionId)}`;

      const response = await fetch(`${API_BASE}/timetable${query}`, {
        headers: headers()
      });
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || "Could not load timetable entries.");

      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Could not load timetable.");
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshEntries();
  }, [selectedVersionId]);

  const filtered = items
    .filter(item => day === "All days" || item.day_of_week === day)
    .sort((a, b) =>
      days.indexOf(a.day_of_week) - days.indexOf(b.day_of_week) ||
      String(a.start_time).localeCompare(String(b.start_time))
    );

  const openForm = slot => {
    if (!canEdit) {
      setNotice("Only Draft versions can be edited.");
      return;
    }

    setEditing(slot);
    setExtraDays([]);
    setForm(slot ? {
      ...slot,
      course_id: slot.course_id || "",
      teacher_id: slot.teacher_id || "",
      start_time: String(slot.start_time).slice(0, 5),
      end_time: String(slot.end_time).slice(0, 5),
      session_type: slot.session_type || "lecture",
      room_id: slot.room_id || "",
      section_id: slot.section_id || "",
      effective_from: slot.effective_from || "",
      effective_until: slot.effective_until || ""
    } : {
      ...emptySlot,
      semester: selectedVersion?.semester_name || emptySlot.semester,
      academic_year: selectedVersion?.year_name || emptySlot.academic_year
    });
    setModal(true);
  };

  async function save(e) {
    e.preventDefault();
    if (!canEdit) return;

    setBusy(true);
    setNotice("");

    try {
      const payload = {
        ...form,
        course_id: form.course_id || null,
        teacher_id: form.teacher_id || null,
        room_id: form.room_id || null,
        section_id: form.section_id || null,
        effective_from: form.effective_from || null,
        effective_until: form.effective_until || null,
        version_id: isLegacy ? null : Number(selectedVersionId)
      };

      const bulkDays = !editing && extraDays.length
        ? [form.day_of_week, ...extraDays.filter(d => d !== form.day_of_week)]
        : null;
      const response = await fetch(
        `${API_BASE}/timetable${editing ? `/${editing.id}` : bulkDays ? "/bulk" : ""}`,
        {
          method: editing ? "PUT" : "POST",
          headers: headers(),
          body: JSON.stringify(bulkDays ? { ...payload, days: bulkDays } : payload)
        }
      );

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save timetable entry.");

      setModal(false);
      await refreshEntries();
      setNotice(editing ? "Timetable entry updated."
        : bulkDays ? `${data.created} classes added to this Draft: ${data.days.join(", ")}.`
        : "Timetable entry added to this Draft.");
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  const [movingId, setMovingId] = useState(null);
  const [autoModal, setAutoModal] = useState(false);
  const [autoScope, setAutoScope] = useState({ department_id: "", academic_year_id: "", semester_id: "" });
  const [autoReport, setAutoReport] = useState(null);

  async function generateRoutine(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice("");
    setAutoReport(null);
    try {
      const response = await fetch(`${API_BASE}/timetable/generate`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          department_id: Number(autoScope.department_id),
          academic_year_id: Number(autoScope.academic_year_id),
          semester_id: Number(autoScope.semester_id)
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not build the routine.");
      setAutoModal(false);
      await refreshVersions(String(data.version.id));
      setSelectedVersionId(String(data.version.id));
      setView("schedule");
      chooseLayout("grid");
      setAutoReport(data);
      setNotice(`Automatic routine created as a new Draft (version ${data.version.version_number}): ${data.placed} classes placed` +
        (data.unplaced.length ? `, ${data.unplaced.length} could not be placed (listed below).` : ".") +
        " Check it, drag classes to adjust, then publish.");
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Drag and drop in the grid: the class keeps everything but its day and times, and is saved
  // through the same PUT as Edit, so every timetable check runs. On a refusal nothing changes.
  async function moveEntry(item, newDay, newStart, newEnd) {
    if (!canEdit || isLegacy || movingId) return;
    const hm = value => String(value || "").slice(0, 5);
    if (item.day_of_week === newDay && hm(item.start_time) === newStart) return;
    setMovingId(item.id);
    setNotice("");
    try {
      const payload = {
        day_of_week: newDay,
        start_time: newStart,
        end_time: newEnd,
        course_id: item.course_id || null,
        teacher_id: item.teacher_id || null,
        room: item.room || "",
        room_id: item.room_id || null,
        section_id: item.section_id || null,
        semester: item.semester,
        academic_year: item.academic_year,
        session_type: item.session_type || "lecture",
        effective_from: item.effective_from || null,
        effective_until: item.effective_until || null,
        version_id: Number(selectedVersionId)
      };
      const response = await fetch(`${API_BASE}/timetable/${item.id}`, { method: "PUT", headers: headers(), body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The class could not be moved.");
      await refreshEntries();
      setNotice(`${item.course_code || "Class"} moved to ${newDay} ${newStart}–${newEnd}.`);
    } catch (err) {
      setNotice(`Not moved: ${err.message}`);
    } finally {
      setMovingId(null);
    }
  }

  async function remove(id) {
    if (!canEdit) return;
    if (!window.confirm("Remove this timetable entry?")) return;

    try {
      const response = await fetch(`${API_BASE}/timetable/${id}`, {
        method: "DELETE",
        headers: headers()
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not delete entry.");

      await refreshEntries();
      setNotice("Timetable entry removed.");
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function createDraft() {
    if (!selectedVersion || busy) return;

    if (!window.confirm(
      `Create a new Draft for ${selectedVersion.department_name}, ${selectedVersion.year_name}, ${selectedVersion.semester_name}? It starts with a copy of the classes in the selected version.`
    )) return;

    setBusy(true);
    setNotice("");

    try {
      const nextNumber = Math.max(
        0,
        ...versions
          .filter(v =>
            Number(v.department_id) === Number(selectedVersion.department_id) &&
            Number(v.academic_year_id) === Number(selectedVersion.academic_year_id) &&
            Number(v.semester_id) === Number(selectedVersion.semester_id)
          )
          .map(v => Number(v.version_number) || 0)
      ) + 1;

      const response = await fetch(`${API_BASE}/timetable/versions`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          department_id: Number(selectedVersion.department_id),
          academic_year_id: Number(selectedVersion.academic_year_id),
          semester_id: Number(selectedVersion.semester_id),
          copy_from_version_id: Number(selectedVersion.id),
          title: `${selectedVersion.department_name} ${selectedVersion.year_name} ${selectedVersion.semester_name} Draft v${nextNumber}`
        })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create Draft.");

      const createdId = data.version?.id || data.id || data.version_id;
      await refreshVersions(createdId ? String(createdId) : null);

      if (createdId) setSelectedVersionId(String(createdId));
      setNotice(`New Draft created with ${data.copied_entries ?? 0} classes copied from the selected version.`);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function createScopeDraft(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const department = scopeOptions.departments.find(d => String(d.id) === String(scope.department_id));
      const year = scopeOptions.years.find(y => String(y.id) === String(scope.academic_year_id));
      const semester = scopeOptions.semesters.find(s => String(s.id) === String(scope.semester_id));
      const response = await fetch(`${API_BASE}/timetable/versions`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          department_id: Number(scope.department_id),
          academic_year_id: Number(scope.academic_year_id),
          semester_id: Number(scope.semester_id),
          copy_from_version_id: copyFromId ? Number(copyFromId) : null,
          title: [department?.department_name, year?.year_name, semester?.semester_name, "Draft"].filter(Boolean).join(" ")
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create the timetable.");
      const createdId = data.version?.id;
      await refreshVersions(createdId ? String(createdId) : null);
      if (createdId) setSelectedVersionId(String(createdId));
      setScopeModal(false);
      setScope({ department_id: "", academic_year_id: "", semester_id: "" });
      setCopyFromId("");
      setNotice(copyReportText(data, versions.find(v => String(v.id) === String(copyFromId))));
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function versionHolidays() {
    try {
      const response = await fetch(`${API_BASE}/timetable/holidays`, { headers: headers() });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data)) return [];
      const start = selectedVersion?.start_date || "0000-01-01";
      const end = selectedVersion?.end_date || "9999-12-31";
      return data.filter(h => h.end_date >= start && h.start_date <= end);
    } catch {
      return [];
    }
  }

  async function exportSelected() {
    const entries = items.map(item => ({
      ...item,
      section_code: sections.find(sec => String(sec.id) === String(item.section_id))?.section_code || "",
    }));
    const sheets = timetableSheets(entries, await versionHolidays());
    if (selectedVersion) {
      try {
        const response = await fetch(`${API_BASE}/timetable/workload?version_id=${selectedVersion.id}`, { headers: headers() });
        const data = await response.json();
        if (response.ok && Array.isArray(data.teachers) && data.teachers.length) {
          sheets.push({
            name: "Teacher workload",
            rows: [["Teacher", "Teacher ID", "This timetable (h)", "Other timetables (h)", "Weekly total (h)", "Limit (h)", "Limit from", "Over the limit"],
              ...data.teachers.map(t => [t.name, t.teacher_code, t.version_hours, t.other_hours, t.weekly_hours, t.limit, t.own_limit == null ? "College default" : "Own limit", t.over_limit ? "Yes" : "No"])],
            widths: [24, 12, 18, 20, 16, 10, 16, 14],
          });
        }
      } catch { /* the workbook is saved without the workload sheet */ }
    }
    const name = selectedVersion
      ? `Timetable ${selectedVersion.department_name} ${selectedVersion.semester_name} ${selectedVersion.year_name} v${selectedVersion.version_number}`
      : "Timetable legacy";
    if (!downloadXlsx(name.replace(/[\\/:*?"<>|]+/g, " ").trim(), sheets)) {
      setNotice("The browser could not save the Excel file.");
    }
  }

  async function printSelected() {
    let holidays = [];
    try {
      const response = await fetch(`${API_BASE}/timetable/holidays`, { headers: headers() });
      const data = await response.json();
      if (response.ok && Array.isArray(data)) {
        const start = selectedVersion?.start_date || "0000-01-01";
        const end = selectedVersion?.end_date || "9999-12-31";
        holidays = data.filter(h => h.end_date >= start && h.start_date <= end);
      }
    } catch { /* the routine prints without the holiday list */ }
    const title = selectedVersion
      ? `${selectedVersion.department_name} · ${selectedVersion.semester_name} · ${selectedVersion.year_name}`
      : "Legacy timetable";
    const subtitle = selectedVersion
      ? `Class routine, version ${selectedVersion.version_number} (${selectedVersion.status})${selectedVersion.title ? ` · ${selectedVersion.title}` : ""}`
      : "Unversioned classes";
    const entries = items.map(item => ({
      ...item,
      section_code: sections.find(sec => String(sec.id) === String(item.section_id))?.section_code || "",
    }));
    if (!printTimetable({ title, subtitle, entries, holidays })) {
      setNotice("The browser blocked the print window. Allow pop-ups for this site and try again.");
    }
  }

  async function publishVersion() {
    if (!selectedVersion || selectedVersion.status !== "draft" || busy) return;

    if (!window.confirm("Publish this Draft? The previously published version in this scope will be archived.")) return;

    setBusy(true);
    setNotice("");
    setPublishConflicts([]);

    try {
      const response = await fetch(
        `${API_BASE}/timetable/versions/${selectedVersion.id}/publish`,
        { method: "PATCH", headers: headers() }
      );
      const data = await response.json();

      if (!response.ok) {
        if (Array.isArray(data.conflicts)) setPublishConflicts(data.conflicts);
        throw new Error(data.error || "Could not publish this version.");
      }

      await refreshVersions(selectedVersionId);
      const t = Number(data.notified?.teachers || 0);
      const st = Number(data.notified?.students || 0);
      setNotice(`Timetable version published. Notified ${t} teacher${t === 1 ? "" : "s"} and ${st} student${st === 1 ? "" : "s"}.`);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function archiveVersion() {
    if (!selectedVersion || selectedVersion.status === "archived" || busy) return;

    if (!window.confirm("Archive this timetable version?")) return;

    setBusy(true);
    setNotice("");

    try {
      const response = await fetch(
        `${API_BASE}/timetable/versions/${selectedVersion.id}/archive`,
        { method: "PATCH", headers: headers() }
      );
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || "Could not archive this version.");

      await refreshVersions(selectedVersionId);
      setNotice("Timetable version archived.");
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="module-page">
      <PageIntro
        eyebrow="ACADEMIC MANAGEMENT"
        title="Timetable"
        description="Manage timetable drafts, published schedules and version history."
        action={
          <div className="module-row-actions">
            <button
              className="module-button module-button-quiet"
              onClick={() => setScopeModal(true)}
              disabled={busy}
            >
              + New timetable
            </button>
            <button
              className="module-button module-button-quiet"
              onClick={() => { setAutoScope(selectedVersion ? { department_id: String(selectedVersion.department_id), academic_year_id: String(selectedVersion.academic_year_id), semester_id: String(selectedVersion.semester_id) } : { department_id: "", academic_year_id: "", semester_id: "" }); setAutoModal(true); }}
              disabled={busy}
              title="Build a class routine automatically into a new Draft"
            >
              Auto routine
            </button>
            <button
              className="module-button module-button-quiet"
              onClick={createDraft}
              disabled={!selectedVersion || busy}
              title="Copy the selected version into a new Draft"
            >
              + New Draft
            </button>
            <button
              className="module-button module-button-quiet"
              onClick={exportSelected}
              disabled={!selectedVersionId || loading}
              title="Download the classes, holidays and teacher workload as an Excel file"
            >
              Excel
            </button>
            <button
              className="module-button module-button-quiet"
              onClick={printSelected}
              disabled={!selectedVersionId || loading}
              title="Open a printable weekly routine; choose Save as PDF in the print dialog for a PDF"
            >
              Print / PDF
            </button>
            <button
              className="module-button module-button-primary"
              onClick={() => openForm(null)}
              disabled={!canEdit}
            >
              + Add schedule
            </button>
          </div>
        }
      />

      <section className="module-panel">
        <div className="module-toolbar">
          <div>
            <h3>Timetable version</h3>
            <p>Select a Draft to edit or a Published version to review</p>
          </div>
          <select
            className="module-search"
            value={selectedVersionId}
            onChange={e => {
              setSelectedVersionId(e.target.value);
              setNotice("");
              setPublishConflicts([]);
            }}
            disabled={versionLoading}
          >
            {versions.map(version => (
              <option key={version.id} value={String(version.id)}>
                {version.title || `Version ${version.version_number}`} · {version.status}
              </option>
            ))}
            <option value="legacy">Legacy timetable (unversioned)</option>
          </select>
        </div>

        {selectedVersion && (
          <div className="module-toolbar">
            <div>
              <strong>
                {selectedVersion.department_name} · {selectedVersion.year_name} · {selectedVersion.semester_name}
              </strong>
              <p>
                Version {selectedVersion.version_number} · <Status>{selectedVersion.status}</Status>
                {selectedVersion.published_at
                  ? ` · Published ${String(selectedVersion.published_at).slice(0, 10)}`
                  : ""}
              </p>
            </div>
            <div className="module-row-actions">
              {selectedVersion.status === "draft" && (
                <button
                  className="module-button module-button-primary"
                  onClick={publishVersion}
                  disabled={busy || items.length === 0}
                  title={items.length === 0 ? "Add timetable entries before publishing" : "Publish this Draft"}
                >
                  Publish
                </button>
              )}
              {selectedVersion.status !== "archived" && (
                <button
                  className="module-button module-button-quiet"
                  onClick={archiveVersion}
                  disabled={busy}
                >
                  Archive
                </button>
              )}
            </div>
          </div>
        )}

        {isLegacy && (
          <div className="module-notice">
            Legacy entries are not linked to a timetable version. New versioned schedules should be created inside a Draft.
          </div>
        )}

        {!canEdit && selectedVersion && (
          <div className="module-notice">
            This version is read-only. Create a new Draft to make changes.
          </div>
        )}
      </section>

      <div className="module-stats">
        <Stat label="Scheduled classes" value={items.length} note="Entries in selected version" />
        <Stat label="Teaching days" value={new Set(items.map(x => x.day_of_week)).size} note="Days with classes" />
        <Stat label="Assigned rooms" value={new Set(items.map(x => x.room).filter(Boolean)).size} note="Unique classrooms" />
      </div>

      <div className="module-tabs tt-view-tabs" role="tablist" aria-label="Timetable views">
        {[["schedule", "Weekly schedule"], ["workload", "Teacher workload"], ["holidays", "Holiday calendar"], ["requests", "Change requests"]].map(([key, label]) => (
          <button key={key} role="tab" aria-selected={view === key} className={view === key ? "active" : ""} onClick={() => setView(key)}>
            {label}{key === "requests" && pendingRequests > 0 && <span className="tt-tab-count">{pendingRequests}</span>}
          </button>
        ))}
      </div>

      {view === "workload" && <TeacherWorkloadPanel version={selectedVersion} refreshKey={items} />}
      {view === "holidays" && <HolidayCalendarPanel />}
      {view === "requests" && <ChangeRequestsPanel onChanged={() => { refreshEntries(); loadPendingCount(); }} />}

      {view === "schedule" && <section className="module-panel">
        <div className="module-toolbar">
          <div>
            <h3>Weekly schedule</h3>
            <p>{layout === "grid" && canEdit && !isLegacy
              ? "Drag a class to another day or time to move it. The same checks as Edit are run before it is saved."
              : "Review class sessions in the selected timetable version"}</p>
          </div>
          <div className="module-row-actions tt-toolbar-actions">
            <div className="module-tabs" role="group" aria-label="Layout">
              <button className={layout === "list" ? "active" : ""} onClick={() => chooseLayout("list")}>List</button>
              <button className={layout === "grid" ? "active" : ""} onClick={() => chooseLayout("grid")}>Grid</button>
            </div>
            {layout === "list" && (
              <select
                className="module-search"
                value={day}
                onChange={e => setDay(e.target.value)}
              >
                <option>All days</option>
                {days.map(d => <option key={d}>{d}</option>)}
              </select>
            )}
          </div>
        </div>

        {notice && <div className="module-notice">{notice}</div>}

        {autoReport && (autoReport.unplaced.length > 0 || autoReport.without_teacher.length > 0) && String(autoReport.version.id) === String(selectedVersionId) && (
          <div className="module-validation-list" role="status">
            {autoReport.unplaced.length > 0 && <>
              <strong>Not placed: add these by hand or change the limits, then publish</strong>
              <ul>
                {autoReport.unplaced.map((u, i) => (
                  <li key={i}><span>{u.course_code}{u.section_code ? ` · Section ${u.section_code}` : ""}{u.teacher ? ` · ${u.teacher}` : ""} · {u.hours} h</span>{u.reason}</li>
                ))}
              </ul>
            </>}
            {autoReport.without_teacher.length > 0 && <p className="module-field-hint">No teacher is assigned for: {autoReport.without_teacher.join(", ")}. These classes were placed without a teacher; assign one in Teacher Course Assignments and then Edit the class.</p>}
          </div>
        )}

        {publishConflicts.length > 0 && (
          <div className="module-validation-list" role="alert">
            <strong>Publishing blocked: resolve these conflicts</strong>
            <ul>
              {publishConflicts.map((conflict, index) => (
                <li key={index}>
                  <span>Timetable entry #{conflict.entry_id}</span>
                  {conflict.conflict_type === "section_capacity"
                    ? `Section capacity exceeded: ${conflict.enrolled_count} active students, capacity ${conflict.section_capacity}.`
                    : conflict.conflict_type === "room_capacity"
                    ? `Room ${conflict.room_code || ""} capacity exceeded: ${conflict.enrolled_count} active students, capacity ${conflict.room_capacity}.`
                    : conflict.conflict_type === "lab_room_compatibility"
                    ? "Laboratory session is assigned to a non-laboratory room."
                    : conflict.conflict_type === "lab_room_required"
                    ? "A laboratory room is required for this lab session."
                    : conflict.conflict_type === "teacher_workload"
                    ? `${conflict.teacher_name} would teach ${conflict.hours} hours a week; the limit is ${conflict.limit} hours. See Teacher workload.`
                    : conflict.error
                    ? conflict.error
                    : `Conflict: ${String(conflict.conflict_type || "validation error").replace(/_/g, " ")}.`}
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <div className="module-error">{error}</div>}

        {loading || versionLoading ? (
          <div className="module-loading">Loading timetable...</div>
        ) : layout === "grid" && items.length ? (
          <WeekGrid items={items} sections={sections} editable={canEdit && !isLegacy} busyId={movingId} onMove={moveEntry} />
        ) : filtered.length ? (
          <div className="module-table-wrap">
            <table className="module-table">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Time</th>
                  <th>Course</th>
                  <th>Teacher</th>
                  <th>Room</th>
                  <th>Session</th>
                  <th>Semester</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(item => (
                  <tr key={item.id}>
                    <td><strong>{item.day_of_week}</strong></td>
                    <td>{String(item.start_time).slice(0, 5)} – {String(item.end_time).slice(0, 5)}</td>
                    <td>
                      <strong>{item.course_name || "Unassigned course"}</strong>
                      <small>{item.course_code || "—"}</small>
                    </td>
                    <td>{item.teacher_name || "Unassigned"}</td>
                    <td>{item.room || "—"}</td>
                    <td>{(item.session_type || "lecture").replace(/^\w/, c => c.toUpperCase())}</td>
                    <td>{item.semester}</td>
                    <td>
                      <div className="module-row-actions">
                        <button disabled={!canEdit} onClick={() => openForm(item)}>Edit</button>
                        <button className="danger" disabled={!canEdit} onClick={() => remove(item.id)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No timetable entries"
            message={selectedVersion?.status === "draft"
              ? "Add classes to this Draft before publishing it."
              : "There are no timetable entries in this version."}
          />
        )}
      </section>}

      {modal && (
        <Modal
          title={editing ? "Edit schedule" : "Add schedule to Draft"}
          onClose={() => setModal(false)}
        >
          <form className="module-form" onSubmit={save}>
            <div className="module-form-grid">
              <Field label="Day">
                <select
                  value={form.day_of_week}
                  onChange={e => setForm({ ...form, day_of_week: e.target.value })}
                >
                  {days.map(d => <option key={d}>{d}</option>)}
                </select>
              </Field>

              {!editing && !isLegacy && (
                <div className="module-field tt-also-days">
                  <span>Also on (same class, time and room)</span>
                  <div>
                    {days.filter(d => d !== form.day_of_week).map(d => (
                      <label key={d}>
                        <input type="checkbox" checked={extraDays.includes(d)}
                          onChange={e => setExtraDays(e.target.checked ? [...extraDays, d] : extraDays.filter(x => x !== d))} />
                        {d.slice(0, 3)}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <Field label="Course">
                <select
                  value={form.course_id}
                  onChange={e => setForm({ ...form, course_id: e.target.value, teacher_id: "" })}
                >
                  <option value="">Select course</option>
                  {versionCourses.map(c => (
                    <option key={c.id} value={c.id}>{c.course_code} · {c.course_name}</option>
                  ))}
                </select>
              </Field>

              <Field label="Session type">
                <select
                  value={form.session_type || "lecture"}
                  onChange={e => setForm({ ...form, session_type: e.target.value })}
                >
                  <option value="lecture">Lecture</option>
                  <option value="lab">Laboratory</option>
                  <option value="tutorial">Tutorial</option>
                  <option value="exam">Exam</option>
                  <option value="other">Other</option>
                </select>
              </Field>

              <Field label="Start time">
                <input
                  type="time"
                  required
                  value={form.start_time}
                  onChange={e => setForm({ ...form, start_time: e.target.value })}
                />
              </Field>

              <Field label="End time">
                <input
                  type="time"
                  required
                  value={form.end_time}
                  onChange={e => setForm({ ...form, end_time: e.target.value })}
                />
              </Field>

              <Field label="Teacher">
                <select
                  value={form.teacher_id}
                  onChange={e => setForm({ ...form, teacher_id: e.target.value })}
                >
                  <option value="">{!selectedVersion || !form.course_id || courseTeachers.length ? "Select teacher" : "No teacher assigned to this course"}</option>
                  {courseTeachers.map(t => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </Field>

              <Field label="Section">
                <select
                  value={form.section_id || ""}
                  onChange={e => setForm({ ...form, section_id: e.target.value })}
                >
                  <option value="">No section linked</option>
                  {versionSections.map(section => (
                    <option key={section.id} value={section.id}>
                      {section.section_code} · {section.section_name} (capacity {section.capacity || "not set"})
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Room resource">
                <select
                  value={form.room_id || ""}
                  onChange={e => {
                    const selected = rooms.find(room => String(room.id) === e.target.value);
                    setForm({ ...form, room_id: e.target.value, room: selected ? selected.room_code : form.room });
                  }}
                >
                  <option value="">No room resource linked</option>
                  {rooms.filter(room => String(room.status).toLowerCase() === "active").map(room => (
                    <option key={room.id} value={room.id}>
                      {room.room_code} · {room.room_type} · capacity {room.capacity || "not set"}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Room (display name)">
                <input
                  maxLength="60"
                  value={form.room || ""}
                  onChange={e => setForm({ ...form, room: e.target.value })}
                  placeholder="e.g. Room 204"
                />
              </Field>

              <p className="module-field-hint">Lab sessions require an active room classified as Laboratory. Section and room capacities are checked by the server before saving and publishing.</p>

              <Field label="Semester">
                <input required value={form.semester} readOnly />
              </Field>

              <Field label="Academic year">
                <input required value={form.academic_year} readOnly />
              </Field>

              <Field label="Effective from (optional)">
                <input
                  type="date"
                  value={form.effective_from || ""}
                  onChange={e => setForm({ ...form, effective_from: e.target.value })}
                />
              </Field>

              <Field label="Effective until (optional)">
                <input
                  type="date"
                  min={form.effective_from || undefined}
                  value={form.effective_until || ""}
                  onChange={e => setForm({ ...form, effective_until: e.target.value })}
                />
              </Field>
            </div>

            <FormActions
              onCancel={() => setModal(false)}
              busy={busy}
              label={editing ? "Update schedule" : extraDays.filter(d => d !== form.day_of_week).length ? `Add on ${extraDays.filter(d => d !== form.day_of_week).length + 1} days` : "Add to Draft"}
            />
          </form>
        </Modal>
      )}

      {autoModal && (
        <Modal title="Automatic routine" onClose={() => setAutoModal(false)}>
          <form className="module-form" onSubmit={generateRoutine}>
            <div className="module-form-grid">
              <Field label="Department">
                <select required value={autoScope.department_id}
                  onChange={e => setAutoScope({ ...autoScope, department_id: e.target.value, semester_id: "" })}>
                  <option value="">Select department</option>
                  {scopeOptions.departments.map(d => <option key={d.id} value={d.id}>{d.department_code} · {d.department_name}</option>)}
                </select>
              </Field>
              <Field label="Academic year">
                <select required value={autoScope.academic_year_id}
                  onChange={e => setAutoScope({ ...autoScope, academic_year_id: e.target.value })}>
                  <option value="">Select academic year</option>
                  {scopeOptions.years.map(y => <option key={y.id} value={y.id}>{y.year_name}</option>)}
                </select>
              </Field>
              <Field label="Semester">
                <select required value={autoScope.semester_id} disabled={!autoScope.department_id}
                  onChange={e => setAutoScope({ ...autoScope, semester_id: e.target.value })}>
                  <option value="">{autoScope.department_id ? "Select semester" : "Select department first"}</option>
                  {scopeOptions.semesters.filter(s => String(s.department_id) === String(autoScope.department_id))
                    .map(s => <option key={s.id} value={s.id}>{s.semester_name}</option>)}
                </select>
              </Field>
            </div>
            <ul className="tt-rules">
              <li>Sunday to Thursday, one-hour classes from 08:00 to 15:00, lunch 13:00–14:00.</li>
              <li>A theory course meets once per credit each week, on different days (3 credits = 3 classes).</li>
              <li>A lab (under 2 credits, or "Lab" in its name) meets once a week for 3 hours in a laboratory.</li>
              <li>Every section of the semester gets its routine; teachers come from Teacher Course Assignments.</li>
              <li>Teachers', rooms' and sections' other classes, teacher availability and weekly limits are respected.</li>
              <li>The routine is saved as a new Draft. Nothing published is changed.</li>
            </ul>
            <FormActions onCancel={() => setAutoModal(false)} busy={busy} label="Build routine" />
          </form>
        </Modal>
      )}

      {scopeModal && (
        <Modal title="New timetable" onClose={() => { setScopeModal(false); setCopyFromId(""); }}>
          <form className="module-form" onSubmit={createScopeDraft}>
            <div className="module-form-grid">
              <Field label="Department">
                <select required value={scope.department_id}
                  onChange={e => setScope({ ...scope, department_id: e.target.value, semester_id: "" })}>
                  <option value="">Select department</option>
                  {scopeOptions.departments.map(d => (
                    <option key={d.id} value={d.id}>{d.department_code} · {d.department_name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Academic year">
                <select required value={scope.academic_year_id}
                  onChange={e => setScope({ ...scope, academic_year_id: e.target.value })}>
                  <option value="">Select academic year</option>
                  {scopeOptions.years.map(y => <option key={y.id} value={y.id}>{y.year_name}</option>)}
                </select>
              </Field>
              <Field label="Semester">
                <select required value={scope.semester_id} disabled={!scope.department_id}
                  onChange={e => setScope({ ...scope, semester_id: e.target.value })}>
                  <option value="">{scope.department_id ? "Select semester" : "Select department first"}</option>
                  {scopeOptions.semesters
                    .filter(s => String(s.department_id) === String(scope.department_id))
                    .map(s => <option key={s.id} value={s.id}>{s.semester_name}</option>)}
                </select>
              </Field>
              <Field label="Copy classes from (optional)">
                <select value={copyFromId} disabled={!scope.semester_id}
                  onChange={e => setCopyFromId(e.target.value)}>
                  <option value="">{scope.semester_id ? "Start empty" : "Select semester first"}</option>
                  {versions
                    .filter(v => String(v.department_id) === String(scope.department_id) && String(v.semester_id) === String(scope.semester_id))
                    .map(v => <option key={v.id} value={v.id}>{v.year_name} · version {v.version_number} · {v.status}</option>)}
                </select>
              </Field>
            </div>
            {copyFromId && String(versions.find(v => String(v.id) === String(copyFromId))?.academic_year_id) !== String(scope.academic_year_id) && (
              <p className="module-field-hint">
                Classes keep their day, time, course, room and session type. Dates are dropped, sections are matched by code in the new year, and a teacher stays only if assigned to the course in the new year. Check the copied classes before publishing.
              </p>
            )}
            <FormActions onCancel={() => { setScopeModal(false); setCopyFromId(""); }} busy={busy} label={copyFromId ? "Create Draft with copy" : "Create Draft"} />
          </form>
        </Modal>
      )}
    </div>
  );
}
export function MessagesPage() {
  const EMPTY={recipient_role:"all_students",recipient_user_id:"",subject:"",body:""};
  const {items,loading,error,refresh}=useResource("/messages");
  const [compose,setCompose]=useState(false); const [form,setForm]=useState(EMPTY); const [busy,setBusy]=useState(false); const [notice,setNotice]=useState(""); const [tab,setTab]=useState("All messages");
  const [people,setPeople]=useState([]); const [replyTo,setReplyTo]=useState(null); const [replyText,setReplyText]=useState("");
  const single=form.recipient_role==="student"||form.recipient_role==="teacher";
  useEffect(()=>{if(!single){setPeople([]);return;}let active=true;fetch(`${API_BASE}/messages/recipients?role=${form.recipient_role}`,{headers:headers()}).then(r=>r.json().then(d=>{if(!r.ok)throw new Error(d.error||"Could not load recipients.");return d;})).then(d=>{if(active)setPeople(Array.isArray(d)?d:[]);}).catch(e=>{if(active)setNotice(e.message);});return()=>{active=false;};},[form.recipient_role,single]);
  const filtered=items.filter(m=>tab==="All messages"||(tab==="Unread"&&!m.is_read&&!m.is_sent)||(tab==="Sent"&&m.is_sent));
  async function send(e){e.preventDefault();setBusy(true);setNotice("");try{const payload={recipient_role:form.recipient_role,subject:form.subject,body:form.body};if(single)payload.recipient_user_id=Number(form.recipient_user_id);const r=await fetch(`${API_BASE}/messages`,{method:"POST",headers:headers(),body:JSON.stringify(payload)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not send message.");setCompose(false);setForm(EMPTY);await refresh();setNotice(`Message sent to ${d.recipient_count} recipient${d.recipient_count===1?"":"s"}.`);}catch(e){setNotice(e.message);}finally{setBusy(false);}}
  async function sendReply(e){e.preventDefault();if(!replyTo)return;setBusy(true);setNotice("");try{const r=await fetch(`${API_BASE}/messages/${replyTo.id}/reply`,{method:"POST",headers:headers(),body:JSON.stringify({body:replyText})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not send the reply.");setReplyTo(null);setReplyText("");await refresh();setNotice("Reply sent.");}catch(e){setNotice(e.message);}finally{setBusy(false);}}
  async function markRead(message){if(message.is_read||message.is_sent)return;try{await fetch(`${API_BASE}/messages/${message.id}/read`,{method:"PUT",headers:headers()});refresh();}catch{}}
  async function remove(id){if(!window.confirm("Withdraw this message? This is only possible while it is unread."))return;try{const r=await fetch(`${API_BASE}/messages/${id}`,{method:"DELETE",headers:headers()});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not delete message.");refresh();}catch(e){setNotice(e.message);}}
  return <div className="module-page"><PageIntro eyebrow="COMMUNICATION" title="Messages" description="Send college updates and keep important communication in one place." action={<button className="module-button module-button-primary" onClick={()=>setCompose(true)}>＋ Compose message</button>}/><div className="module-stats"><Stat label="Total messages" value={items.length} note="Stored in your message centre"/><Stat label="Unread" value={items.filter(m=>!m.is_read&&!m.is_sent).length} note="Awaiting review"/><Stat label="Sent today" value={items.filter(m=>m.is_sent&&String(m.created_at).slice(0,10)===new Date().toISOString().slice(0,10)).length} note="Messages created today"/></div><section className="module-panel"><div className="module-toolbar"><div><h3>Message centre</h3><p>Review announcements and recent communication</p></div><div className="module-tabs">{["All messages","Unread","Sent"].map(t=><button key={t} className={tab===t?"active":""} onClick={()=>setTab(t)}>{t}</button>)}</div></div>{notice&&<div className="module-notice">{notice}</div>}{error&&<div className="module-error">{error}</div>}{loading?<div className="module-loading">Loading messages…</div>:filtered.length?<div className="module-message-list">{filtered.map(m=><article key={m.id} className={`module-message ${!m.is_read&&!m.is_sent?"unread":""}`} onClick={()=>markRead(m)}><div className="module-message-avatar">{((m.is_sent?m.recipient_email:m.sender_email)||"A").slice(0,1).toUpperCase()}</div><div className="module-message-content"><div className="module-message-top"><strong>{m.subject}</strong><time>{new Date(m.created_at).toLocaleString()}</time></div><p>{m.body}</p><small>{m.is_sent?`To ${m.recipient_email||"a deleted account"} · Sent · ${m.is_read?"Read":"Unread"}`:`From ${m.sender_name||m.sender_email||"College administration"} · Received`}</small></div>{m.is_sent?(!m.is_read&&<button className="module-text-button danger" onClick={e=>{e.stopPropagation();remove(m.id);}}>Withdraw</button>):<button className="module-text-button" onClick={e=>{e.stopPropagation();markRead(m);setReplyTo(m);setReplyText("");}}>Reply</button>}</article>)}</div>:<EmptyState title="Nothing in this view" message="Messages will appear here when they are sent or received."/>}</section>
    {compose&&<Modal title="Compose message" onClose={()=>setCompose(false)}><form className="module-form" onSubmit={send}><Field label="Send to"><select value={form.recipient_role} onChange={e=>setForm({...form,recipient_role:e.target.value,recipient_user_id:""})}><option value="all_students">All students</option><option value="staff">All teachers</option><option value="student">One student</option><option value="teacher">One teacher</option></select></Field>{single&&<Field label={form.recipient_role==="student"?"Student":"Teacher"}><select required value={form.recipient_user_id} onChange={e=>setForm({...form,recipient_user_id:e.target.value})}><option value="">Choose…</option>{people.map(p=><option key={p.userId} value={p.userId}>{p.name} ({p.code})</option>)}</select></Field>}<Field label="Subject"><input required maxLength="180" value={form.subject} onChange={e=>setForm({...form,subject:e.target.value})} placeholder="Write a clear subject"/></Field><Field label="Message"><textarea required maxLength="10000" rows="6" value={form.body} onChange={e=>setForm({...form,body:e.target.value})} placeholder="Write your message…"/></Field><FormActions onCancel={()=>setCompose(false)} busy={busy} label="Send message"/></form></Modal>}
    {replyTo&&<Modal title={`Reply to ${replyTo.sender_email||"sender"}`} onClose={()=>setReplyTo(null)}><form className="module-form" onSubmit={sendReply}><p>Re: {replyTo.subject}</p><Field label="Reply"><textarea required maxLength="10000" rows="6" value={replyText} onChange={e=>setReplyText(e.target.value)}/></Field><FormActions onCancel={()=>setReplyTo(null)} busy={busy} label="Send reply"/></form></Modal>}
  </div>;
}

export function SettingsPage({ user, onLogout }) {
  const [form,setForm]=useState({currentPassword:"",newPassword:"",confirmPassword:""}); const [busy,setBusy]=useState(false); const [notice,setNotice]=useState(""); const [isError,setIsError]=useState(false);
  async function changePassword(e){e.preventDefault();setNotice("");setIsError(false);if(form.newPassword!==form.confirmPassword){setNotice("New passwords do not match.");setIsError(true);return;}setBusy(true);try{const r=await fetch(`${API_BASE}/change-password`,{method:"PUT",headers:headers(),body:JSON.stringify({currentPassword:form.currentPassword,newPassword:form.newPassword})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not update password.");setNotice("Your password has been updated.");setForm({currentPassword:"",newPassword:"",confirmPassword:""});}catch(e){setNotice(e.message);setIsError(true);}finally{setBusy(false);}}
  return <div className="module-page"><PageIntro eyebrow="PREFERENCES & SECURITY" title="Settings" description="Manage your administrator account and keep your access secure."/><section className="module-panel settings-panel"><div className="settings-section"><div><h3>Administrator profile</h3><p>Account information currently associated with this session.</p></div><div className="settings-profile"><div className="settings-avatar">{(user?.email||"A").slice(0,1).toUpperCase()}</div><div><strong>{user?.email||"Administrator"}</strong><span>{user?.role||"Staff"} account</span></div></div></div><div className="settings-section"><div><h3>Change password</h3><p>Use a unique password with at least 8 characters.</p></div><form className="settings-password-form" onSubmit={changePassword}><Field label="Current password"><input type="password" autoComplete="current-password" required value={form.currentPassword} onChange={e=>setForm({...form,currentPassword:e.target.value})}/></Field><Field label="New password"><input type="password" autoComplete="new-password" minLength="8" required value={form.newPassword} onChange={e=>setForm({...form,newPassword:e.target.value})}/></Field><Field label="Confirm new password"><input type="password" autoComplete="new-password" minLength="8" required value={form.confirmPassword} onChange={e=>setForm({...form,confirmPassword:e.target.value})}/></Field>{notice&&<div className={isError?"module-error":"module-notice"}>{notice}</div>}<button className="module-button module-button-primary" disabled={busy}>{busy?"Updating…":"Update password"}</button></form></div><div className="settings-section settings-danger-zone"><div><h3>Session</h3><p>Sign out of this administrator session on this device.</p></div><button className="module-button module-button-danger" onClick={onLogout}>Log out</button></div></section></div>;
}
