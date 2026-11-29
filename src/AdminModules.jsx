import React, { useCallback, useEffect, useMemo, useState } from "react";
import "./AdminModules.css";
import { API_BASE } from "./services/apiConfig";
import ExamSchedulePanel from "./ExamSchedulePanel";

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

      const response = await fetch(
        `${API_BASE}/timetable${editing ? `/${editing.id}` : ""}`,
        {
          method: editing ? "PUT" : "POST",
          headers: headers(),
          body: JSON.stringify(payload)
        }
      );

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save timetable entry.");

      setModal(false);
      await refreshEntries();
      setNotice(editing ? "Timetable entry updated." : "Timetable entry added to this Draft.");
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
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
      setNotice("New timetable Draft created.");
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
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
      setNotice("Timetable version published successfully.");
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
              onClick={createDraft}
              disabled={!selectedVersion || busy}
              title="Copy the selected version into a new Draft"
            >
              + New Draft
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

      <section className="module-panel">
        <div className="module-toolbar">
          <div>
            <h3>Weekly schedule</h3>
            <p>Review class sessions in the selected timetable version</p>
          </div>
          <select
            className="module-search"
            value={day}
            onChange={e => setDay(e.target.value)}
          >
            <option>All days</option>
            {days.map(d => <option key={d}>{d}</option>)}
          </select>
        </div>

        {notice && <div className="module-notice">{notice}</div>}

        {publishConflicts.length > 0 && (
          <div className="module-validation-list" role="alert">
            <strong>Publishing blocked ? resolve these conflicts:</strong>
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
                    : `Conflict: ${String(conflict.conflict_type || "validation error").replace(/_/g, " ")}.`}
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <div className="module-error">{error}</div>}

        {loading || versionLoading ? (
          <div className="module-loading">Loading timetable...</div>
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
      </section>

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
              label={editing ? "Update schedule" : "Add to Draft"}
            />
          </form>
        </Modal>
      )}

      {scopeModal && (
        <Modal title="New timetable" onClose={() => setScopeModal(false)}>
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
            </div>
            <FormActions onCancel={() => setScopeModal(false)} busy={busy} label="Create Draft" />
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
