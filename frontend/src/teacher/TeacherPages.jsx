// Teacher portal pages on the shared portal kit: dashboard, my courses, assignments and grading,
// course materials, course announcements, student performance and password.
import { useEffect, useMemo, useState } from "react";
import { Icon } from "../portal/icons";
import {
  Alert, Avatar, Badge, BarList, Card, ColumnChart, EmptyState, ErrorNote, Field, FilePicker, Modal, PageHeader,
  Progress, SearchInput, Skeleton, StatCard, apiCall, downloadFile, dueText, fileSize, fmtDate, fmtDateTime,
  greeting, hhmm, minutesOf, nowMinutes, timeAgo, todayName, useApi, useToast,
} from "../portal/ui";

const DAY_ORDER = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

function useOfferings() {
  return useApi("/teacher/offerings");
}

function OfferingSelect({ offerings, value, onChange, allowAll = false }) {
  return (
    <select className="ps-select" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Course">
      {allowAll && <option value="">All my courses</option>}
      {offerings.map((o) => <option key={o.id} value={o.id}>{o.courseCode} · {o.courseName}{o.sectionCode ? ` (Section ${o.sectionCode})` : ""}</option>)}
    </select>
  );
}

// Keeps a chosen course across reloads; falls back to the first course.
function useChosenOffering(offerings, allowAll = false) {
  const [value, setValue] = useState("");
  useEffect(() => {
    if (!offerings.length) return;
    if (value && offerings.some((o) => String(o.id) === String(value))) return;
    if (!allowAll || value) setValue(String(offerings[0].id));
  }, [offerings, value, allowAll]);
  return [value, setValue];
}

/* =========================== Dashboard =========================== */

export function TeacherDashboard({ profile, dash, timetable = [], students = [], loading, go, onRefresh }) {
  const offerings = useOfferings();
  const assignments = useApi("/teacher/assignments");
  const list = offerings.data || [];
  const toGrade = list.reduce((s, o) => s + o.toGrade, 0);
  const open = (assignments.data || []).filter((a) => a.status === "Published" && new Date(a.dueAt.replace(" ", "T")) > new Date());
  const summary = dash?.summary || {};
  const today = dash?.todayClasses || [];
  const now = nowMinutes();

  const weekly = DAY_ORDER.map((day) => {
    const hours = timetable.filter((t) => t.day_of_week === day).reduce((s, t) => s + (minutesOf(t.end_time) - minutesOf(t.start_time)) / 60, 0);
    return { label: day.slice(0, 3), value: Math.round(hours * 10) / 10, color: day === todayName() ? "var(--ps-gold)" : "var(--ps-c1)" };
  }).filter((d) => d.value > 0 || ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"].includes(DAY_ORDER.find((x) => x.startsWith(d.label))));
  const weeklyHours = weekly.reduce((s, d) => s + d.value, 0);

  return (
    <>
      <section className="ps-hero">
        <div style={{ position: "relative", zIndex: 1 }}>
          <span className="ps-hero-kicker"><Icon name="sparkle" size={14} />{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</span>
          <h1>{greeting()}, {profile.name || "Teacher"}</h1>
          <p>
            {dash?.holidayToday ? `Today is a holiday (${dash.holidayToday.title}). No classes or attendance today.` : today.length ? `You teach ${today.length} class${today.length === 1 ? "" : "es"} today.` : "No classes on your routine today."}
            {toGrade ? ` ${toGrade} submission${toGrade === 1 ? " is" : "s are"} waiting for a grade.` : ""}
          </p>
          <div className="ps-hero-meta">
            {profile.teacherId && <span className="ps-hero-chip"><Icon name="idcard" size={14} />{profile.teacherId || profile.teacher_id}</span>}
            {profile.designation && <span className="ps-hero-chip"><Icon name="award" size={14} />{profile.designation}</span>}
            {profile.department && <span className="ps-hero-chip"><Icon name="graduation" size={14} />{profile.department}</span>}
          </div>
        </div>
        <div className="ps-hero-side">
          <button type="button" className="ps-btn is-ghost" onClick={onRefresh} disabled={loading} style={{ background: "rgba(255,255,255,.1)", color: "#fff", borderColor: "rgba(255,255,255,.2)" }}>
            <Icon name="refresh" size={16} />{loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </section>

      <div className="ps-stats">
        <StatCard loading={loading} icon="courses" tone="leaf" label="My courses" value={summary.assignedCourses ?? list.length} hint={`${summary.assignedSections ?? 0} section(s)`} onClick={() => go("courses")} />
        <StatCard loading={loading} icon="users" tone="blue" label="Students" value={students.length} hint="Across all courses" onClick={() => go("students")} />
        <StatCard loading={loading} icon="checkCircle" tone={summary.attendanceTasks ? "gold" : "leaf"} label="Attendance to take" value={summary.attendanceTasks ?? 0} hint={`${summary.todayClasses ?? 0} classes today`} onClick={() => go("attendance")} />
        <StatCard loading={offerings.loading} icon="assignment" tone={toGrade ? "violet" : "leaf"} label="To grade" value={toGrade} hint={`${open.length} assignment(s) open`} onClick={() => go("assignments")} />
        <StatCard loading={loading} icon="exam" tone={summary.examinationTasks ? "red" : "leaf"} label="Exam tasks" value={summary.examinationTasks ?? 0} hint="Marks to enter or submit" onClick={() => go("marks")} />
      </div>

      <div className="ps-grid-main">
        <div className="ps-stack">
          <Card title="Today's classes" subtitle="From your published routine" icon="clock"
            action={<button type="button" className="ps-btn is-ghost is-sm" onClick={() => go("attendance")}><Icon name="checkCircle" size={15} />Take attendance</button>}>
            {loading ? <Skeleton rows={3} /> : dash?.holidayToday ? (
              <EmptyState icon="sun" title={`Holiday: ${dash.holidayToday.title}`}>No classes are held and no attendance is taken today.</EmptyState>
            ) : today.length ? (
              <ul className="ps-list">
                {today.map((c) => {
                  const live = now >= minutesOf(c.startTime) && now < minutesOf(c.endTime);
                  return (
                    <li key={c.id}>
                      <span className={`ps-time-chip ${live ? "is-now" : ""}`}><strong>{hhmm(c.startTime)}</strong><small>{hhmm(c.endTime)}</small></span>
                      <div className="ps-list-main"><strong>{c.courseCode} · {c.courseName}</strong><span>Section {c.sectionCode || "—"} · {c.room || "Room not set"}</span></div>
                      {c.attendancePending ? <Badge tone="warn" dot>Attendance pending</Badge> : <Badge tone="good" dot>Marked</Badge>}
                    </li>
                  );
                })}
              </ul>
            ) : <EmptyState icon="calendar" title="No classes today">Enjoy the time for preparation and grading.</EmptyState>}
          </Card>

          <div className="ps-grid-2">
            <Card title="Weekly teaching load" subtitle={`${weeklyHours} hours per week`} icon="chart">
              {timetable.length ? <ColumnChart height={170} data={weekly} valueLabel=" h" /> : <EmptyState icon="calendar" title="No routine yet" />}
            </Card>
            <Card title="Grading queue" subtitle="Submissions waiting for marks" icon="assignment"
              action={<button type="button" className="ps-linkish" onClick={() => go("assignments")}>Open</button>}>
              {offerings.loading ? <Skeleton rows={3} /> : list.length ? (
                <BarList max={Math.max(1, ...list.map((o) => o.toGrade))} unit="" items={list.map((o) => ({ label: `${o.courseCode}${o.sectionCode ? ` · ${o.sectionCode}` : ""}`, value: o.toGrade, color: "linear-gradient(90deg, var(--ps-violet), #a487ee)" }))} />
              ) : <EmptyState icon="assignment" title="No courses" />}
            </Card>
          </div>

          <Card title="My courses" icon="courses" action={<button type="button" className="ps-linkish" onClick={() => go("courses")}>View all</button>} pad={false}>
            <div className="ps-table-wrap">
              <table className="ps-table">
                <thead><tr><th>Course</th><th>Section</th><th className="is-num">Students</th><th className="is-num">Assignments</th><th className="is-num">Materials</th><th /></tr></thead>
                <tbody>
                  {list.map((o) => (
                    <tr key={o.id}>
                      <td><strong>{o.courseCode}</strong> · {o.courseName}</td>
                      <td>{o.sectionCode || "—"}</td>
                      <td className="is-num">{o.students}</td>
                      <td className="is-num">{o.assignments}</td>
                      <td className="is-num">{o.materials}</td>
                      <td className="is-num"><button type="button" className="ps-btn is-ghost is-sm" onClick={() => go("performance")}>Performance</button></td>
                    </tr>
                  ))}
                  {!list.length && <tr><td colSpan={6}><EmptyState icon="courses" title={offerings.loading ? "Loading…" : "No courses assigned yet"} /></td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div className="ps-stack">
          <Card title="Examination tasks" icon="exam" action={<button type="button" className="ps-linkish" onClick={() => go("marks")}>Exam marks</button>}>
            {loading ? <Skeleton rows={3} /> : dash?.examinationTasks?.length ? (
              <ul className="ps-list">
                {dash.examinationTasks.slice(0, 5).map((t) => (
                  <li key={t.examCourseId}>
                    <span className="ps-item-icon is-red" style={{ width: 36, height: 36 }}><Icon name="exam" size={17} /></span>
                    <div className="ps-list-main"><strong>{t.courseCode} · {t.examType || t.examName}</strong><span>{t.examName}{t.startDate ? ` · ${fmtDate(t.startDate)}` : ""}</span></div>
                    <Badge tone={t.resultStatus === "Returned" ? "bad" : t.resultStatus === "Submitted" ? "info" : "warn"}>{t.resultStatus === "Submitted" ? "Awaiting approval" : t.resultStatus === "Returned" ? "Returned" : "Not submitted"}</Badge>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon="checkCircle" title="No exam tasks">All results are submitted.</EmptyState>}
          </Card>

          <Card title="Open assignments" icon="assignment" action={<button type="button" className="ps-linkish" onClick={() => go("assignments")}>Manage</button>}>
            {assignments.loading ? <Skeleton rows={3} /> : open.length ? (
              <ul className="ps-list">
                {open.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    <div className="ps-list-main"><strong>{a.title}</strong><span>{a.courseCode} · {a.submissions}/{a.students} submitted</span></div>
                    <Badge tone="info">{dueText(a.dueAt)}</Badge>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon="assignment" title="No open assignments" action={<button type="button" className="ps-btn is-sm" onClick={() => go("assignments")}><Icon name="plus" size={15} />Create one</button>} />}
          </Card>

          <Card title="Recent notifications" icon="bell" action={<button type="button" className="ps-linkish" onClick={() => go("notices")}>View all</button>}>
            {loading ? <Skeleton rows={3} /> : dash?.notifications?.length ? (
              <ul className="ps-list">
                {dash.notifications.slice(0, 4).map((n) => (
                  <li key={n.id}>
                    <div className="ps-list-main"><strong>{n.title}</strong><span>{n.message}</span></div>
                    {!n.isRead && <Badge tone="good" dot>New</Badge>}
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon="bell" title="No notifications" />}
          </Card>
        </div>
      </div>
    </>
  );
}

/* =========================== My courses =========================== */

export function TeacherCoursesPage({ go }) {
  const { data, loading, error, reload } = useOfferings();
  const [roster, setRoster] = useState(null);
  const list = data || [];
  return (
    <>
      <PageHeader icon="courses" title="My courses" subtitle="Course offerings assigned to you this academic year" />
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      {loading ? <Skeleton rows={4} height={30} /> : list.length ? (
        <div className="ps-course-grid">
          {list.map((o, i) => (
            <article className="ps-course" key={o.id}>
              <div className={`ps-course-band band-${i % 6}`}>
                <strong>{o.courseCode}</strong>
                <small>{o.credits} credits · Section {o.sectionCode || "—"} · {o.semester || ""}</small>
              </div>
              <div className="ps-course-body">
                <h3>{o.courseName}</h3>
                <div className="ps-course-meta">
                  <span>Students<strong>{o.students}</strong></span>
                  <span>Tasks<strong>{o.assignments}</strong></span>
                  <span>To grade<strong style={{ color: o.toGrade ? "var(--ps-violet)" : undefined }}>{o.toGrade}</strong></span>
                </div>
                <div className="ps-row">
                  <button type="button" className="ps-btn is-soft is-sm" onClick={() => setRoster(o)}><Icon name="users" size={15} />Students</button>
                  <button type="button" className="ps-btn is-ghost is-sm" onClick={() => go("materials")}><Icon name="folder" size={15} />Materials</button>
                  <button type="button" className="ps-btn is-ghost is-sm" onClick={() => go("performance")}><Icon name="chart" size={15} />Performance</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : <Card><EmptyState icon="courses" title="No courses assigned yet">The administration assigns courses to you; they appear here.</EmptyState></Card>}
      <RosterModal offering={roster} onClose={() => setRoster(null)} />
    </>
  );
}

function RosterModal({ offering, onClose }) {
  const { data, loading } = useApi(offering ? `/teacher/offerings/${offering.id}/students` : null);
  const [query, setQuery] = useState("");
  if (!offering) return null;
  const rows = (data || []).filter((s) => !query || `${s.name} ${s.studentId} ${s.email}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <Modal open wide title={`${offering.courseCode} · Section ${offering.sectionCode || "—"} · ${offering.students} students`} onClose={onClose}>
      <div className="ps-row" style={{ marginBottom: 12 }}><SearchInput value={query} onChange={setQuery} placeholder="Search students" /></div>
      {loading ? <Skeleton rows={5} /> : (
        <div className="ps-table-wrap">
          <table className="ps-table">
            <thead><tr><th>Student</th><th>Student ID</th><th>Email</th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.studentId}>
                  <td><div className="ps-cell-person"><Avatar name={s.name} size={32} /><strong>{s.name}</strong></div></td>
                  <td>{s.studentId}</td>
                  <td><a href={`mailto:${s.email}`}>{s.email}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

/* =========================== Assignments =========================== */

const EMPTY_FORM = { title: "", instructions: "", maxMarks: "10", dueAt: "", allowLate: false, allowResubmit: true, status: "Published" };

export function TeacherAssignmentsPage() {
  const offerings = useOfferings();
  const list = offerings.data || [];
  const [course, setCourse] = useState("");
  const { data, loading, error, reload } = useApi(course ? `/teacher/offerings/${course}/assignments` : "/teacher/assignments");
  const [editing, setEditing] = useState(null); // {mode:'create'|'edit', assignment}
  const [grading, setGrading] = useState(null);
  const notify = useToast();
  const rows = data || [];

  async function remove(a) {
    if (!window.confirm(`Remove "${a.title}"? Students will no longer see it.`)) return;
    try {
      await apiCall(`/teacher/assignments/${a.id}`, { method: "DELETE" });
      notify("Assignment removed");
      reload();
      offerings.reload();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  return (
    <>
      <PageHeader icon="assignment" title="Assignments" subtitle="Create assignments, collect submissions and grade them with feedback"
        actions={<button type="button" className="ps-btn" disabled={!list.length} onClick={() => setEditing({ mode: "create" })}><Icon name="plus" size={16} />New assignment</button>} />
      <div className="ps-stats">
        <StatCard loading={loading} icon="assignment" tone="blue" label="Assignments" value={rows.length} />
        <StatCard loading={loading} icon="send" tone="violet" label="Submissions" value={rows.reduce((s, a) => s + a.submissions, 0)} />
        <StatCard loading={loading} icon="clock" tone="gold" label="To grade" value={rows.reduce((s, a) => s + a.submissions - a.graded, 0)} />
        <StatCard loading={loading} icon="award" tone="leaf" label="Graded" value={rows.reduce((s, a) => s + a.graded, 0)} />
      </div>
      <div className="ps-row" style={{ marginBottom: 16 }}>
        <OfferingSelect offerings={list} value={course} onChange={setCourse} allowAll />
      </div>
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      {loading ? <Skeleton rows={4} height={60} /> : rows.length ? (
        <div className="ps-items">
          {rows.map((a) => {
            const past = new Date(a.dueAt.replace(" ", "T")) < new Date();
            return (
              <article className="ps-item" key={a.id}>
                <span className={`ps-item-icon ${a.status === "Draft" ? "is-gold" : past ? "" : "is-blue"}`}><Icon name="assignment" size={20} /></span>
                <div className="ps-item-main">
                  <div className="ps-item-top">
                    <div>
                      <div className="ps-item-title">{a.title}</div>
                      <div className="ps-item-sub">{a.courseCode} · {a.courseName}{a.sectionCode ? ` · Section ${a.sectionCode}` : ""}</div>
                    </div>
                    <div className="ps-row">
                      <Badge tone={a.status === "Draft" ? "warn" : a.status === "Closed" ? "neutral" : past ? "neutral" : "info"} dot>{a.status === "Published" ? (past ? "Deadline passed" : "Open") : a.status}</Badge>
                    </div>
                  </div>
                  <div className="ps-item-foot">
                    <span className="ps-meta"><Icon name="calendar" size={14} />Due {fmtDateTime(a.dueAt)}{!past && ` · ${dueText(a.dueAt)}`}</span>
                    <span className="ps-meta"><Icon name="award" size={14} />{a.maxMarks} marks</span>
                    {a.allowLate && <span className="ps-meta">Late accepted</span>}
                    {a.attachmentName && <span className="ps-meta"><Icon name="file" size={14} />{a.attachmentName}</span>}
                  </div>
                  <div className="ps-row" style={{ marginTop: 12 }}>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <div className="ps-row" style={{ justifyContent: "space-between", fontSize: 12.5, color: "var(--ps-muted)", marginBottom: 4 }}>
                        <span>{a.submissions} of {a.students} submitted</span><span>{a.graded} graded</span>
                      </div>
                      <Progress value={a.submissions} max={a.students || 1} />
                    </div>
                    <button type="button" className="ps-btn is-sm" onClick={() => setGrading(a)}><Icon name="checkCircle" size={15} />Submissions</button>
                    <button type="button" className="ps-btn is-ghost is-sm" onClick={() => setEditing({ mode: "edit", assignment: a })}><Icon name="edit" size={15} />Edit</button>
                    <button type="button" className="ps-icon-btn" aria-label={`Remove ${a.title}`} onClick={() => remove(a)}><Icon name="trash" size={17} /></button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : <Card><EmptyState icon="assignment" title="No assignments yet" action={list.length > 0 && <button type="button" className="ps-btn" onClick={() => setEditing({ mode: "create" })}><Icon name="plus" size={16} />Create the first one</button>}>Assignments you create are shown to every student of the course.</EmptyState></Card>}
      <AssignmentForm state={editing} offerings={list} defaultCourse={course} onClose={() => setEditing(null)} onSaved={(msg) => { setEditing(null); notify(msg); reload(); offerings.reload(); }} />
      <GradingModal assignment={grading} onClose={() => { setGrading(null); reload(); offerings.reload(); }} />
    </>
  );
}

function defaultDue() {
  const d = new Date(Date.now() + 7 * 86400000);
  d.setHours(23, 59, 0, 0);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function AssignmentForm({ state, offerings, defaultCourse, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [course, setCourse] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!state) return;
    setError("");
    setFile(null);
    if (state.mode === "edit") {
      const a = state.assignment;
      setForm({ title: a.title, instructions: a.instructions, maxMarks: String(a.maxMarks), dueAt: a.dueAt.replace(" ", "T"), allowLate: a.allowLate, allowResubmit: a.allowResubmit, status: a.status });
      setCourse(String(a.offeringId));
    } else {
      setForm({ ...EMPTY_FORM, dueAt: defaultDue() });
      setCourse(defaultCourse || String(offerings[0]?.id || ""));
    }
  }, [state, defaultCourse, offerings]);
  if (!state) return null;
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const body = new FormData();
    Object.entries(form).forEach(([k, v]) => body.append(k, String(v)));
    if (file) body.append("file", file);
    try {
      if (state.mode === "edit") {
        await apiCall(`/teacher/assignments/${state.assignment.id}`, { method: "PUT", body });
        onSaved("Assignment updated");
      } else {
        await apiCall(`/teacher/offerings/${course}/assignments`, { method: "POST", body });
        onSaved(form.status === "Published" ? "Assignment published and students notified" : "Draft saved");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open wide title={state.mode === "edit" ? "Edit assignment" : "New assignment"} onClose={onClose}
      footer={<><button type="button" className="ps-btn is-ghost" onClick={onClose}>Cancel</button><button type="submit" form="ps-assign-form" className="ps-btn" disabled={busy}>{busy ? "Saving…" : state.mode === "edit" ? "Save changes" : form.status === "Published" ? "Publish" : "Save draft"}</button></>}>
      {error && <ErrorNote>{error}</ErrorNote>}
      <form id="ps-assign-form" className="ps-form" onSubmit={save}>
        <Field label="Course" wide>
          <select value={course} disabled={state.mode === "edit"} onChange={(e) => setCourse(e.target.value)} required>
            {offerings.map((o) => <option key={o.id} value={o.id}>{o.courseCode} · {o.courseName}{o.sectionCode ? ` (Section ${o.sectionCode})` : ""}</option>)}
          </select>
        </Field>
        <Field label="Title" wide><input required maxLength={180} value={form.title} onChange={set("title")} placeholder="e.g. Problem set 3: Graphs" /></Field>
        <Field label="Instructions" wide><textarea maxLength={10000} value={form.instructions} onChange={set("instructions")} placeholder="What should students do and hand in?" /></Field>
        <Field label="Deadline"><input type="datetime-local" required value={form.dueAt} onChange={set("dueAt")} /></Field>
        <Field label="Maximum marks"><input type="number" min="1" max="1000" step="0.5" required value={form.maxMarks} onChange={set("maxMarks")} /></Field>
        <Field label="Status">
          <select value={form.status} onChange={set("status")}>
            <option value="Published">Published (students see it)</option>
            <option value="Draft">Draft (hidden)</option>
            <option value="Closed">Closed (no more submissions)</option>
          </select>
        </Field>
        <div className="ps-field" style={{ justifyContent: "flex-end", gap: 10 }}>
          <label className="ps-check"><input type="checkbox" checked={form.allowLate} onChange={set("allowLate")} />Accept late submissions</label>
          <label className="ps-check"><input type="checkbox" checked={form.allowResubmit} onChange={set("allowResubmit")} />Allow resubmission until graded</label>
        </div>
        <Field label="Attachment (optional)" wide>
          <FilePicker file={file} onChange={setFile} />
          {state.mode === "edit" && state.assignment.attachmentName && !file && <small>Current file: {state.assignment.attachmentName}</small>}
        </Field>
      </form>
    </Modal>
  );
}

function GradingModal({ assignment, onClose }) {
  const { data, loading, error, reload } = useApi(assignment ? `/teacher/assignments/${assignment.id}/submissions` : null);
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(null);
  const [filter, setFilter] = useState("all");
  const notify = useToast();
  useEffect(() => { setDrafts({}); setFilter("all"); }, [assignment]);
  if (!assignment) return null;
  const rows = data?.students || [];
  const shown = rows.filter((r) => filter === "all" || (filter === "ungraded" && r.submission && r.submission.marks === null) || (filter === "missing" && !r.submission));
  const draft = (r) => drafts[r.studentId] || { marks: r.submission?.marks ?? "", feedback: r.submission?.feedback ?? "" };
  async function save(r) {
    const d = draft(r);
    setSaving(r.studentId);
    try {
      await apiCall(`/teacher/submissions/${r.submission.id}/grade`, { method: "PUT", body: { marks: d.marks === "" ? "" : Number(d.marks), feedback: d.feedback } });
      notify(`Grade saved for ${r.name}`);
      reload();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSaving(null);
    }
  }
  const submitted = rows.filter((r) => r.submission).length;
  return (
    <Modal open wide title={`${assignment.title} · ${submitted}/${rows.length} submitted`} onClose={onClose}>
      <ErrorNote>{error}</ErrorNote>
      <div className="ps-row" style={{ marginBottom: 12 }}>
        <select className="ps-select" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Show">
          <option value="all">Everyone ({rows.length})</option>
          <option value="ungraded">Waiting for a grade ({rows.filter((r) => r.submission && r.submission.marks === null).length})</option>
          <option value="missing">Not submitted ({rows.filter((r) => !r.submission).length})</option>
        </select>
        <span className="ps-meta">Out of {assignment.maxMarks} marks · due {fmtDateTime(assignment.dueAt)}</span>
      </div>
      {loading ? <Skeleton rows={6} /> : (
        <div className="ps-items">
          {shown.map((r) => {
            const d = draft(r);
            return (
              <div className="ps-item" key={r.studentId} style={{ alignItems: "flex-start" }}>
                <Avatar name={r.name} size={38} />
                <div className="ps-item-main">
                  <div className="ps-item-top">
                    <div><div className="ps-item-title">{r.name}</div><div className="ps-item-sub">{r.studentId}</div></div>
                    {!r.submission ? <Badge tone="bad">Not submitted</Badge> : r.submission.marks !== null ? <Badge tone="good" dot>Graded {r.submission.marks}/{assignment.maxMarks}</Badge> : <Badge tone="violet" dot>Submitted</Badge>}
                  </div>
                  {r.submission && (
                    <>
                      <p className="ps-meta" style={{ marginTop: 6 }}>
                        {fmtDateTime(r.submission.submittedAt)}{r.submission.late ? " · late" : ""}{r.submission.attempt > 1 ? ` · attempt ${r.submission.attempt}` : ""}
                      </p>
                      {r.submission.content && <p className="ps-item-text">{r.submission.content}</p>}
                      {r.submission.fileName && (
                        <button type="button" className="ps-btn is-ghost is-sm" style={{ marginTop: 8 }} onClick={() => downloadFile(`/teacher/submissions/${r.submission.id}/file`, r.submission.fileName).catch((e) => notify(e.message, "error"))}>
                          <Icon name="download" size={15} />{r.submission.fileName} {fileSize(r.submission.fileSize)}
                        </button>
                      )}
                      <div className="ps-row" style={{ marginTop: 10, alignItems: "flex-end" }}>
                        <label className="ps-field" style={{ width: 110 }}>
                          <span>Marks</span>
                          <input className="ps-input" type="number" min="0" max={assignment.maxMarks} step="0.25" value={d.marks} onChange={(e) => setDrafts({ ...drafts, [r.studentId]: { ...d, marks: e.target.value } })} />
                        </label>
                        <label className="ps-field" style={{ flex: 1, minWidth: 200 }}>
                          <span>Feedback</span>
                          <input className="ps-input" maxLength={5000} value={d.feedback} onChange={(e) => setDrafts({ ...drafts, [r.studentId]: { ...d, feedback: e.target.value } })} placeholder="Short feedback for the student" />
                        </label>
                        <button type="button" className="ps-btn" disabled={saving === r.studentId || d.marks === ""} onClick={() => save(r)}>{saving === r.studentId ? "Saving…" : "Save"}</button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {!shown.length && <EmptyState icon="users" title="Nobody in this list" />}
        </div>
      )}
    </Modal>
  );
}

/* =========================== Materials =========================== */

const MATERIAL_TYPES = ["Notes", "Slides", "Resource", "Video", "Other"];

export function TeacherMaterialsPage() {
  const offerings = useOfferings();
  const list = offerings.data || [];
  const [course, setCourse] = useChosenOffering(list);
  const { data, loading, error, reload } = useApi(course ? `/teacher/offerings/${course}/materials` : null);
  const [form, setForm] = useState({ title: "", description: "", week: "", type: "Notes", link: "" });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const notify = useToast();
  const rows = data || [];
  const weeks = useMemo(() => {
    const map = new Map();
    rows.forEach((m) => {
      const key = m.week ? `Week ${m.week}` : "General";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(m);
    });
    return [...map.entries()];
  }, [rows]);

  async function add(event) {
    event.preventDefault();
    setBusy(true);
    setFormError("");
    const body = new FormData();
    Object.entries(form).forEach(([k, v]) => body.append(k, v));
    if (file) body.append("file", file);
    try {
      await apiCall(`/teacher/offerings/${course}/materials`, { method: "POST", body });
      notify("Material shared with your students");
      setForm({ title: "", description: "", week: form.week, type: form.type, link: "" });
      setFile(null);
      reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(m) {
    if (!window.confirm(`Remove "${m.title}"?`)) return;
    try {
      await apiCall(`/teacher/materials/${m.id}`, { method: "DELETE" });
      notify("Material removed");
      reload();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  return (
    <>
      <PageHeader icon="folder" title="Course materials" subtitle="Share lecture notes, slides and links, organised by week"
        actions={list.length > 0 && <OfferingSelect offerings={list} value={course} onChange={setCourse} />} />
      {!offerings.loading && !list.length && <Card><EmptyState icon="courses" title="No courses assigned yet" /></Card>}
      {list.length > 0 && (
        <div className="ps-grid-main">
          <div>
            <ErrorNote onRetry={reload}>{error}</ErrorNote>
            {loading ? <Skeleton rows={4} height={50} /> : rows.length ? (
              <div className="ps-stack" style={{ gap: 16 }}>
                {weeks.map(([week, items]) => (
                  <div key={week}>
                    <h3 className="ps-week">{week}</h3>
                    <div className="ps-items">
                      {items.map((m) => (
                        <article className="ps-item" key={m.id}>
                          <span className={`ps-item-icon ${m.type === "Slides" ? "is-blue" : m.type === "Resource" ? "is-violet" : m.type === "Video" ? "is-red" : ""}`}><Icon name={m.link ? "link" : "file"} size={20} /></span>
                          <div className="ps-item-main">
                            <div className="ps-item-top">
                              <div><div className="ps-item-title">{m.title}</div><div className="ps-item-sub">{m.type}{m.fileName ? ` · ${m.fileName} ${fileSize(m.fileSize)}` : ""} · {timeAgo(m.createdAt)}</div></div>
                              <div className="ps-row">
                                {m.hasFile && <button type="button" className="ps-btn is-ghost is-sm" onClick={() => downloadFile(`/teacher/materials/${m.id}/file`, m.fileName).catch((e) => notify(e.message, "error"))}><Icon name="download" size={15} /></button>}
                                {m.link && <a className="ps-btn is-ghost is-sm" href={m.link} target="_blank" rel="noreferrer noopener"><Icon name="link" size={15} /></a>}
                                <button type="button" className="ps-icon-btn" aria-label={`Remove ${m.title}`} onClick={() => remove(m)}><Icon name="trash" size={17} /></button>
                              </div>
                            </div>
                            {m.description && <p className="ps-item-text">{m.description}</p>}
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : <Card><EmptyState icon="folder" title="Nothing shared yet">Upload the course outline or the first week's slides.</EmptyState></Card>}
          </div>
          <Card title="Share material" icon="upload" subtitle="Students of this course are notified">
            {formError && <ErrorNote>{formError}</ErrorNote>}
            <form className="ps-form" onSubmit={add}>
              <Field label="Title" wide><input required maxLength={180} value={form.title} onChange={set("title")} placeholder="e.g. Week 4 slides: Trees" /></Field>
              <Field label="Type"><select value={form.type} onChange={set("type")}>{MATERIAL_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
              <Field label="Week"><input type="number" min="1" max="30" value={form.week} onChange={set("week")} placeholder="Optional" /></Field>
              <Field label="Description" wide><textarea maxLength={5000} value={form.description} onChange={set("description")} style={{ minHeight: 70 }} /></Field>
              <Field label="File" wide><FilePicker file={file} onChange={setFile} /></Field>
              <Field label="…or a link" wide><input type="url" value={form.link} onChange={set("link")} placeholder="https://" /></Field>
              <div className="ps-field is-wide"><button type="submit" className="ps-btn" disabled={busy}>{busy ? "Uploading…" : "Share with students"}</button></div>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}

/* =========================== Announcements =========================== */

export function TeacherAnnouncementsPage() {
  const offerings = useOfferings();
  const list = offerings.data || [];
  const [course, setCourse] = useChosenOffering(list);
  const { data, loading, error, reload } = useApi("/teacher/announcements");
  const [form, setForm] = useState({ title: "", body: "" });
  const [busy, setBusy] = useState(false);
  const notify = useToast();
  const rows = data || [];

  async function post(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await apiCall(`/teacher/offerings/${course}/announcements`, { method: "POST", body: form });
      notify(result.message);
      setForm({ title: "", body: "" });
      reload();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }
  async function remove(a) {
    if (!window.confirm(`Remove "${a.title}"? Notifications already sent stay with the students.`)) return;
    try {
      await apiCall(`/teacher/announcements/${a.id}`, { method: "DELETE" });
      reload();
    } catch (err) {
      notify(err.message, "error");
    }
  }
  return (
    <>
      <PageHeader icon="megaphone" title="Announcements" subtitle="Post course updates; every enrolled student gets a notification" />
      <div className="ps-grid-main">
        <div>
          <ErrorNote onRetry={reload}>{error}</ErrorNote>
          {loading ? <Skeleton rows={4} height={50} /> : rows.length ? (
            <div className="ps-items">
              {rows.map((a) => (
                <article className="ps-item" key={a.id}>
                  <span className="ps-item-icon is-gold"><Icon name="megaphone" size={20} /></span>
                  <div className="ps-item-main">
                    <div className="ps-item-top">
                      <div><div className="ps-item-title">{a.title}</div><div className="ps-item-sub">{a.courseCode}{a.sectionCode ? ` · Section ${a.sectionCode}` : ""} · {timeAgo(a.createdAt)}</div></div>
                      <button type="button" className="ps-icon-btn" aria-label={`Remove ${a.title}`} onClick={() => remove(a)}><Icon name="trash" size={17} /></button>
                    </div>
                    <p className="ps-item-text">{a.body}</p>
                  </div>
                </article>
              ))}
            </div>
          ) : <Card><EmptyState icon="megaphone" title="No announcements yet" /></Card>}
        </div>
        <Card title="New announcement" icon="send">
          <form className="ps-form" onSubmit={post}>
            <Field label="Course" wide><OfferingSelect offerings={list} value={course} onChange={setCourse} /></Field>
            <Field label="Title" wide><input required maxLength={180} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Class moved to Room 302" /></Field>
            <Field label="Message" wide><textarea required maxLength={5000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
            <div className="ps-field is-wide"><button type="submit" className="ps-btn" disabled={busy || !course}><Icon name="send" size={16} />{busy ? "Posting…" : "Post and notify"}</button></div>
          </form>
        </Card>
      </div>
    </>
  );
}

/* =========================== Performance =========================== */

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function TeacherPerformancePage() {
  const offerings = useOfferings();
  const list = offerings.data || [];
  const [course, setCourse] = useChosenOffering(list);
  const { data, loading, error, reload } = useApi(course ? `/teacher/offerings/${course}/performance` : null);
  const evaluation = useApi(course ? `/teacher/offerings/${course}/evaluations` : null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("name");
  const rows = useMemo(() => {
    const list2 = (data?.students || []).filter((s) => !query || `${s.name} ${s.studentId}`.toLowerCase().includes(query.toLowerCase()));
    const key = { name: (s) => s.name, attendance: (s) => s.attendance.percent ?? -1, overall: (s) => s.overallPercent ?? -1 }[sort];
    return [...list2].sort((a, b) => (sort === "name" ? String(key(a)).localeCompare(String(key(b))) : key(a) - key(b)));
  }, [data, query, sort]);
  const exams = (data?.exams || []).filter((e) => e.entered > 0);
  const low = (data?.students || []).filter((s) => s.lowAttendance);

  function exportCsv() {
    const header = ["Student ID", "Name", "Attendance %", ...exams.map((e) => `${e.type} %`), "Assignments %", "Overall %", "Grade"];
    const lines = [header, ...rows.map((s) => [s.studentId, s.name, s.attendance.percent ?? "", ...exams.map((e) => s.exams[e.id] ?? ""), s.assignmentPercent ?? "", s.overallPercent ?? "", s.grade ?? ""])];
    const blob = new Blob(["﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.offering.courseCode}-performance.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const ev = evaluation.data;
  return (
    <>
      <PageHeader icon="chart" title="Student performance" subtitle="Attendance, marks and grade distribution for one course"
        actions={<>{list.length > 0 && <OfferingSelect offerings={list} value={course} onChange={setCourse} />}{data && <button type="button" className="ps-btn is-ghost" onClick={exportCsv}><Icon name="download" size={16} />Export CSV</button>}</>} />
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      {!offerings.loading && !list.length && <Card><EmptyState icon="courses" title="No courses assigned yet" /></Card>}
      {(loading || data) && (
        <>
          <div className="ps-stats">
            <StatCard loading={loading} icon="users" tone="blue" label="Students" value={data?.students.length ?? 0} />
            <StatCard loading={loading} icon="trend" tone="leaf" label="Class average" value={data?.classAverage === null || data?.classAverage === undefined ? "—" : `${data.classAverage}%`} hint="Exams and assignments" />
            <StatCard loading={loading} icon="checkCircle" tone="gold" label="Average attendance" value={data?.attendanceAverage === null || data?.attendanceAverage === undefined ? "—" : `${data.attendanceAverage}%`} />
            <StatCard loading={loading} icon="alert" tone={low.length ? "red" : "leaf"} label="Low attendance" value={low.length} hint={`Below ${data?.minimumAttendance ?? 75}%`} />
          </div>
          {low.length > 0 && (
            <Alert tone="warn" icon="alert">
              <strong>{low.length} student{low.length === 1 ? " is" : "s are"} below the attendance minimum:</strong>{" "}
              {low.map((s) => `${s.name} (${s.attendance.percent}%)`).join(", ")}. Their admit card will be blocked.
            </Alert>
          )}
          <div className="ps-grid-3">
            <Card title="Grade distribution" icon="chart" subtitle="Current overall percentage">
              {loading ? <Skeleton rows={4} /> : <ColumnChart height={180} data={(data?.distribution || []).map((d, i) => ({ label: d.grade, value: d.count, color: ["#1f9a64", "#2fae78", "#5bbf8f", "#2f6bd8", "#e9a23b", "#e07b2f", "#d1452f"][i] }))} />}
            </Card>
            <Card title="Assessment averages" icon="exam">
              {loading ? <Skeleton rows={4} /> : exams.length ? (
                <BarList items={exams.map((e) => ({ label: `${e.type} (${e.entered})`, title: e.name, value: e.average }))} />
              ) : <EmptyState icon="exam" title="No marks entered yet" />}
            </Card>
            <Card title="Course evaluation" icon="star" subtitle="Anonymous student feedback">
              {evaluation.loading ? <Skeleton rows={4} /> : ev && !ev.hidden ? (
                <>
                  <BarList max={5} unit="" items={Object.entries(ev.averages).map(([k, v]) => ({ label: k[0].toUpperCase() + k.slice(1), value: v, color: "linear-gradient(90deg, var(--ps-gold), #f6c46f)" }))} />
                  <p className="ps-meta" style={{ marginTop: 10 }}>{ev.responses} responses</p>
                  {ev.comments.slice(0, 3).map((c) => <p key={c} className="ps-item-text" style={{ fontStyle: "italic" }}>“{c}”</p>)}
                </>
              ) : <EmptyState icon="shield" title={`${ev?.responses ?? 0} response${ev?.responses === 1 ? "" : "s"} so far`}>Results show once at least {ev?.minimum ?? 3} students have answered, to keep feedback anonymous.</EmptyState>}
            </Card>
          </div>
          <Card className="ps-mt" pad={false} title="Students" icon="users"
            action={<div className="ps-row"><SearchInput value={query} onChange={setQuery} placeholder="Search students" /><select className="ps-select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="name">Sort by name</option><option value="attendance">Lowest attendance first</option><option value="overall">Lowest overall first</option></select></div>}>
            {loading ? <div style={{ padding: 20 }}><Skeleton rows={6} /></div> : (
              <div className="ps-table-wrap">
                <table className="ps-table">
                  <thead>
                    <tr>
                      <th>Student</th><th>Attendance</th>
                      {exams.map((e) => <th key={e.id} className="is-num">{e.type}</th>)}
                      <th className="is-num">Assignments</th><th className="is-num">Overall</th><th>Grade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((s) => (
                      <tr key={s.studentId}>
                        <td><div className="ps-cell-person"><Avatar name={s.name} size={32} /><div><strong>{s.name}</strong><small>{s.studentId}</small></div></div></td>
                        <td style={{ minWidth: 150 }}>
                          <div className="ps-row" style={{ gap: 8, flexWrap: "nowrap" }}>
                            <Progress value={s.attendance.percent ?? 0} tone={s.lowAttendance ? "bad" : undefined} />
                            <strong style={{ color: s.lowAttendance ? "var(--ps-bad)" : "var(--ps-ink)", minWidth: 46, textAlign: "right" }}>{s.attendance.percent === null ? "—" : `${s.attendance.percent}%`}</strong>
                          </div>
                        </td>
                        {exams.map((e) => <td key={e.id} className="is-num">{s.exams[e.id] === null ? "—" : `${s.exams[e.id]}%`}</td>)}
                        <td className="is-num">{s.assignmentPercent === null ? "—" : `${s.assignmentPercent}%`}</td>
                        <td className="is-num"><strong>{s.overallPercent === null ? "—" : `${s.overallPercent}%`}</strong></td>
                        <td>{s.grade ? <Badge tone={s.grade === "F" ? "bad" : s.grade.startsWith("A") ? "good" : "info"}>{s.grade}</Badge> : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </>
  );
}

/* =========================== Password =========================== */

export function PasswordPage() {
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const notify = useToast();
  const strength = [/.{8,}/, /[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(form.newPassword)).length;
  async function submit(event) {
    event.preventDefault();
    setError("");
    if (form.newPassword !== form.confirm) { setError("The new passwords do not match."); return; }
    setBusy(true);
    try {
      const result = await apiCall("/change-password", { method: "PUT", body: { currentPassword: form.currentPassword, newPassword: form.newPassword } });
      notify(result.message || "Password changed");
      setForm({ currentPassword: "", newPassword: "", confirm: "" });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader icon="lock" title="Password" subtitle="Change the password you use to sign in" />
      <Card title="Change password" icon="shield" className="" >
        <form className="ps-form" onSubmit={submit} style={{ maxWidth: 560 }}>
          {error && <div className="is-wide" style={{ gridColumn: "1 / -1" }}><ErrorNote>{error}</ErrorNote></div>}
          <Field label="Current password" wide><input type="password" autoComplete="current-password" required value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} /></Field>
          <Field label="New password" hint="8 to 128 characters; mix letters, numbers and symbols" wide>
            <input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} />
            <Progress value={strength} max={5} tone={strength < 3 ? "bad" : strength < 5 ? "warn" : undefined} />
          </Field>
          <Field label="Confirm new password" wide><input type="password" autoComplete="new-password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} /></Field>
          <div className="ps-field is-wide"><button type="submit" className="ps-btn" disabled={busy}>{busy ? "Saving…" : "Change password"}</button></div>
        </form>
        <p className="ps-meta" style={{ marginTop: 12 }}><Icon name="info" size={14} />Your other signed-in sessions are signed out after a change.</p>
      </Card>
    </>
  );
}
