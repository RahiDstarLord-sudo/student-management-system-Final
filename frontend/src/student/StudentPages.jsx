// Student portal pages built on the shared portal kit: dashboard, my courses, assignments,
// course materials, course evaluation, admit card, digital ID card, profile and transcript.
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Icon } from "../portal/icons";
import {
  Alert, Avatar, Badge, BarList, Card, Donut, EmptyState, ErrorNote, Field, FilePicker, LineChart, Modal,
  PageHeader, Ring, SearchInput, Skeleton, StatCard, Tabs, apiCall, downloadFile, dueText, fileSize, fmtDate,
  fmtDateTime, greeting, hhmm, minutesOf, nowMinutes, timeAgo, todayName, useApi, useToast,
} from "../portal/ui";
import { printDocument, esc } from "../portal/printDocument";
import { getFeeSummary, getUpcomingClasses, getUpcomingExams, holidayOn } from "../studentDashboardData.mjs";

const taka = (n) => {
  const v = Number(n) || 0;
  return "৳" + v.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
};

const semesterNo = (name) => Number(String(name || "").match(/\d+/)?.[0] || 0);

// Rows outside GPA (in_gpa false) carry no credit, same rule as the Results page.
function gpaOf(rows) {
  const counted = rows.filter((row) => row.in_gpa !== false);
  const credits = counted.reduce((sum, row) => sum + Number(row.credit || 0), 0);
  const points = counted.reduce((sum, row) => sum + Number(row.point || 0) * Number(row.credit || 0), 0);
  return credits ? { gpa: points / credits, credits } : { gpa: null, credits: 0 };
}

function bySemester(results = []) {
  const groups = new Map();
  for (const row of results) {
    const key = row.semester || "Other";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.entries()].sort((a, b) => semesterNo(a[0]) - semesterNo(b[0])).map(([semester, rows]) => ({ semester, rows, ...gpaOf(rows) }));
}

const STATE_TONE = { Open: "info", Overdue: "warn", Missed: "bad", Submitted: "violet", Graded: "good", Closed: "neutral" };

function settled(result, fallback) {
  return result.status === "fulfilled" ? result.value : fallback;
}

/* =========================== Dashboard =========================== */

export function StudentDashboard({ student, timetable = [], holidays = [], go, maxPoint = 5 }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      apiCall("/my/results"),
      apiCall("/my/fees"),
      apiCall("/student/examinations"),
      apiCall("/student/courses"),
      apiCall("/student/assignments"),
      apiCall("/student/announcements"),
      apiCall("/student/course-selection"),
    ]).then((r) => {
      if (!active) return;
      setData({
        results: settled(r[0], []),
        fees: settled(r[1], []),
        exams: settled(r[2], []),
        courses: settled(r[3], { courses: [], minimumAttendance: 75 }),
        assignments: settled(r[4], []),
        announcements: settled(r[5], []),
        selection: settled(r[6], null),
        failed: r.filter((x) => x.status === "rejected").length,
      });
    });
    return () => { active = false; };
  }, []);

  const loading = !data;
  const results = Array.isArray(data?.results) ? data.results : [];
  const semesters = bySemester(results);
  const cgpa = gpaOf(results).gpa;
  const courses = data?.courses?.courses || [];
  const minimum = data?.courses?.minimumAttendance ?? 75;
  const attendanceValues = courses.map((c) => c.attendance).filter((v) => v !== null && v !== undefined);
  const overallAttendance = attendanceValues.length ? Math.round((attendanceValues.reduce((s, v) => s + v, 0) / attendanceValues.length) * 10) / 10 : null;
  const fee = getFeeSummary(Array.isArray(data?.fees) ? data.fees : []);
  const exams = getUpcomingExams(Array.isArray(data?.exams) ? data.exams : [], new Date(), 5);
  const assignments = Array.isArray(data?.assignments) ? data.assignments : [];
  const due = assignments.filter((a) => a.state === "Open" || a.state === "Overdue");
  const dueSoon = due.filter((a) => new Date(a.dueAt.replace(" ", "T")) - Date.now() < 7 * 86400000);
  const announcements = Array.isArray(data?.announcements) ? data.announcements.slice(0, 4) : [];

  const today = todayName();
  const holidayToday = holidayOn(holidays, new Date());
  const todayClasses = holidayToday ? [] : timetable.filter((e) => e.day_of_week === today).sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time));
  const next = getUpcomingClasses(timetable, new Date(), 1, holidays)[0];
  const semesterLabel = data?.selection?.semesters?.find((s) => Array.isArray(s.selectedCourseIds) && s.selectedCourseIds.length)?.semester_name || courses[0]?.semester || "";
  const yearLabel = data?.selection?.academicYear?.year_name || courses[0]?.academicYear || "";
  const section = courses.find((c) => c.sectionCode)?.sectionCode;
  const now = nowMinutes();

  return (
    <>
      <section className="ps-hero">
        <div style={{ position: "relative", zIndex: 1 }}>
          <span className="ps-hero-kicker"><Icon name="sparkle" size={14} />{[semesterLabel, yearLabel].filter(Boolean).join(" · ") || "Student dashboard"}</span>
          <h1>{greeting()}, {student.name?.split(" ")[0] || "there"}</h1>
          <p>
            {holidayToday ? `Today is a holiday (${holidayToday.title}). ` : todayClasses.length ? `You have ${todayClasses.length} class${todayClasses.length === 1 ? "" : "es"} today` : "No classes today"}
            {!holidayToday && dueSoon.length ? ` and ${dueSoon.length} assignment${dueSoon.length === 1 ? "" : "s"} due this week.` : !holidayToday ? "." : ""}
          </p>
          <div className="ps-hero-meta">
            <span className="ps-hero-chip"><Icon name="idcard" size={14} />{student.id}</span>
            {student.department && <span className="ps-hero-chip"><Icon name="graduation" size={14} />{student.department}</span>}
            {section && <span className="ps-hero-chip"><Icon name="users" size={14} />Section {section}</span>}
          </div>
        </div>
        <div className="ps-hero-side">
          <div className="ps-hero-ring">
            <Ring value={cgpa === null ? null : (cgpa / maxPoint) * 100} label={cgpa === null ? "—" : cgpa.toFixed(2)} sub={`of ${maxPoint.toFixed(2)}`} size={118} tone="#f3c06c" />
            CGPA
          </div>
          <div className="ps-hero-ring">
            <Ring value={overallAttendance} sub="present" size={118} tone={overallAttendance !== null && overallAttendance < minimum ? "#ff8c75" : "#6fe0aa"} />
            Attendance
          </div>
        </div>
      </section>

      {fee.due > 0 && (
        <Alert tone="warn" icon="wallet">
          <strong>{taka(fee.due)} in fees is outstanding.</strong> Clear it before the examination to download your admit card.{" "}
          <button type="button" className="ps-linkish" onClick={() => go("Fees")}>View invoices</button>
        </Alert>
      )}
      {overallAttendance !== null && overallAttendance < minimum && (
        <Alert tone="warn" icon="alert">
          <strong>Your attendance ({overallAttendance}%) is below the required {minimum}%.</strong> The admit card is blocked below this level.
        </Alert>
      )}

      <div className="ps-stats">
        <StatCard loading={loading} icon="courses" tone="leaf" label="Enrolled courses" value={courses.length} hint={`${courses.reduce((s, c) => s + c.credits, 0)} credits`} onClick={() => go("Courses")} />
        <StatCard loading={loading} icon="assignment" tone="blue" label="Assignments due" value={due.length} hint={dueSoon.length ? `${dueSoon.length} this week` : "Nothing urgent"} onClick={() => go("Assignments")} />
        <StatCard loading={loading} icon="exam" tone="violet" label="Upcoming exams" value={getUpcomingExams(data?.exams || [], new Date(), 999).length} hint={exams[0] ? `Next ${fmtDate(exams[0].date, { day: "numeric", month: "short" })}` : "None scheduled"} onClick={() => go("Exams")} />
        <StatCard loading={loading} icon="wallet" tone={fee.due > 0 ? "red" : "gold"} label="Outstanding fees" value={taka(fee.due)} hint={`${taka(fee.paid)} paid`} onClick={() => go("Fees")} />
      </div>

      <div className="ps-grid-main">
        <div className="ps-stack">
          <Card title="Today's schedule" subtitle={new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} icon="clock"
            action={<button type="button" className="ps-btn is-ghost is-sm" onClick={() => go("Timetable")}>Full routine</button>}>
            {holidayToday ? (
              <EmptyState icon="sun" title={`Holiday: ${holidayToday.title}`}>No classes are held today.</EmptyState>
            ) : todayClasses.length ? (
              <ul className="ps-list">
                {todayClasses.map((entry) => {
                  const live = now >= minutesOf(entry.start_time) && now < minutesOf(entry.end_time);
                  const done = now >= minutesOf(entry.end_time);
                  return (
                    <li key={entry.id}>
                      <span className={`ps-time-chip ${live ? "is-now" : ""}`}><strong>{hhmm(entry.start_time)}</strong><small>{hhmm(entry.end_time)}</small></span>
                      <div className="ps-list-main">
                        <strong>{entry.course_code} · {entry.course_name}</strong>
                        <span>{entry.teacher_name || "Teacher"} · {entry.room || "Room not set"}{entry.session_type === "lab" ? " · Lab" : ""}</span>
                      </div>
                      {live ? <Badge tone="good" dot>In progress</Badge> : done ? <Badge>Done</Badge> : <Badge tone="info">Upcoming</Badge>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState icon="calendar" title="No classes today">
                {next ? `Next: ${next.course_code} on ${next.upcomingAt.toLocaleDateString("en-GB", { weekday: "long" })} at ${hhmm(next.start_time)}.` : "Your published routine has no classes yet."}
              </EmptyState>
            )}
          </Card>

          <div className="ps-grid-2">
            <Card title="Attendance by course" subtitle={`Minimum required ${minimum}%`} icon="checkCircle"
              action={<button type="button" className="ps-linkish" onClick={() => go("Attendance")}>Details</button>}>
              {loading ? <Skeleton rows={4} /> : courses.length ? (
                <BarList threshold={minimum} items={courses.map((c) => ({ label: c.courseCode, title: c.courseName, value: c.attendance }))} />
              ) : <EmptyState icon="checkCircle" title="No courses yet" />}
            </Card>
            <Card title="GPA by semester" subtitle={cgpa === null ? "No graded semester yet" : `CGPA ${cgpa.toFixed(2)}`} icon="trend"
              action={<button type="button" className="ps-linkish" onClick={() => go("Results")}>Results</button>}>
              {loading ? <Skeleton rows={4} /> : semesters.length ? (
                <LineChart min={0} max={maxPoint} format={(v) => v.toFixed(1)} points={semesters.map((s) => ({ label: s.semester.replace("Semester ", "Sem "), value: s.gpa === null ? null : Math.round(s.gpa * 100) / 100 }))} />
              ) : <EmptyState icon="trend" title="No results yet" />}
            </Card>
          </div>

          <Card title="Course announcements" subtitle="Latest updates from your teachers" icon="megaphone"
            action={<button type="button" className="ps-linkish" onClick={() => go("Courses")}>All courses</button>}>
            {loading ? <Skeleton rows={3} /> : announcements.length ? (
              <ul className="ps-list">
                {announcements.map((a) => (
                  <li key={a.id}>
                    <Avatar name={a.teacherName} size={36} />
                    <div className="ps-list-main">
                      <strong>{a.title}</strong>
                      <span>{a.body}</span>
                    </div>
                    <span className="ps-list-side">{a.courseCode}<br />{timeAgo(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon="megaphone" title="No announcements">Your teachers have not posted anything yet.</EmptyState>}
          </Card>
        </div>

        <div className="ps-stack">
          <Card title="Due soon" icon="assignment" action={<button type="button" className="ps-linkish" onClick={() => go("Assignments")}>View all</button>}>
            {loading ? <Skeleton rows={3} /> : due.length ? (
              <ul className="ps-list">
                {due.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    <span className={`ps-item-icon ${a.state === "Overdue" ? "is-red" : "is-blue"}`} style={{ width: 38, height: 38 }}><Icon name="assignment" size={18} /></span>
                    <div className="ps-list-main"><strong>{a.title}</strong><span>{a.courseCode} · {fmtDateTime(a.dueAt)}</span></div>
                    <Badge tone={a.state === "Overdue" ? "bad" : "info"}>{dueText(a.dueAt)}</Badge>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon="checkCircle" title="All caught up">No assignment is waiting for you.</EmptyState>}
          </Card>

          <Card title="Upcoming exams" icon="exam" action={<button type="button" className="ps-linkish" onClick={() => go("AdmitCard")}>Admit card</button>}>
            {loading ? <Skeleton rows={3} /> : exams.length ? (
              <ul className="ps-list">
                {exams.map((e) => {
                  const d = new Date(`${String(e.date).slice(0, 10)}T00:00:00`);
                  return (
                    <li key={`${e.examId}-${e.code}-${e.date}`}>
                      <span className="ps-date-chip"><strong>{d.getDate()}</strong><small>{d.toLocaleDateString("en-GB", { month: "short" })}</small></span>
                      <div className="ps-list-main"><strong>{e.code} · {e.courseName}</strong><span>{e.examType || e.examName}{e.time ? ` · ${e.time}` : ""}{e.room ? ` · ${e.room}` : ""}</span></div>
                    </li>
                  );
                })}
              </ul>
            ) : <EmptyState icon="exam" title="No upcoming exams" />}
          </Card>

          <Card title="Fee status" icon="wallet" action={<button type="button" className="ps-linkish" onClick={() => go("Fees")}>Statement</button>}>
            {loading ? <Skeleton rows={3} /> : fee.amount > 0 ? (
              <Donut size={132} stroke={18} center={`${Math.round((fee.paid / fee.amount) * 100)}%`} sub="paid"
                data={[{ label: "Paid", value: Math.round(fee.paid), display: taka(fee.paid), color: "var(--ps-good)" }, { label: "Outstanding", value: Math.round(fee.due), display: taka(fee.due), color: "var(--ps-warn)" }]} />
            ) : <EmptyState icon="wallet" title="No invoices yet" />}
          </Card>
        </div>
      </div>
      {data?.failed > 0 && <p className="ps-meta ps-mt">Some sections could not be loaded. Refresh to try again.</p>}
    </>
  );
}

/* =========================== My courses =========================== */

export function MyCoursesPage({ go }) {
  const { data, loading, error, reload } = useApi("/student/courses");
  const [open, setOpen] = useState(null);
  const courses = data?.courses || [];
  const minimum = data?.minimumAttendance ?? 75;
  return (
    <>
      <PageHeader icon="courses" title="My courses" subtitle={courses.length ? `${courses.length} courses · ${courses.reduce((s, c) => s + c.credits, 0)} credits this semester` : "Courses you are enrolled in this semester"}
        actions={<button type="button" className="ps-btn is-ghost" onClick={() => go("Course Selection")}><Icon name="select" size={16} />Course registration</button>} />
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      {loading ? <Skeleton rows={5} height={26} /> : courses.length ? (
        <div className="ps-course-grid">
          {courses.map((c, i) => (
            <article className="ps-course" key={c.offeringId}>
              <div className={`ps-course-band band-${i % 6}`}>
                <strong>{c.courseCode}</strong>
                <small>{c.credits} credits · Section {c.sectionCode || "—"}</small>
              </div>
              <div className="ps-course-body">
                <h3>{c.courseName}</h3>
                <div className="ps-course-teacher">
                  <Avatar name={c.teacherName} size={34} />
                  <div><strong>{c.teacherName}</strong>{c.teacherDesignation}</div>
                </div>
                <div className="ps-course-meta">
                  <span>Attendance<strong style={{ color: c.attendance !== null && c.attendance < minimum ? "var(--ps-bad)" : undefined }}>{c.attendance === null ? "—" : `${c.attendance}%`}</strong></span>
                  <span>Materials<strong>{c.materials}</strong></span>
                  <span>Tasks<strong>{c.assignments}</strong></span>
                </div>
                <button type="button" className="ps-btn is-soft" onClick={() => setOpen(c)}>Open course <Icon name="chevronRight" size={16} /></button>
              </div>
            </article>
          ))}
        </div>
      ) : <Card><EmptyState icon="courses" title="No courses yet">Register for courses and wait for approval; they appear here once approved.</EmptyState></Card>}
      <CourseModal course={open} onClose={() => setOpen(null)} go={go} />
    </>
  );
}

function CourseModal({ course, onClose, go }) {
  const [tab, setTab] = useState("Announcements");
  const announcements = useApi(course ? "/student/announcements" : null);
  const materials = useApi(course ? "/student/materials" : null);
  useEffect(() => { if (course) setTab("Announcements"); }, [course]);
  if (!course) return null;
  const ann = (announcements.data || []).filter((a) => a.offeringId === course.offeringId);
  const mats = (materials.data || []).filter((m) => m.offeringId === course.offeringId);
  return (
    <Modal open wide title={`${course.courseCode} · ${course.courseName}`} onClose={onClose}
      footer={<><button type="button" className="ps-btn is-ghost" onClick={() => { onClose(); go("Assignments"); }}>Assignments</button><button type="button" className="ps-btn" onClick={onClose}>Close</button></>}>
      <div className="ps-row" style={{ marginBottom: 16 }}>
        <Avatar name={course.teacherName} size={44} />
        <div className="ps-list-main"><strong>{course.teacherName}</strong><span>{course.teacherDesignation} · <a href={`mailto:${course.teacherEmail}`}>{course.teacherEmail}</a></span></div>
      </div>
      <Tabs value={tab} onChange={setTab} items={[{ value: "Announcements", label: "Announcements", count: ann.length }, { value: "Materials", label: "Materials", count: mats.length }]} />
      {tab === "Announcements" && (announcements.loading ? <Skeleton /> : ann.length ? (
        <ul className="ps-list">{ann.map((a) => <li key={a.id}><div className="ps-list-main"><strong>{a.title}</strong><span style={{ whiteSpace: "pre-wrap" }}>{a.body}</span></div><span className="ps-list-side">{timeAgo(a.createdAt)}</span></li>)}</ul>
      ) : <EmptyState icon="megaphone" title="No announcements yet" />)}
      {tab === "Materials" && (materials.loading ? <Skeleton /> : mats.length ? <MaterialList items={mats} /> : <EmptyState icon="folder" title="No materials yet" />)}
    </Modal>
  );
}

/* =========================== Assignments =========================== */

export function AssignmentsPage() {
  const { data, loading, error, reload } = useApi("/student/assignments");
  const [tab, setTab] = useState("todo");
  const [submitFor, setSubmitFor] = useState(null);
  const [query, setQuery] = useState("");
  const notify = useToast();
  const all = Array.isArray(data) ? data : [];
  const groups = {
    todo: all.filter((a) => a.state === "Open" || a.state === "Overdue"),
    submitted: all.filter((a) => a.state === "Submitted"),
    graded: all.filter((a) => a.state === "Graded"),
    missed: all.filter((a) => a.state === "Missed" || a.state === "Closed"),
  };
  const shown = groups[tab].filter((a) => !query || `${a.title} ${a.courseCode} ${a.courseName}`.toLowerCase().includes(query.toLowerCase()));
  const graded = groups.graded;
  const avg = graded.length ? Math.round((graded.reduce((s, a) => s + a.submission.marks / a.maxMarks, 0) / graded.length) * 1000) / 10 : null;

  async function download(path, name) {
    try { await downloadFile(path, name); } catch (err) { notify(err.message, "error"); }
  }

  return (
    <>
      <PageHeader icon="assignment" title="Assignments" subtitle="Hand in your work, follow deadlines and read your teachers' feedback" />
      <div className="ps-stats">
        <StatCard loading={loading} icon="clock" tone="blue" label="To do" value={groups.todo.length} hint={groups.todo.filter((a) => a.state === "Overdue").length ? `${groups.todo.filter((a) => a.state === "Overdue").length} overdue` : "On track"} />
        <StatCard loading={loading} icon="send" tone="violet" label="Awaiting grade" value={groups.submitted.length} />
        <StatCard loading={loading} icon="award" tone="leaf" label="Graded" value={graded.length} hint={avg === null ? "" : `Average ${avg}%`} />
        <StatCard loading={loading} icon="alert" tone="red" label="Missed" value={groups.missed.length} />
      </div>
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      <div className="ps-row" style={{ marginBottom: 4 }}>
        <Tabs value={tab} onChange={setTab} items={[
          { value: "todo", label: "To do", count: groups.todo.length },
          { value: "submitted", label: "Submitted", count: groups.submitted.length },
          { value: "graded", label: "Graded", count: graded.length },
          { value: "missed", label: "Missed", count: groups.missed.length },
        ]} />
        <span className="ps-spacer" />
        <SearchInput value={query} onChange={setQuery} placeholder="Search assignments" />
      </div>
      {loading ? <Skeleton rows={4} height={60} /> : shown.length ? (
        <div className="ps-items">
          {shown.map((a) => (
            <article className="ps-item" key={a.id}>
              <span className={`ps-item-icon ${a.state === "Graded" ? "" : a.state === "Overdue" || a.state === "Missed" ? "is-red" : a.state === "Submitted" ? "is-violet" : "is-blue"}`}><Icon name="assignment" size={20} /></span>
              <div className="ps-item-main">
                <div className="ps-item-top">
                  <div>
                    <div className="ps-item-title">{a.title}</div>
                    <div className="ps-item-sub">{a.courseCode} · {a.courseName} · {a.teacherName}</div>
                  </div>
                  <Badge tone={STATE_TONE[a.state]} dot>{a.state}</Badge>
                </div>
                {a.instructions && <p className="ps-item-text">{a.instructions}</p>}
                <div className="ps-item-foot">
                  <span className="ps-meta"><Icon name="calendar" size={14} />Due {fmtDateTime(a.dueAt)}</span>
                  {(a.state === "Open" || a.state === "Overdue") && <span className="ps-meta" style={{ color: a.state === "Overdue" ? "var(--ps-bad)" : undefined }}><Icon name="clock" size={14} />{dueText(a.dueAt)}</span>}
                  <span className="ps-meta"><Icon name="award" size={14} />{a.maxMarks} marks</span>
                  {a.allowLate && <span className="ps-meta">Late accepted</span>}
                  <span className="ps-spacer" />
                  {a.hasAttachment && <button type="button" className="ps-btn is-ghost is-sm" onClick={() => download(`/student/assignments/${a.id}/file`, a.attachmentName)}><Icon name="download" size={15} />Brief</button>}
                  {a.submission?.fileName && <button type="button" className="ps-btn is-ghost is-sm" onClick={() => download(`/student/assignments/${a.id}/submission/file`, a.submission.fileName)}><Icon name="file" size={15} />My file</button>}
                  {(a.state === "Open" || a.state === "Overdue") && <button type="button" className="ps-btn is-sm" onClick={() => setSubmitFor(a)}><Icon name="upload" size={15} />Submit</button>}
                  {a.state === "Submitted" && a.allowResubmit && <button type="button" className="ps-btn is-soft is-sm" onClick={() => setSubmitFor(a)}><Icon name="refresh" size={15} />Resubmit</button>}
                </div>
                {a.submission && (
                  <p className="ps-meta" style={{ marginTop: 8 }}>
                    Submitted {fmtDateTime(a.submission.submittedAt)}{a.submission.late ? " · late" : ""}{a.submission.attempt > 1 ? ` · attempt ${a.submission.attempt}` : ""}
                  </p>
                )}
                {a.state === "Graded" && (
                  <div className="ps-feedback">
                    <strong>{a.submission.marks} / {a.maxMarks}</strong> ({Math.round((a.submission.marks / a.maxMarks) * 100)}%)
                    {a.submission.feedback && <> — {a.submission.feedback}</>}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Card><EmptyState icon={tab === "todo" ? "checkCircle" : "assignment"} title={tab === "todo" ? "Nothing to do right now" : "Nothing here"}>{tab === "todo" ? "New assignments from your teachers will appear here." : ""}</EmptyState></Card>
      )}
      <SubmitModal assignment={submitFor} onClose={() => setSubmitFor(null)} onDone={(msg) => { setSubmitFor(null); notify(msg); reload(); }} />
    </>
  );
}

function SubmitModal({ assignment, onClose, onDone }) {
  const [content, setContent] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setContent(assignment?.submission?.content || "");
    setFile(null);
    setError("");
  }, [assignment]);
  if (!assignment) return null;
  async function submit(event) {
    event.preventDefault();
    if (!content.trim() && !file && !assignment.submission?.fileName) { setError("Attach a file or write your answer."); return; }
    setBusy(true);
    setError("");
    const body = new FormData();
    body.append("content", content);
    if (file) body.append("file", file);
    try {
      const result = await apiCall(`/student/assignments/${assignment.id}/submission`, { method: "POST", body });
      onDone(result.message || "Submitted");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open title={`Submit: ${assignment.title}`} onClose={onClose}
      footer={<><button type="button" className="ps-btn is-ghost" onClick={onClose}>Cancel</button><button type="submit" form="ps-submit-form" className="ps-btn" disabled={busy}>{busy ? "Uploading…" : "Submit work"}</button></>}>
      <form id="ps-submit-form" onSubmit={submit} className="ps-stack" style={{ gap: 14 }}>
        <Alert tone={assignment.state === "Overdue" ? "warn" : "info"} icon="clock">
          Due {fmtDateTime(assignment.dueAt)} ({dueText(assignment.dueAt)}).{assignment.state === "Overdue" ? " This will be marked late." : ""}{assignment.allowResubmit ? " You can resubmit until it is graded." : " Only one submission is accepted."}
        </Alert>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Field label="Your answer (optional)"><textarea value={content} maxLength={20000} onChange={(e) => setContent(e.target.value)} placeholder="Write your answer or a note for your teacher" /></Field>
        <Field label="Attachment"><FilePicker file={file} onChange={setFile} /></Field>
        {assignment.submission?.fileName && !file && <p className="ps-meta">Current file: {assignment.submission.fileName} (kept unless you attach a new one)</p>}
      </form>
    </Modal>
  );
}

/* =========================== Materials =========================== */

const MATERIAL_ICON = { Notes: ["file", ""], Slides: ["grid", "is-blue"], Resource: ["link", "is-violet"], Video: ["eye", "is-red"], Other: ["folder", "is-gold"] };

export function MaterialList({ items }) {
  const notify = useToast();
  const weeks = new Map();
  for (const m of items) {
    const key = m.week ? `Week ${m.week}` : "General";
    if (!weeks.has(key)) weeks.set(key, []);
    weeks.get(key).push(m);
  }
  return (
    <div className="ps-stack" style={{ gap: 16 }}>
      {[...weeks.entries()].map(([week, list]) => (
        <div key={week}>
          <h3 className="ps-week">{week}</h3>
          <div className="ps-items">
            {list.map((m) => {
              const [icon, tone] = MATERIAL_ICON[m.type] || MATERIAL_ICON.Other;
              return (
                <article className="ps-item" key={m.id}>
                  <span className={`ps-item-icon ${tone}`}><Icon name={icon} size={20} /></span>
                  <div className="ps-item-main">
                    <div className="ps-item-top">
                      <div><div className="ps-item-title">{m.title}</div><div className="ps-item-sub">{m.courseCode} · {m.type}{m.fileName ? ` · ${m.fileName} ${fileSize(m.fileSize)}` : ""}</div></div>
                      <div className="ps-row">
                        {m.hasFile && <button type="button" className="ps-btn is-ghost is-sm" onClick={() => downloadFile(`/student/materials/${m.id}/file`, m.fileName).catch((e) => notify(e.message, "error"))}><Icon name="download" size={15} />Download</button>}
                        {m.link && <a className="ps-btn is-ghost is-sm" href={m.link} target="_blank" rel="noreferrer noopener"><Icon name="link" size={15} />Open link</a>}
                      </div>
                    </div>
                    {m.description && <p className="ps-item-text">{m.description}</p>}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function MaterialsPage() {
  const { data, loading, error, reload } = useApi("/student/materials");
  const [course, setCourse] = useState("all");
  const [query, setQuery] = useState("");
  const all = Array.isArray(data) ? data : [];
  const codes = [...new Set(all.map((m) => m.courseCode))];
  const shown = all.filter((m) => (course === "all" || m.courseCode === course) && (!query || `${m.title} ${m.description}`.toLowerCase().includes(query.toLowerCase())));
  return (
    <>
      <PageHeader icon="folder" title="Course materials" subtitle="Lecture notes, slides and resources shared by your teachers" />
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      <div className="ps-row" style={{ marginBottom: 16 }}>
        <Tabs value={course} onChange={setCourse} items={[{ value: "all", label: "All", count: all.length }, ...codes.map((c) => ({ value: c, label: c, count: all.filter((m) => m.courseCode === c).length }))]} />
        <span className="ps-spacer" />
        <SearchInput value={query} onChange={setQuery} placeholder="Search materials" />
      </div>
      {loading ? <Skeleton rows={4} height={56} /> : shown.length ? <MaterialList items={shown} /> : <Card><EmptyState icon="folder" title="No materials found">Materials your teachers upload appear here, organised by week.</EmptyState></Card>}
    </>
  );
}

/* =========================== Course evaluation =========================== */

const QUESTIONS = [
  ["rating_clarity", "Clarity", "The teacher explains ideas clearly"],
  ["rating_preparation", "Preparation", "Classes are well prepared and organised"],
  ["rating_engagement", "Engagement", "The teacher encourages questions and participation"],
  ["rating_fairness", "Fair assessment", "Marking and feedback are fair and timely"],
  ["rating_overall", "Overall", "Overall satisfaction with this course"],
];

export function EvaluationPage() {
  const { data, loading, error, reload } = useApi("/student/evaluations");
  const [active, setActive] = useState(null);
  const courses = data?.courses || [];
  const done = courses.filter((c) => c.submitted).length;
  return (
    <>
      <PageHeader icon="star" title="Course evaluation" subtitle="Anonymous feedback for each course. Your name is never stored with your answers." />
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      {data && !data.open && <Alert tone="info">Course evaluation is closed at the moment.</Alert>}
      <Card title="Your progress" icon="checkCircle" subtitle={`${done} of ${courses.length} courses evaluated`}>
        <div className="ps-progress" style={{ height: 10 }}><span style={{ width: `${courses.length ? (done / courses.length) * 100 : 0}%` }} /></div>
      </Card>
      <div className="ps-items ps-mt">
        {loading ? <Skeleton rows={4} height={50} /> : courses.map((c) => (
          <article className="ps-item" key={c.offeringId}>
            <span className={`ps-item-icon ${c.submitted ? "" : "is-gold"}`}><Icon name={c.submitted ? "checkCircle" : "star"} size={20} /></span>
            <div className="ps-item-main">
              <div className="ps-item-top">
                <div><div className="ps-item-title">{c.courseCode} · {c.courseName}</div><div className="ps-item-sub">{c.teacherName}</div></div>
                {c.submitted ? <Badge tone="good" dot>Submitted</Badge> : <button type="button" className="ps-btn is-sm" disabled={!data.open} onClick={() => setActive(c)}>Give feedback</button>}
              </div>
            </div>
          </article>
        ))}
      </div>
      <EvaluationModal course={active} onClose={() => setActive(null)} onDone={() => { setActive(null); reload(); }} />
    </>
  );
}

function EvaluationModal({ course, onClose, onDone }) {
  const [answers, setAnswers] = useState({});
  const [comments, setComments] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const notify = useToast();
  useEffect(() => { setAnswers({}); setComments(""); setError(""); }, [course]);
  if (!course) return null;
  const complete = QUESTIONS.every(([key]) => answers[key]);
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const result = await apiCall(`/student/evaluations/${course.offeringId}`, { method: "POST", body: { ...answers, comments } });
      notify(result.message);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open title={`Evaluate ${course.courseCode}`} onClose={onClose}
      footer={<><button type="button" className="ps-btn is-ghost" onClick={onClose}>Cancel</button><button type="button" className="ps-btn" disabled={!complete || busy} onClick={submit}>{busy ? "Sending…" : "Submit anonymously"}</button></>}>
      <Alert tone="info" icon="shield">Your answers are stored without your name or ID. Teachers only see averages once at least three students have answered.</Alert>
      {error && <ErrorNote>{error}</ErrorNote>}
      {QUESTIONS.map(([key, label, hint]) => (
        <div className="ps-rating-row" key={key}>
          <span>{label}<small>{hint}</small></span>
          <div className="ps-rating" role="radiogroup" aria-label={label}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={answers[key] === n} aria-label={`${n} of 5`} className={answers[key] >= n ? "is-on" : ""} onClick={() => setAnswers({ ...answers, [key]: n })}>
                <Icon name="star" size={18} />
              </button>
            ))}
          </div>
        </div>
      ))}
      <Field label="Comments (optional)" wide><textarea maxLength={2000} value={comments} onChange={(e) => setComments(e.target.value)} placeholder="What worked well? What could be better?" /></Field>
    </Modal>
  );
}

/* =========================== Admit card =========================== */

export function AdmitCardPage({ student }) {
  const { data, loading, error, reload } = useApi("/student/admit-cards");
  const notify = useToast();
  const cards = data?.cards || [];
  function print(card) {
    const rows = card.papers.map((p) => `<tr><td>${esc(p.courseCode)}</td><td>${esc(p.courseName)}</td><td class="num">${esc(p.credits)}</td><td>${esc(p.date ? fmtDate(p.date) : "To be announced")}</td><td>${esc(p.startTime ? `${p.startTime} – ${p.endTime}` : "")}</td><td>${esc(p.room || "")}</td></tr>`).join("");
    const ok = printDocument({
      title: `Admit card ${student.id}`,
      heading: "Admit card",
      subtitle: card.examName,
      body: `<div class="info">
        <div><span>Name:</span> <b>${esc(student.name)}</b></div><div><span>Student ID:</span> <b>${esc(student.id)}</b></div>
        <div><span>Department:</span> ${esc(student.department || "")}</div><div><span>Program:</span> ${esc(student.course || "")}</div>
        <div><span>Examination:</span> ${esc(card.examName)}</div><div><span>Dates:</span> ${esc(fmtDate(card.startDate))} – ${esc(fmtDate(card.endDate))}</div></div>
        <h2>Papers</h2><table><thead><tr><th>Code</th><th>Course</th><th class="num">Credits</th><th>Date</th><th>Time</th><th>Room</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="note">Bring this admit card and your university ID card to every paper. Arrive 15 minutes early. Electronic devices are not allowed in the hall.</div>
        <div class="sign"><div>Student</div><div>Head of Department</div><div>Controller of Examinations</div></div>`,
    });
    if (!ok) notify("Allow pop-ups for this site to print the admit card.", "error");
  }
  return (
    <>
      <PageHeader icon="ticket" title="Admit card" subtitle="Download your admit card once your fees are clear and your attendance meets the minimum" />
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      {data && (
        <div className="ps-stats">
          <StatCard icon="checkCircle" tone={data.attendance !== null && data.attendance < data.minimumAttendance ? "red" : "leaf"} label="Your attendance" value={data.attendance === null ? "—" : `${data.attendance}%`} hint={`Minimum ${data.minimumAttendance}%`} />
          <StatCard icon="ticket" tone="violet" label="Examinations" value={cards.length} hint={`${cards.filter((c) => c.eligible).length} cards available`} />
        </div>
      )}
      {loading ? <Skeleton rows={4} height={40} /> : cards.length ? (
        <div className="ps-stack">
          {cards.map((card) => (
            <section className="ps-admit" key={card.examId}>
              <div className="ps-admit-head">
                <div>
                  <Badge tone="violet">{card.examType}</Badge>
                  <h2 style={{ fontSize: 20, marginTop: 8 }}>{card.examName}</h2>
                  <p className="ps-meta"><Icon name="calendar" size={14} />{fmtDate(card.startDate)} – {fmtDate(card.endDate)} · {card.papers.length} papers</p>
                </div>
                <div className="ps-row">
                  {card.eligible ? <Badge tone="good" dot>{card.overridden ? "Allowed by the office" : "Eligible"}</Badge> : <Badge tone="bad" dot>Blocked</Badge>}
                  <button type="button" className="ps-btn" disabled={!card.eligible} onClick={() => print(card)}><Icon name="printer" size={16} />Download / print</button>
                </div>
              </div>
              {!card.eligible && (
                <Alert tone="warn" icon="lock">
                  <strong>Your admit card is blocked.</strong>
                  <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{card.reasons.map((r) => <li key={r.code}>{r.message}</li>)}</ul>
                  Contact the accounts or examination office if you believe this is wrong.
                </Alert>
              )}
              {card.overridden && card.overrideReason && <Alert tone="info">Allowed by the examination office: {card.overrideReason}</Alert>}
              <div className="ps-table-wrap">
                <table className="ps-table">
                  <thead><tr><th>Course</th><th>Date</th><th>Time</th><th>Room</th></tr></thead>
                  <tbody>
                    {card.papers.map((p) => (
                      <tr key={p.courseCode}>
                        <td><strong>{p.courseCode}</strong> · {p.courseName}</td>
                        <td>{p.date ? fmtDate(p.date, { weekday: "short", day: "numeric", month: "short" }) : "To be announced"}</td>
                        <td>{p.startTime ? `${p.startTime} – ${p.endTime}` : "—"}</td>
                        <td>{p.room || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      ) : <Card><EmptyState icon="ticket" title="No upcoming examination">Admit cards appear here when an examination is scheduled for your courses.</EmptyState></Card>}
    </>
  );
}

/* =========================== ID card =========================== */

export function IdCardPage({ photo }) {
  const { data, loading, error, reload } = useApi("/student/id-card");
  const [qr, setQr] = useState("");
  const notify = useToast();
  useEffect(() => {
    if (!data?.verification) return;
    QRCode.toDataURL(data.verification, { margin: 0, width: 240, color: { dark: "#0f3b2e", light: "#ffffff" } }).then(setQr).catch(() => setQr(""));
  }, [data]);

  function print() {
    const ok = printDocument({
      title: `ID card ${data.studentId}`,
      heading: "Student identity card",
      subtitle: `Valid until ${fmtDate(data.validUntil)}`,
      css: `.card{width:86mm;height:54mm;border-radius:4mm;padding:4mm;color:#fff;background:linear-gradient(135deg,#0f3b2e,#226b52);display:flex;flex-direction:column;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .card .t{font-weight:800;font-size:12px}.card .t small{display:block;font-size:7px;letter-spacing:.1em;color:#bcd6ca}
        .card .b{display:flex;gap:3mm;align-items:center;margin-top:auto}.card .p{width:17mm;height:21mm;border-radius:2mm;background:rgba(255,255,255,.15);overflow:hidden;display:grid;place-items:center;font-size:18px;font-weight:800}
        .card .p img{width:100%;height:100%;object-fit:cover}.card .i{flex:1;font-size:8px;line-height:1.35}.card .i b{font-size:11px;display:block}.card .q{width:18mm;height:18mm;background:#fff;padding:1mm;border-radius:1.5mm}.card .q img{width:100%;height:100%}`,
      body: `<div class="card"><div class="t">GREENFIELD UNIVERSITY<small>STUDENT IDENTITY CARD</small></div><div class="b">
        <div class="p">${photo ? `<img src="${photo}">` : esc((data.name || "").split(" ").map((s) => s[0]).join("").slice(0, 2))}</div>
        <div class="i"><b>${esc(data.name)}</b>${esc(data.studentId)}<br>${esc(data.departmentCode || "")} · ${esc(data.program || "")}<br>Blood group: — · Valid until ${esc(fmtDate(data.validUntil))}</div>
        <div class="q">${qr ? `<img src="${qr}">` : ""}</div></div></div>`,
    });
    if (!ok) notify("Allow pop-ups for this site to print the card.", "error");
  }

  return (
    <>
      <PageHeader icon="idcard" title="Digital ID card" subtitle="Show this card on campus. The QR code lets staff verify you against the university registry."
        actions={data && <button type="button" className="ps-btn is-ghost" onClick={print}><Icon name="printer" size={16} />Print</button>} />
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      {loading || !data ? <Skeleton rows={4} height={30} /> : (
        <div className="ps-grid-2" style={{ alignItems: "start" }}>
          <div className="ps-stack" style={{ alignItems: "center" }}>
            <div className="ps-idcard">
              <div className="ps-idcard-top">
                <span className="ps-brand-mark"><svg viewBox="0 0 32 32" width="18" height="18"><path d="M16 3 4 9v2h24V9L16 3zM6 13v10h3V13H6zm6 0v10h3V13h-3zm5 0v10h3V13h-3zm6 0v10h3V13h-3zM4 25v3h24v-3H4z" fill="currentColor" /></svg></span>
                <div><strong>Greenfield University</strong><small>Student identity card</small></div>
              </div>
              <div className="ps-idcard-body">
                <div className="ps-idcard-photo">{photo ? <img src={photo} alt="" /> : (data.name || "?").split(" ").map((s) => s[0]).join("").slice(0, 2)}</div>
                <div className="ps-idcard-info">
                  <strong>{data.name}</strong>
                  <span>{data.department}</span>
                  <span>{data.program}</span>
                  <span className="ps-idcard-id">{data.studentId}</span>
                </div>
                <div className="ps-idcard-qr">{qr && <img src={qr} alt={`QR code for ${data.studentId}`} />}</div>
              </div>
              <div className="ps-idcard-foot"><span>{data.semester || ""}{data.section ? ` · Section ${data.section}` : ""}</span><span>Valid until {fmtDate(data.validUntil, { month: "short", year: "numeric" })}</span></div>
            </div>
            {!photo && <Alert tone="info" icon="user">Add a profile photo from <strong>My profile</strong> to complete your card.</Alert>}
          </div>
          <Card title="Card details" icon="shield">
            <dl className="ps-dl">
              <div><dt>Student ID</dt><dd>{data.studentId}</dd></div>
              <div><dt>Status</dt><dd><Badge tone={String(data.status).toLowerCase() === "active" ? "good" : "warn"} dot>{data.status}</Badge></dd></div>
              <div><dt>Department</dt><dd>{data.department || "—"}</dd></div>
              <div><dt>Program</dt><dd>{data.program || "—"}</dd></div>
              <div><dt>Semester</dt><dd>{data.semester || "—"}</dd></div>
              <div><dt>Section</dt><dd>{data.section || "—"}</dd></div>
              <div><dt>Valid until</dt><dd>{fmtDate(data.validUntil)}</dd></div>
              <div><dt>Email</dt><dd>{data.email}</dd></div>
            </dl>
          </Card>
        </div>
      )}
    </>
  );
}

/* =========================== Profile =========================== */

export function ProfilePage({ student, photo, onPhotoChange, courses = [] }) {
  const { data, loading, error, reload } = useApi("/student/id-card");
  const [busy, setBusy] = useState(false);
  const notify = useToast();
  async function upload(file) {
    if (!file) return;
    if (file.size > 2 * 1048576) { notify("The photo must be 2 MB or smaller.", "error"); return; }
    setBusy(true);
    const body = new FormData();
    body.append("file", file);
    try {
      await apiCall("/student/photo", { method: "POST", body });
      notify("Profile photo updated");
      onPhotoChange?.();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }
  const d = data || {};
  return (
    <>
      <PageHeader icon="user" title="My profile" subtitle="Your personal, academic and guardian information" />
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      <section className="ps-card" style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap", marginBottom: 18 }}>
        <Avatar name={student.name} src={photo} size={92} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <h2 style={{ fontSize: 22 }}>{student.name}</h2>
          <p className="ps-meta" style={{ fontSize: 14 }}>{student.id} · {student.department}</p>
          <div className="ps-row" style={{ marginTop: 10 }}>
            <Badge tone="good" dot>{student.status}</Badge>
            <Badge tone="info">{student.year}</Badge>
            {d.section && <Badge>Section {d.section}</Badge>}
          </div>
        </div>
        <label className="ps-btn is-ghost" style={{ cursor: busy ? "wait" : "pointer" }}>
          <Icon name="upload" size={16} />{busy ? "Uploading…" : photo ? "Change photo" : "Upload photo"}
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy} onChange={(e) => upload(e.target.files[0])} />
        </label>
      </section>
      {loading ? <Skeleton rows={6} /> : (
        <div className="ps-grid-2">
          <Card title="Personal information" icon="user">
            <dl className="ps-dl">
              <div><dt>Full name</dt><dd>{d.name || student.name}</dd></div>
              <div><dt>Date of birth</dt><dd>{d.dateOfBirth ? fmtDate(d.dateOfBirth) : "—"}</dd></div>
              <div><dt>Gender</dt><dd>{d.gender || "—"}</dd></div>
              <div><dt>Phone</dt><dd>{d.phone || student.phone || "—"}</dd></div>
              <div><dt>Email</dt><dd>{d.email || student.email}</dd></div>
              <div><dt>Address</dt><dd>{d.address || "—"}</dd></div>
            </dl>
          </Card>
          <Card title="Academic and guardian" icon="graduation">
            <dl className="ps-dl">
              <div><dt>Program</dt><dd>{student.course || "—"}</dd></div>
              <div><dt>Department</dt><dd>{student.department || "—"}</dd></div>
              <div><dt>Current semester</dt><dd>{d.semester || "—"}</dd></div>
              <div><dt>Year</dt><dd>{student.year || "—"}</dd></div>
              <div><dt>Guardian</dt><dd>{d.guardianName || "—"}</dd></div>
              <div><dt>Guardian phone</dt><dd>{d.guardianPhone || "—"}</dd></div>
            </dl>
          </Card>
        </div>
      )}
      <Card className="ps-mt" title="Registered courses" icon="courses" pad={false}>
        <div className="ps-table-wrap">
          <table className="ps-table">
            <thead><tr><th>Code</th><th>Course</th><th>Teacher</th><th className="is-num">Credits</th></tr></thead>
            <tbody>
              {courses.length ? courses.map((c) => <tr key={c.code}><td><strong>{c.code}</strong></td><td>{c.name}</td><td>{c.teacher || "—"}</td><td className="is-num">{c.credit}</td></tr>)
                : <tr><td colSpan={4}><EmptyState icon="courses" title="No courses" /></td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="ps-meta ps-mt"><Icon name="info" size={14} />To correct personal details, contact the registrar's office.</p>
    </>
  );
}

/* =========================== Transcript =========================== */

export function TranscriptPage({ student, maxPoint = 5 }) {
  const { data, loading, error, reload } = useApi("/my/results");
  const notify = useToast();
  const rows = Array.isArray(data) ? data : [];
  const semesters = useMemo(() => bySemester(rows), [rows]);
  const overall = gpaOf(rows);
  const credits = rows.filter((r) => r.in_gpa !== false && Number(r.point) > 0).reduce((s, r) => s + Number(r.credit || 0), 0);

  function print() {
    const body = `<div class="info">
      <div><span>Name:</span> <b>${esc(student.name)}</b></div><div><span>Student ID:</span> <b>${esc(student.id)}</b></div>
      <div><span>Program:</span> ${esc(student.course || "")}</div><div><span>Department:</span> ${esc(student.department || "")}</div></div>
      ${semesters.map((s) => `<h2>${esc(s.semester)}</h2><table><thead><tr><th>Code</th><th>Course</th><th class="num">Credit</th><th class="num">Marks</th><th>Grade</th><th class="num">Point</th></tr></thead><tbody>
      ${s.rows.map((r) => `<tr><td>${esc(r.course_code)}</td><td>${esc(r.course_name)}${r.in_gpa === false ? " <i>(not in GPA)</i>" : ""}</td><td class="num">${esc(r.credit)}</td><td class="num">${esc(r.marks)}${r.max_marks ? ` / ${esc(r.max_marks)}` : ""}</td><td>${esc(r.grade || "")}</td><td class="num">${r.point === undefined ? "" : Number(r.point).toFixed(2)}</td></tr>`).join("")}
      <tr><td colspan="5" class="num"><b>Semester GPA</b></td><td class="num"><b>${s.gpa === null ? "—" : s.gpa.toFixed(2)}</b></td></tr></tbody></table>`).join("")}
      <div class="summary"><div><strong>${overall.gpa === null ? "—" : overall.gpa.toFixed(2)}</strong>CGPA (out of ${maxPoint.toFixed(2)})</div><div><strong>${overall.credits}</strong>Credits counted</div><div><strong>${semesters.length}</strong>Semesters</div></div>
      <div class="note">Unofficial transcript printed from the student portal. An official transcript carries the registrar's seal.</div>
      <div class="sign"><div>Prepared by</div><div>Checked by</div><div>Controller of Examinations</div></div>`;
    if (!printDocument({ title: `Transcript ${student.id}`, heading: "Academic transcript", subtitle: student.id, body })) notify("Allow pop-ups for this site to print the transcript.", "error");
  }

  return (
    <>
      <PageHeader icon="award" title="Transcript" subtitle="Your full academic record, semester by semester"
        actions={rows.length > 0 && <button type="button" className="ps-btn" onClick={print}><Icon name="download" size={16} />Download PDF</button>} />
      <ErrorNote onRetry={reload}>{error}</ErrorNote>
      <div className="ps-stats">
        <StatCard loading={loading} icon="award" tone="gold" label="CGPA" value={overall.gpa === null ? "—" : overall.gpa.toFixed(2)} hint={`out of ${maxPoint.toFixed(2)}`} />
        <StatCard loading={loading} icon="courses" tone="leaf" label="Credits earned" value={credits} />
        <StatCard loading={loading} icon="calendar" tone="blue" label="Semesters" value={semesters.length} />
        <StatCard loading={loading} icon="chart" tone="violet" label="Courses" value={rows.length} />
      </div>
      {loading ? <Skeleton rows={6} /> : semesters.length ? (
        <div className="ps-stack">
          {semesters.map((s) => (
            <Card key={s.semester} pad={false} title={s.semester} icon="book" subtitle={`${s.rows.length} courses · ${s.credits} credits in GPA`}
              action={<Badge tone="good">GPA {s.gpa === null ? "—" : s.gpa.toFixed(2)}</Badge>}>
              <div className="ps-table-wrap">
                <table className="ps-table">
                  <thead><tr><th>Code</th><th>Course</th><th className="is-num">Credit</th><th className="is-num">Marks</th><th>Grade</th><th className="is-num">Point</th></tr></thead>
                  <tbody>
                    {s.rows.map((r) => (
                      <tr key={`${r.course_code}-${r.semester}`}>
                        <td><strong>{r.course_code}</strong></td>
                        <td>{r.course_name}{r.in_gpa === false && <> <Badge tone="warn">{r.status || "Not in GPA"}</Badge></>}</td>
                        <td className="is-num">{r.credit}</td>
                        <td className="is-num">{r.marks}{r.max_marks ? ` / ${r.max_marks}` : ""}</td>
                        <td><Badge tone={r.grade === "F" ? "bad" : String(r.grade).startsWith("A") ? "good" : "info"}>{r.grade}</Badge></td>
                        <td className="is-num">{r.point === undefined ? "—" : Number(r.point).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      ) : <Card><EmptyState icon="award" title="No published results yet" /></Card>}
    </>
  );
}
