// Administrator pages for the learning modules and academic rules:
// learning overview, academic rules (settings and course prerequisites), admit card overrides,
// and the help centre.
import { useEffect, useMemo, useState } from "react";
import { Icon } from "../portal/icons";
import {
  Alert, Badge, BarList, Card, EmptyState, ErrorNote, Field, PageHeader, SearchInput, Skeleton, StatCard,
  apiCall, fmtDate, timeAgo, useApi, useToast,
} from "../portal/ui";

/* =========================== Learning overview =========================== */

export function LearningOverviewPage() {
  const { data, loading, error, reload } = useApi("/admin/learning-overview");
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("");
  const rows = data?.offerings || [];
  const depts = [...new Set(rows.map((r) => r.departmentCode).filter(Boolean))];
  const shown = rows.filter((r) => (!dept || r.departmentCode === dept) && (!query || `${r.courseCode} ${r.courseName} ${r.teacherName}`.toLowerCase().includes(query.toLowerCase())));
  const t = data?.totals || {};
  const rated = rows.filter((r) => r.evaluation);
  return (
    <>
      <PageHeader icon="sparkle" title="Learning overview" subtitle="Assignments, course materials, announcements and course evaluation across the university" />
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      <div className="ps-stats">
        <StatCard loading={loading} icon="courses" tone="leaf" label="Course offerings" value={t.offerings ?? 0} hint={t.noMaterials ? `${t.noMaterials} without materials` : "All have materials"} />
        <StatCard loading={loading} icon="assignment" tone="blue" label="Assignments" value={t.assignments ?? 0} hint={`${t.submissions ?? 0} submissions`} />
        <StatCard loading={loading} icon="clock" tone={t.ungraded ? "gold" : "leaf"} label="Waiting for a grade" value={t.ungraded ?? 0} />
        <StatCard loading={loading} icon="folder" tone="violet" label="Materials shared" value={t.materials ?? 0} hint={`${t.announcements ?? 0} announcements`} />
        <StatCard loading={loading} icon="star" tone="gold" label="Evaluations" value={t.evaluations ?? 0} hint={`${rated.length} courses with results`} />
      </div>
      {rated.length > 0 && (
        <Card title="Course evaluation: overall rating" subtitle="Shown for courses with at least 3 anonymous answers" icon="star" className="ps-mt">
          <BarList max={5} unit="" items={rated.sort((a, b) => b.evaluation.overall - a.evaluation.overall).map((r) => ({ label: `${r.courseCode} · ${r.teacherName}`, value: r.evaluation.overall, color: "linear-gradient(90deg, var(--ps-gold), #f6c46f)" }))} />
        </Card>
      )}
      <Card className="ps-mt" pad={false} title="Course offerings" icon="grid"
        action={<div className="ps-row"><SearchInput value={query} onChange={setQuery} placeholder="Search course or teacher" /><select className="ps-select" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department"><option value="">All departments</option>{depts.map((d) => <option key={d}>{d}</option>)}</select></div>}>
        {loading ? <div style={{ padding: 20 }}><Skeleton rows={6} /></div> : shown.length ? (
          <div className="ps-table-wrap">
            <table className="ps-table">
              <thead><tr><th>Course</th><th>Teacher</th><th className="is-num">Assignments</th><th className="is-num">Submissions</th><th className="is-num">Ungraded</th><th className="is-num">Materials</th><th className="is-num">Announcements</th><th>Evaluation</th></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.courseCode}</strong> · {r.courseName}<br /><small style={{ color: "var(--ps-muted)" }}>{r.departmentCode} · Section {r.sectionCode || "—"}</small></td>
                    <td>{r.teacherName}</td>
                    <td className="is-num">{r.assignments}</td>
                    <td className="is-num">{r.submissions}</td>
                    <td className="is-num">{r.ungraded ? <Badge tone="warn">{r.ungraded}</Badge> : 0}</td>
                    <td className="is-num">{r.materials ? r.materials : <Badge tone="bad">None</Badge>}</td>
                    <td className="is-num">{r.announcements}</td>
                    <td>{r.evaluation ? <Badge tone="good">{r.evaluation.overall.toFixed(2)} / 5</Badge> : <span style={{ color: "var(--ps-muted)" }}>{r.evaluations} answer{r.evaluations === 1 ? "" : "s"}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon="courses" title="No course offerings found" />}
      </Card>
    </>
  );
}

/* =========================== Academic rules =========================== */

export function AcademicRulesPage() {
  const settings = useApi("/admin/academic-settings");
  const prereqs = useApi("/admin/course-prerequisites");
  const courses = useApi("/courses");
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pair, setPair] = useState({ courseId: "", prerequisiteId: "" });
  const notify = useToast();

  useEffect(() => { if (settings.data) setForm(settings.data); }, [settings.data]);
  const courseList = useMemo(() => (Array.isArray(courses.data) ? courses.data : []).slice().sort((a, b) => String(a.course_code).localeCompare(String(b.course_code))), [courses.data]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await apiCall("/admin/academic-settings", { method: "PUT", body: { attendanceMinimum: Number(form.attendanceMinimum), maxCredits: Number(form.maxCredits), sectionCapacity: Number(form.sectionCapacity), evaluationOpen: Boolean(form.evaluationOpen) } });
      notify(result.message);
      settings.reload();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function addPair(event) {
    event.preventDefault();
    try {
      await apiCall("/admin/course-prerequisites", { method: "POST", body: { courseId: Number(pair.courseId), prerequisiteId: Number(pair.prerequisiteId) } });
      notify("Prerequisite added");
      setPair({ courseId: pair.courseId, prerequisiteId: "" });
      prereqs.reload();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  async function remove(row) {
    if (!window.confirm(`Remove ${row.prerequisiteCode} as a prerequisite of ${row.courseCode}?`)) return;
    try {
      await apiCall(`/admin/course-prerequisites/${row.id}`, { method: "DELETE" });
      prereqs.reload();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  const label = (c) => `${c.course_code} · ${c.course_name}`;
  return (
    <>
      <PageHeader icon="shield" title="Academic rules" subtitle="Attendance minimum, credit limit, course evaluation and course prerequisites" />
      <div className="ps-grid-2" style={{ alignItems: "start" }}>
        <Card title="University settings" icon="grid" subtitle="Apply to every department">
          <ErrorNote onRetry={settings.reload}>{settings.error}</ErrorNote>
          {!form ? <Skeleton rows={4} /> : (
            <form className="ps-form" onSubmit={save}>
              <Field label="Minimum attendance (%)" hint="Below this the admit card is blocked and the student is warned" wide>
                <input type="number" min="0" max="100" step="0.5" required value={form.attendanceMinimum} onChange={(e) => setForm({ ...form, attendanceMinimum: e.target.value })} />
              </Field>
              <Field label="Credit limit per semester" hint="A course registration above this is refused" wide>
                <input type="number" min="1" max="60" step="0.5" required value={form.maxCredits} onChange={(e) => setForm({ ...form, maxCredits: e.target.value })} />
              </Field>
              <Field label="Seats per new section" hint="When every section of a semester is full, the next section (B, C …) opens with this many seats" wide>
                <input type="number" min="1" max="500" step="1" required value={form.sectionCapacity} onChange={(e) => setForm({ ...form, sectionCapacity: e.target.value })} />
              </Field>
              <div className="ps-field is-wide">
                <span>Course evaluation</span>
                <label className="ps-check"><input type="checkbox" checked={Boolean(form.evaluationOpen)} onChange={(e) => setForm({ ...form, evaluationOpen: e.target.checked })} />Students may submit the anonymous course evaluation</label>
              </div>
              <div className="ps-field is-wide"><button type="submit" className="ps-btn" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button></div>
            </form>
          )}
        </Card>

        <Card title="Course prerequisites" icon="link" subtitle="A student must pass these courses before registering">
          <form className="ps-form" onSubmit={addPair}>
            <Field label="Course" wide>
              <select required value={pair.courseId} onChange={(e) => setPair({ ...pair, courseId: e.target.value })}>
                <option value="">Choose a course</option>
                {courseList.map((c) => <option key={c.id} value={c.id}>{label(c)}</option>)}
              </select>
            </Field>
            <Field label="Requires" wide>
              <select required value={pair.prerequisiteId} onChange={(e) => setPair({ ...pair, prerequisiteId: e.target.value })}>
                <option value="">Choose the prerequisite</option>
                {courseList.filter((c) => String(c.id) !== String(pair.courseId)).map((c) => <option key={c.id} value={c.id}>{label(c)}</option>)}
              </select>
            </Field>
            <div className="ps-field is-wide"><button type="submit" className="ps-btn is-soft"><Icon name="plus" size={16} />Add prerequisite</button></div>
          </form>
          <ErrorNote onRetry={prereqs.reload}>{prereqs.error}</ErrorNote>
          {prereqs.loading ? <Skeleton rows={3} /> : (prereqs.data || []).length ? (
            <ul className="ps-list ps-mt">
              {prereqs.data.map((row) => (
                <li key={row.id}>
                  <div className="ps-list-main"><strong>{row.courseCode} needs {row.prerequisiteCode}</strong><span>{row.courseName} ← {row.prerequisiteName}</span></div>
                  <button type="button" className="ps-icon-btn" aria-label={`Remove ${row.prerequisiteCode} from ${row.courseCode}`} onClick={() => remove(row)}><Icon name="trash" size={17} /></button>
                </li>
              ))}
            </ul>
          ) : <EmptyState icon="link" title="No prerequisites set">Every course is open to any student of its semester.</EmptyState>}
        </Card>
      </div>
      <Alert tone="info" icon="info">
        A student registers only for the first semester they have not completed: later semesters stay locked (and their courses hidden) until every course of the earlier one is passed.
        On approval the student is placed in the first section with a free seat; when all are full the next section opens automatically and you are notified to assign its teachers and timetable.
        Prerequisites count as passed when the student has a result for that course with a grade other than F (earlier results or a published examination). The credit limit and prerequisites are checked when a student sends a request and again when it is approved.
      </Alert>
    </>
  );
}

/* =========================== Admit card overrides =========================== */

export function AdmitOverridesPage() {
  const list = useApi("/admin/admit-card-overrides");
  const exams = useApi("/examinations");
  const students = useApi("/students");
  const [form, setForm] = useState({ examId: "", studentId: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const notify = useToast();
  const examList = (Array.isArray(exams.data) ? exams.data : exams.data?.examinations || []).filter((e) => e.status !== "Cancelled");
  const studentList = Array.isArray(students.data) ? students.data : students.data?.students || [];

  async function grant(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await apiCall("/admin/admit-card-overrides", { method: "POST", body: { examId: Number(form.examId), studentId: form.studentId, reason: form.reason } });
      notify(result.message);
      setForm({ ...form, studentId: "", reason: "" });
      list.reload();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }
  async function remove(row) {
    if (!window.confirm(`Remove the override for ${row.studentName}? Their admit card follows the normal rules again.`)) return;
    try {
      await apiCall(`/admin/admit-card-overrides/${row.id}`, { method: "DELETE" });
      list.reload();
    } catch (err) {
      notify(err.message, "error");
    }
  }
  const sid = (s) => s.student_id || s.studentId || s.id;
  return (
    <>
      <PageHeader icon="ticket" title="Admit card overrides" subtitle="Let a student download the admit card although fees are due or attendance is below the minimum" />
      <div className="ps-grid-main">
        <Card pad={false} title="Allowed students" icon="checkCircle" subtitle="Each override applies to one examination">
          <ErrorNote onRetry={list.reload}>{list.error}</ErrorNote>
          {list.loading ? <div style={{ padding: 20 }}><Skeleton rows={4} /></div> : (list.data || []).length ? (
            <div className="ps-table-wrap">
              <table className="ps-table">
                <thead><tr><th>Student</th><th>Examination</th><th>Reason</th><th>Granted</th><th /></tr></thead>
                <tbody>
                  {list.data.map((row) => (
                    <tr key={row.id}>
                      <td><strong>{row.studentName}</strong><br /><small style={{ color: "var(--ps-muted)" }}>{row.studentId}</small></td>
                      <td>{row.examName}</td>
                      <td>{row.reason}</td>
                      <td>{timeAgo(row.createdAt)}</td>
                      <td className="is-num"><button type="button" className="ps-icon-btn" aria-label={`Remove override for ${row.studentName}`} onClick={() => remove(row)}><Icon name="trash" size={17} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState icon="ticket" title="No overrides">Every admit card follows the fee and attendance rules.</EmptyState>}
        </Card>
        <Card title="Allow an admit card" icon="plus">
          <form className="ps-form" onSubmit={grant}>
            <Field label="Examination" wide>
              <select required value={form.examId} onChange={(e) => setForm({ ...form, examId: e.target.value })}>
                <option value="">Choose an examination</option>
                {examList.map((e) => <option key={e.id} value={e.id}>{e.name} ({fmtDate(e.start_date || e.startDate)})</option>)}
              </select>
            </Field>
            <Field label="Student" wide>
              <input list="ps-override-students" required value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} placeholder="Type a student ID or name" />
              <datalist id="ps-override-students">
                {studentList.map((s) => <option key={sid(s)} value={sid(s)}>{s.name}</option>)}
              </datalist>
            </Field>
            <Field label="Reason" wide hint="Kept in the audit log and shown to the student">
              <input required maxLength={255} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="e.g. Installment plan approved by accounts" />
            </Field>
            <div className="ps-field is-wide"><button type="submit" className="ps-btn" disabled={busy}>{busy ? "Saving…" : "Allow admit card"}</button></div>
          </form>
        </Card>
      </div>
    </>
  );
}

/* =========================== Help centre =========================== */

const HELP = [
  ["users", "Students and registration", ["Create registration IDs under Registration & IDs and give each student their ID and activation code.", "Approve or reject submitted registrations; approved students can sign in with their student ID.", "Course registration requests arrive under Course Requests. The credit limit and prerequisites (Academic rules) are checked again when you approve."]],
  ["courses", "Courses and teaching", ["Set up faculties, departments, programs, batches, sections and rooms in Academic Structure.", "Assign each course to a teacher and section under Teacher Course Assignments; the teacher then sees it in their portal.", "Build the routine under Timetable: add classes to a draft, then publish. Teachers and students see only published classes."]],
  ["exam", "Examinations and results", ["Create the examination, add its courses and the paper schedule under Examinations.", "Teachers enter marks and submit; approve or return them under Results, then publish the examination's results.", "Admit cards are blocked for fees due or low attendance. Use Admit card overrides for an exception."]],
  ["wallet", "Fees", ["Create semester fees for a whole semester or single invoices under Fees & Payments.", "Record payments; the student can print the receipt. Waivers, discounts and refunds are adjustments on the invoice.", "Fee Reports shows collections and dues for a date range."]],
  ["sparkle", "Learning modules", ["Teachers share assignments, materials and announcements per course; Learning overview shows activity and courses without materials.", "Course evaluation is anonymous; results appear once three students have answered. Open or close it in Academic rules."]],
  ["lock", "Accounts and security", ["A student or teacher who forgot their password: reset it with backend/scripts/resetPassword.js; they choose a new one at the next sign-in.", "Every create, update and delete by an administrator or teacher is written to the audit log."]],
];

export function HelpCenterPage() {
  const [query, setQuery] = useState("");
  const shown = HELP.map(([icon, title, items]) => [icon, title, items.filter((t) => !query || `${title} ${t}`.toLowerCase().includes(query.toLowerCase()))]).filter(([, , items]) => items.length);
  return (
    <>
      <PageHeader icon="info" title="Help centre" subtitle="How the main administration tasks work" actions={<SearchInput value={query} onChange={setQuery} placeholder="Search help" />} />
      <div className="ps-grid-2">
        {shown.map(([icon, title, items]) => (
          <Card key={title} title={title} icon={icon}>
            <ul className="ps-list">{items.map((t) => <li key={t}><Icon name="checkCircle" size={16} /><div className="ps-list-main"><span style={{ color: "var(--ps-text)" }}>{t}</span></div></li>)}</ul>
          </Card>
        ))}
      </div>
      {!shown.length && <Card><EmptyState icon="search" title="No help topic matches" /></Card>}
    </>
  );
}

/* =========================== Student semesters =========================== */

export function StudentSemestersPage() {
  const { data, loading, error, reload } = useApi("/admin/student-semesters");
  const [dept, setDept] = useState("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(new Set());
  const [bulkSemester, setBulkSemester] = useState("");
  const [busy, setBusy] = useState(false);
  const notify = useToast();
  const students = data?.students || [];
  const semesters = data?.semesters || [];
  const depts = [...new Map(students.filter((s) => s.departmentId).map((s) => [s.departmentId, s.departmentCode])).entries()];
  const shown = students.filter((s) => (!dept || String(s.departmentId) === dept) && (!query || `${s.studentId} ${s.name} ${s.email}`.toLowerCase().includes(query.toLowerCase())));
  const semestersOf = (departmentId) => semesters.filter((sem) => Number(sem.departmentId) === Number(departmentId));
  const pickedRows = students.filter((s) => picked.has(s.studentId));
  const pickedDepts = new Set(pickedRows.map((s) => s.departmentId));
  const bulkOptions = pickedDepts.size === 1 ? semestersOf([...pickedDepts][0]) : [];

  async function apply(studentIds, semesterId) {
    setBusy(true);
    try {
      const result = await apiCall("/admin/student-semesters", { method: "PUT", body: { studentIds, semesterId: semesterId === "" ? null : Number(semesterId) } });
      notify(result.message);
      setPicked(new Set());
      setBulkSemester("");
      reload();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  function togglePick(id) {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id); else next.add(id);
    setPicked(next);
  }
  const allShownPicked = shown.length > 0 && shown.every((s) => picked.has(s.studentId));

  return (
    <>
      <PageHeader icon="calendar" title="Student semesters" subtitle="Choose each student's current semester. The student sees and registers for that semester only." />
      <Alert tone="info" icon="info">
        <strong>Automatic</strong> means the semester follows the student's results: the first semester whose courses are not all passed.
        Choosing a semester overrides that until you set the student back to Automatic.
      </Alert>
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      <div className="ps-stats">
        <StatCard loading={loading} icon="users" tone="blue" label="Active students" value={students.length} />
        <StatCard loading={loading} icon="calendar" tone="leaf" label="Semester set by admin" value={students.filter((s) => s.semesterId).length} />
        <StatCard loading={loading} icon="refresh" tone="gold" label="Automatic" value={students.filter((s) => !s.semesterId).length} />
      </div>

      {picked.size > 0 && (
        <Card className="ps-mt" title={`${picked.size} student${picked.size === 1 ? "" : "s"} selected`} icon="checkCircle">
          {pickedDepts.size > 1 ? (
            <Alert tone="warn">The selected students are in different departments. Select students of one department to set a semester together.</Alert>
          ) : (
            <div className="ps-row">
              <select className="ps-select" value={bulkSemester} onChange={(e) => setBulkSemester(e.target.value)} aria-label="Semester for the selected students">
                <option value="">Automatic (by results)</option>
                {bulkOptions.map((sem) => <option key={sem.id} value={sem.id}>{sem.name}</option>)}
              </select>
              <button type="button" className="ps-btn" disabled={busy} onClick={() => apply([...picked], bulkSemester)}>{busy ? "Saving…" : "Apply to selected"}</button>
              <button type="button" className="ps-btn is-ghost" onClick={() => setPicked(new Set())}>Clear selection</button>
            </div>
          )}
        </Card>
      )}

      <Card className="ps-mt" pad={false} title="Students" icon="users"
        action={<div className="ps-row"><SearchInput value={query} onChange={setQuery} placeholder="Search ID, name or email" /><select className="ps-select" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department"><option value="">All departments</option>{depts.map(([id, code]) => <option key={id} value={id}>{code}</option>)}</select></div>}>
        {loading ? <div style={{ padding: 20 }}><Skeleton rows={6} /></div> : shown.length ? (
          <div className="ps-table-wrap">
            <table className="ps-table">
              <thead>
                <tr>
                  <th style={{ width: 44 }}><input type="checkbox" className="ps-checkbox" aria-label="Select all shown students" checked={allShownPicked} onChange={() => setPicked(allShownPicked ? new Set() : new Set(shown.map((s) => s.studentId)))} /></th>
                  <th>Student</th><th>Department</th><th>Enrolled in</th><th>Current semester</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.studentId}>
                    <td><input type="checkbox" className="ps-checkbox" aria-label={`Select ${s.name}`} checked={picked.has(s.studentId)} onChange={() => togglePick(s.studentId)} /></td>
                    <td><strong>{s.name}</strong><br /><small style={{ color: "var(--ps-muted)" }}>{s.studentId}</small></td>
                    <td>{s.departmentCode || "—"}</td>
                    <td>{s.enrolledIn || "—"}</td>
                    <td>
                      <div className="ps-row" style={{ flexWrap: "nowrap" }}>
                        <select className="ps-select" value={s.semesterId || ""} disabled={busy || !s.departmentId} onChange={(e) => apply([s.studentId], e.target.value)} aria-label={`Current semester of ${s.name}`}>
                          <option value="">Automatic (by results)</option>
                          {semestersOf(s.departmentId).map((sem) => <option key={sem.id} value={sem.id}>{sem.name}</option>)}
                        </select>
                        {s.semesterId ? <Badge tone="good">Set</Badge> : <Badge>Auto</Badge>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon="users" title="No students found" />}
      </Card>
    </>
  );
}
