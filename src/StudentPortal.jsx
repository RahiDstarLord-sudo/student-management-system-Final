import { useCallback, useEffect, useMemo, useState } from "react";
import "./StudentPortal.css";
import { API_ORIGIN } from "./services/apiConfig";
import { printReceipt } from "./feeReceipt";
import { printTimetable } from "./timetablePrint";
import { downloadXlsx, timetableSheets } from "./xlsxExport";
import { getFeeSummary } from "./studentDashboardData.mjs";
import PortalShell, { useHashView } from "./portal/PortalShell";
import { Alert, Badge, Card, EmptyState, ErrorNote, PageHeader, Progress, Skeleton, StatCard, apiCall, fetchObjectUrl } from "./portal/ui";
import { AdmitCardPage, AssignmentsPage, EvaluationPage, IdCardPage, MaterialsPage, MyCoursesPage, ProfilePage, StudentDashboard, TranscriptPage } from "./student/StudentPages";
import { AnnouncementList, NotificationList } from "./NotificationCenter";

// Talks to the backend with the login token and returns the JSON answer
async function api(path, options = {}) {
  const token = localStorage.getItem("token");

  const response = await fetch(`${API_ORIGIN}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }

  return data;
}

/* ---------- Reference data ---------- */

const PERIODS = ["09:00 - 10:00", "10:00 - 11:00", "11:15 - 12:15", "12:15 - 01:15"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];

const ROUTINE = {};

const EXAMS = [];

const LEAVE_TYPES = ["Sick leave", "Casual leave", "Family event", "Other"];

const BOOKS = [];

const FINE_PER_DAY = 5;

function daysBetween(fromIso, toIso) {
  const a = new Date(fromIso + "T00:00:00");
  const b = new Date(toIso + "T00:00:00");
  return Math.round((b - a) / 86400000) + 1;
}

function bookState(b) {
  if (b.returned) return "Returned";
  const left = daysFromToday(b.due);
  if (left < 0) return "Overdue";
  if (left <= 3) return "Due soon";
  return "Issued";
}

function bookFine(b) {
  if (b.returned) return 0;
  const left = daysFromToday(b.due);
  return left < 0 ? Math.abs(left) * FINE_PER_DAY : 0;
}

function fmtDate(iso) {
  return new Date(iso + "T00:00:00").toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function daysFromToday(iso) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(iso + "T00:00:00");
  return Math.round((target - today) / 86400000);
}

/* ---------- Helper functions ---------- */

function taka(n) {
  const v = Number(n) || 0;
  return "৳" + v.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
}

function formatFeeDate(value) {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en", { day: "2-digit", month: "short", year: "numeric" });
}

// Rows marked in_gpa: false (Final pending, Midterm result missing, examination types outside
// the course mark) are shown but carry no credit into GPA, CGPA or credit totals.
function gpaCredit(row) {
  return row.in_gpa === false ? 0 : Number(row.credit || 0);
}

function calcGpa(rows) {
  const credits = rows.reduce((sum, row) => sum + gpaCredit(row), 0);
  const points = rows.reduce(
    (sum, row) => sum + Number(row.point || 0) * gpaCredit(row),
    0
  );
  return credits ? points / credits : null;
}

// GPA with no counted credit (for example every Final still pending) is shown as "--", not 0.00.
function gpaText(value) {
  return value === null || value === undefined ? "--" : value.toFixed(2);
}

function courseName(code, courses) {
  const found = courses.find((course) => course.code === code);
  return found ? found.name : code;
}

function buildCalendar() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();
  const cells = [];

  for (let i = 0; i < firstDay; i++) cells.push(null);

  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(year, month, d).getDay();
    let status = "present";

    if (dow === 5 || dow === 6) status = "holiday";
    else if (d > now.getDate()) status = "upcoming";
    else if (d % 7 === 3) status = "absent";
    else if (d % 9 === 0) status = "late";

    cells.push({ day: d, status });
  }

  const label = now.toLocaleString("en", { month: "long", year: "numeric" });
  return { cells, label };
}

/* ---------- Main component ---------- */

const STUDENT_NAV = [
  { label: "Overview", items: [{ key: "Dashboard", label: "Dashboard", icon: "dashboard" }] },
  {
    label: "Academics",
    items: [
      { key: "Courses", label: "My courses", icon: "courses" },
      { key: "Course Selection", label: "Course registration", icon: "select" },
      { key: "Timetable", label: "Class routine", icon: "calendar" },
      { key: "Attendance", label: "Attendance", icon: "checkCircle" },
      { key: "Assignments", label: "Assignments", icon: "assignment" },
      { key: "Materials", label: "Course materials", icon: "folder" },
    ],
  },
  {
    label: "Exams & results",
    items: [
      { key: "Exams", label: "Examinations", icon: "exam" },
      { key: "AdmitCard", label: "Admit card", icon: "ticket" },
      { key: "Results", label: "Results", icon: "chart" },
      { key: "Transcript", label: "Transcript", icon: "award" },
    ],
  },
  {
    label: "Services",
    items: [
      { key: "Fees", label: "Fees & payments", icon: "wallet" },
      { key: "Leave", label: "Leave", icon: "leave" },
      { key: "Evaluation", label: "Course evaluation", icon: "star" },
      { key: "Library", label: "Library", icon: "library" },
      { key: "Notices", label: "Messages & notices", icon: "bell", notifications: true },
    ],
  },
  {
    label: "Account",
    items: [
      { key: "IdCard", label: "Digital ID card", icon: "idcard" },
      { key: "Profile", label: "My profile", icon: "user" },
      { key: "Password", label: "Password", icon: "lock" },
    ],
  },
];

const STUDENT_KEYS = STUDENT_NAV.flatMap((group) => group.items.map((item) => item.key));

function StudentPortal({ user, onLogout }) {
  const [courses, setCourses] = useState([]);
  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useHashView("Dashboard", STUDENT_KEYS);
  const [timetable, setTimetable] = useState([]);
  const [timetableLoading, setTimetableLoading] = useState(true);
  const [timetableError, setTimetableError] = useState("");
  const [holidays, setHolidays] = useState([]);
  const [photo, setPhoto] = useState(null);
  const [photoVersion, setPhotoVersion] = useState(0);
  const [badges, setBadges] = useState({ assignments: 0, feesDue: 0, evaluations: 0 });

  useEffect(() => {
    let active = true;
    let url = null;
    fetchObjectUrl("/student/photo").then((value) => {
      url = value;
      if (active) setPhoto(value);
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [photoVersion]);

  useEffect(() => {
    let active = true;
    Promise.allSettled([apiCall("/student/assignments"), apiCall("/my/fees"), apiCall("/student/evaluations")]).then(([a, f, e]) => {
      if (!active) return;
      setBadges({
        assignments: a.status === "fulfilled" && Array.isArray(a.value) ? a.value.filter((x) => x.state === "Open" || x.state === "Overdue").length : 0,
        feesDue: f.status === "fulfilled" ? getFeeSummary(Array.isArray(f.value) ? f.value : []).due : 0,
        evaluations: e.status === "fulfilled" && e.value?.open ? (e.value.courses || []).filter((c) => !c.submitted).length : 0,
      });
    });
    return () => { active = false; };
  }, [tab]);

  useEffect(() => {
    let active = true;
    api("/api/my/holidays")
      .then((data) => { if (active) setHolidays(Array.isArray(data?.holidays) ? data.holidays : []); })
      .catch(() => { if (active) setHolidays([]); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;

    api("/api/student/timetable")
      .then((data) => {
        if (active) {
          setTimetable(Array.isArray(data?.timetable) ? data.timetable : []);
          setTimetableError("");
        }
      })
      .catch((err) => {
        if (active) setTimetableError(err.message || "Unable to load your timetable.");
      })
      .finally(() => {
        if (active) setTimetableLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("token");

    if (!token) {
      onLogout();
      return;
    }

    fetch(`${API_ORIGIN}/api/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load profile");
        return res.json();
      })
      .then((data) => {
        setStudent(data);
        setLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setError("Could not load your profile");
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    let active = true;

    api("/api/courses")
      .then((data) => {
        if (active) {
          setCourses(
            Array.isArray(data)
              ? data.map((course) => ({
                  id: course.id,
                  semesterId: course.semester_id,
                  code: course.course_code,
                  name: course.course_name,
                  teacher: course.teacher,
                  credit: course.credits,
                }))
              : []
          );
        }
      })
      .catch((err) => {
        console.error("Failed to load courses:", err);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="ps-boot" role="status">
        <span className="ps-boot-mark">G</span>
        <p>Loading your portal…</p>
      </div>
    );
  }

  if (error || !student) {
    return (
      <div className="login-page">
        <div className="login-card">
          <p style={{ color: "red" }}>{error || "Something went wrong"}</p>
          <button className="button button-outline" onClick={onLogout}>
            Log out
          </button>
        </div>
      </div>
    );
  }

  const nav = STUDENT_NAV.map((group) => ({
    ...group,
    items: group.items.map((item) => {
      if (item.key === "Assignments" && badges.assignments) return { ...item, badge: badges.assignments, badgeTone: "warn" };
      if (item.key === "Fees" && badges.feesDue > 0) return { ...item, badge: "Due", badgeTone: "bad" };
      if (item.key === "Evaluation" && badges.evaluations) return { ...item, badge: badges.evaluations };
      return item;
    }),
  }));

  const myCourses = courses.filter((course) => timetable.some((entry) => Number(entry.course_id) === Number(course.id)));

  return (
    <PortalShell
      portalLabel="Student Portal"
      nav={nav}
      active={tab}
      onNavigate={setTab}
      onLogout={onLogout}
      notificationsKey={tab}
      user={{ name: student.name, code: student.id, subtitle: `${student.id} · ${student.department || "Student"}`, photo }}
      profileItems={[
        { key: "Profile", label: "My profile", icon: "user" },
        { key: "IdCard", label: "Digital ID card", icon: "idcard" },
        { key: "Password", label: "Change password", icon: "lock" },
      ]}
    >
      <div className="sp-content">
        {tab === "Dashboard" && <StudentDashboard student={student} timetable={timetable} holidays={holidays} go={setTab} />}
        {tab === "Courses" && <MyCoursesPage go={setTab} />}
        {tab === "Assignments" && <AssignmentsPage />}
        {tab === "Materials" && <MaterialsPage />}
        {tab === "Evaluation" && <EvaluationPage />}
        {tab === "AdmitCard" && <AdmitCardPage student={student} />}
        {tab === "IdCard" && <IdCardPage photo={photo} />}
        {tab === "Transcript" && <TranscriptPage student={student} />}
        {tab === "Profile" && <ProfilePage student={student} photo={photo} onPhotoChange={() => setPhotoVersion((n) => n + 1)} courses={myCourses.length ? myCourses : courses.filter((c) => c.code)} />}
        {tab === "Course Selection" && <CourseSelectionTab />}
        {tab === "Attendance" && <AttendanceTab />}
        {tab === "Results" && <ResultsTab student={student} />}
        {tab === "Timetable" && <TimetableTab timetable={timetable} loading={timetableLoading} error={timetableError} holidays={holidays} student={student} />}
        {tab === "Exams" && <ExamsTab student={student} courses={courses} />}
        {tab === "Leave" && <LeaveTab />}
        {tab === "Library" && <LibraryTab />}
        {tab === "Fees" && <FeesTab student={student} />}
        {tab === "Notices" && <NoticesTab />}
        {tab === "Password" && <PasswordTab />}
      </div>
    </PortalShell>
  );
}


// While a request is pending, the courses already approved stay ticked next to the requested ones.
function shownCourseIds(semester) {
  if (!semester) return [];
  const approved = semester.selectedCourseIds || [];
  return semester.requestStatus === "Pending"
    ? [...new Set([...approved, ...(semester.pendingCourseIds || [])])]
    : approved;
}

function CourseSelectionTab() {
  const [data, setData] = useState(null);
  const [semesterId, setSemesterId] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [rules, setRules] = useState({ maxCredits: null, prerequisites: {}, passed: [], seats: {}, progress: [] });

  useEffect(() => {
    apiCall("/student/registration-rules").then(setRules).catch(() => {});
  }, []);

  useEffect(() => {
    api("/api/student/course-selection")
      .then((result) => {
        setData(result);

        if (result.semesters?.length) {
          // Open the semester the student is registered in (or has a request for), else the first.
          const first =
            result.semesters.find((item) => !item.locked && ((item.selectedCourseIds || []).length || item.requestStatus === "Pending")) ||
            result.semesters.find((item) => Number(item.id) === Number(result.currentSemesterId)) ||
            result.semesters.find((item) => !item.locked) ||
            result.semesters[0];
          setSemesterId(String(first.id));
          setSelectedIds(shownCourseIds(first));
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const semester = data?.semesters?.find(
    (item) => String(item.id) === semesterId
  );

  const isPending = semester?.requestStatus === "Pending";

  function changeSemester(value) {
    setSemesterId(value);
    const selected = data.semesters.find(
      (item) => String(item.id) === value
    );

    setSelectedIds(shownCourseIds(selected));
    setMessage("");
    setError("");
  }

  function toggleCourse(courseId) {
    if (isPending || saving) return;

    setSelectedIds((previous) =>
      previous.includes(Number(courseId))
        ? previous.filter((id) => id !== Number(courseId))
        : [...previous, Number(courseId)]
    );
    setMessage("");
  }

  async function saveSelection() {
    if (!semesterId || isPending || selectedIds.length === 0) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const result = await api("/api/student/course-selection", {
        method: "PUT",
        body: JSON.stringify({
          semesterId: Number(semesterId),
          courseIds: selectedIds,
        }),
      });

      const submittedCourseIds = result.pendingCourseIds || selectedIds;

      setSelectedIds(shownCourseIds({ ...semester, requestStatus: "Pending", pendingCourseIds: submittedCourseIds }));
      setData((previous) => ({
        ...previous,
        semesters: previous.semesters.map((item) =>
          String(item.id) === semesterId
            ? {
                ...item,
                requestStatus: result.status || "Pending",
                requestId: result.requestId || null,
                pendingCourseIds: submittedCourseIds,
              }
            : item
        ),
      }));

      setMessage(
        result.message || "Course selection submitted for admin approval."
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <><PageHeader icon="select" title="Course registration" /><Skeleton rows={5} height={28} /></>;

  if (error && !data) {
    return <><PageHeader icon="select" title="Course registration" /><ErrorNote>{error}</ErrorNote></>;
  }

  if (!data?.semesters?.length) {
    return <><PageHeader icon="select" title="Course registration" /><Card><EmptyState icon="calendar" title="No active semester">Contact the administration.</EmptyState></Card></>;
  }

  const chosen = (semester?.courses || []).filter((course) => selectedIds.includes(Number(course.id)));
  const seat = rules.seats ? rules.seats[semesterId] : null;
  const chosenCredits = chosen.reduce((sum, course) => sum + Number(course.credits || 0), 0);

  return (
    <>
      <PageHeader
        icon="select"
        title="Course registration"
        subtitle={`Choose your courses for ${data.academicYear?.year_name || "this academic year"}; the administration approves each request`}
        actions={
          <select className="ps-select" aria-label="Semester" value={semesterId} onChange={(e) => changeSemester(e.target.value)}>
            {data.semesters.map((item) => (
              <option key={item.id} value={item.id} disabled={item.locked && (!item.complete || data.assignedByAdmin)}>
                {item.semester_name || `Semester ${item.semester_number}`}
                {Number(item.id) === Number(data.currentSemesterId) ? " — current" : item.complete ? " — completed" : item.locked ? " — locked" : ""}
              </option>
            ))}
          </select>
        }
      />

      {rules.assignedByAdmin && (
        <Alert tone="info" icon="calendar">
          <strong>Your semester was set by the administration.</strong> You can register for {(rules.progress || []).find((item) => Number(item.id) === Number(rules.currentSemesterId))?.name || "this semester"} only. Contact the registrar if this is wrong.
        </Alert>
      )}

      {!rules.assignedByAdmin && (rules.progress || []).length > 0 && (
        <div className="ps-row" style={{ marginBottom: 16 }}>
          {rules.progress.map((item) => (
            <Badge key={item.id} tone={item.complete ? "good" : Number(item.id) === Number(rules.currentSemesterId) ? "info" : "neutral"} dot>
              {item.name}: {item.complete ? "completed" : Number(item.id) === Number(rules.currentSemesterId) ? `current · ${item.passed}/${item.courses} passed` : "locked"}
            </Badge>
          ))}
        </div>
      )}

      {semester?.locked && (
        <Alert tone="info" icon="lock">
          {semester.complete
            ? <><strong>{semester.semester_name} is completed.</strong> You have passed every course of this semester.</>
            : <><strong>{semester.semester_name} is locked.</strong> It opens after you pass every course of the earlier semester.</>}
        </Alert>
      )}

      {semester?.requestStatus === "Pending" && (
        <Alert tone="warn" icon="clock">
          <strong>Request pending.</strong> Your course selection is waiting for approval and cannot change while it is under review.
          {semester.requestId && <> Request #{semester.requestId}.</>}
        </Alert>
      )}
      {semester?.requestStatus === "Approved" && (
        <Alert tone="success">
          <strong>Course selection approved.</strong> Your courses are confirmed for this semester.
          {semester.requestId && <> Request #{semester.requestId}.</>}
        </Alert>
      )}
      {semester?.requestStatus === "Rejected" && (
        <Alert tone="warn" icon="alert">
          <strong>Your previous request was rejected.</strong> Review your courses and submit a new request.
          {semester.requestRemarks && <> Reason: {semester.requestRemarks}.</>}
        </Alert>
      )}
      {message && <Alert tone="success">{message}</Alert>}
      {error && <ErrorNote>{error}</ErrorNote>}

      {semester?.courses?.length ? (
        <div className="ps-grid-main">
          <Card title="Available courses" icon="courses" subtitle={`${semester.courses.length} offered this semester`} pad={false}>
            <div className="ps-table-wrap">
              <table className="ps-table">
                <thead>
                  <tr>
                    <th style={{ width: 54 }}>Select</th>
                    <th>Course</th>
                    <th className="is-num">Credits</th>
                    <th>Teacher</th>
                  </tr>
                </thead>
                <tbody>
                  {semester.courses.map((course) => {
                    const on = selectedIds.includes(Number(course.id));
                    return (
                      <tr key={course.id} onClick={() => toggleCourse(course.id)} style={{ cursor: isPending ? "default" : "pointer" }}>
                        <td>
                          <input
                            type="checkbox"
                            className="ps-checkbox"
                            aria-label={`Select ${course.course_code} ${course.course_name}`}
                            checked={on}
                            onChange={() => toggleCourse(course.id)}
                            onClick={(e) => e.stopPropagation()}
                            disabled={isPending || saving}
                          />
                        </td>
                        <td>
                          <strong>{course.course_code}</strong> · {course.course_name}
                          {(rules.prerequisites[course.id] || []).map((code) => (
                            <span key={code} style={{ marginLeft: 6 }}>
                              <Badge tone={rules.passed.includes(String(code).toUpperCase()) ? "good" : "bad"}>
                                {rules.passed.includes(String(code).toUpperCase()) ? `${code} passed` : `Needs ${code}`}
                              </Badge>
                            </span>
                          ))}
                        </td>
                        <td className="is-num">{course.credits}</td>
                        <td>{course.teacher || "Not assigned"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <Card title="Your selection" icon="checkCircle">
            <div className="ps-stats" style={{ gridTemplateColumns: "1fr 1fr", marginBottom: 12 }}>
              <StatCard icon="courses" tone="leaf" label="Courses" value={selectedIds.length} />
              <StatCard icon="award" tone={rules.maxCredits && chosenCredits > rules.maxCredits ? "red" : "blue"} label="Credits" value={chosenCredits} hint={rules.maxCredits ? `Limit ${rules.maxCredits}` : undefined} />
            </div>
            {rules.maxCredits && (
              <div style={{ marginBottom: 12 }}>
                <Progress value={chosenCredits} max={rules.maxCredits} tone={chosenCredits > rules.maxCredits ? "bad" : chosenCredits > rules.maxCredits * 0.85 ? "warn" : undefined} />
                {chosenCredits > rules.maxCredits && <p className="ps-meta" style={{ color: "var(--ps-bad)", marginTop: 6 }}>Above the limit of {rules.maxCredits} credits; remove a course.</p>}
              </div>
            )}
            {chosen.length ? (
              <ul className="ps-list">
                {chosen.map((course) => (
                  <li key={course.id}>
                    <div className="ps-list-main"><strong>{course.course_code}</strong><span>{course.course_name}</span></div>
                    <Badge>{course.credits} cr</Badge>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon="select" title="Nothing selected">Tick the courses you want to take.</EmptyState>}
            {seat && (
              <div className="ps-mt">
                <h3 className="ps-week">Sections and seats</h3>
                <ul className="ps-barlist">
                  {seat.sections.map((sec) => (
                    <li key={sec.code}>
                      <div className="ps-barlist-top">
                        <span>Section {sec.code}{seat.mySection === sec.code ? " (yours)" : ""}</span>
                        <strong className={sec.filled >= sec.capacity ? "is-low" : ""}>{sec.filled >= sec.capacity ? "Full" : `${sec.capacity - sec.filled} seats left`}</strong>
                      </div>
                      <Progress value={sec.filled} max={sec.capacity} tone={sec.filled >= sec.capacity ? "bad" : sec.filled >= sec.capacity * 0.85 ? "warn" : undefined} />
                    </li>
                  ))}
                </ul>
                {!seat.mySection && (
                  <Alert tone={seat.nextIsNew ? "warn" : "info"} icon="users">
                    {seat.nextIsNew
                      ? <>Every section is full. When your request is approved, <strong>Section {seat.nextSection}</strong> opens and you are placed in it.</>
                      : <>When your request is approved you are placed in <strong>Section {seat.nextSection}</strong>.</>}
                  </Alert>
                )}
              </div>
            )}
            {!isPending && (
              <button
                type="button"
                className="ps-btn"
                style={{ width: "100%", marginTop: 14 }}
                onClick={saveSelection}
                disabled={saving || selectedIds.length === 0 || Boolean(rules.maxCredits && chosenCredits > rules.maxCredits)}
              >
                {saving ? "Submitting…" : "Submit for approval"}
              </button>
            )}
          </Card>
        </div>
      ) : (
        <Card>
          {semester?.locked
            ? <EmptyState icon="lock" title="Courses hidden">{semester.complete ? "You have already completed this semester." : "The courses of this semester appear once the earlier semester is passed."}</EmptyState>
            : <EmptyState icon="courses" title="No courses offered yet">No courses are available for this semester yet.</EmptyState>}
        </Card>
      )}
    </>
  );
}

/* ---------- Tabs ---------- */

function AttendanceTab() {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    api(`/api/my/attendance?month=${month}`)
      .then((data) => {
        if (active) setRecords(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [month]);

  const calendar = useMemo(() => {
    const [year, monthNumber] = month.split("-").map(Number);
    const daysInMonth = new Date(year, monthNumber, 0).getDate();
    const firstDay = new Date(year, monthNumber - 1, 1).getDay();
    const rank = { absent: 3, late: 2, present: 1 };
    const byDate = new Map();
    for (const r of records) {
      const status = String(r.status).toLowerCase();
      if (!byDate.has(r.date) || rank[status] > rank[byDate.get(r.date)]) byDate.set(r.date, status);
    }
    const cells = [
      ...Array(firstDay).fill(null),
      ...Array.from({ length: daysInMonth }, (_, index) => {
        const day = index + 1;
        const iso = `${month}-${String(day).padStart(2, "0")}`;
        const status = byDate.get(iso) || "unmarked";
        return { day, status };
      }),
    ];
    const label = new Date(year, monthNumber - 1, 1).toLocaleDateString("en", {
      month: "long",
      year: "numeric",
    });
    return { cells, label };
  }, [month, records]);

  const present = records.filter((r) => r.status === "Present").length;
  const late = records.filter((r) => r.status === "Late").length;
  const absent = records.filter((r) => r.status === "Absent").length;
  const marked = records.length;
  const monthPct = marked ? (((present + late) / marked) * 100).toFixed(1) : "0.0";

  return (
    <>
      <h2 className="sp-title">Attendance</h2>
      <p className="sp-sub">Your attendance for each class. A day with several classes shows its lowest status.</p>

      <div className="sp-stats">
        <div className="sp-stat"><span>This month</span><strong>{monthPct}%</strong></div>
        <div className="sp-stat"><span>Present</span><strong>{present}</strong></div>
        <div className="sp-stat"><span>Late</span><strong>{late}</strong></div>
        <div className="sp-stat"><span>Absent</span><strong>{absent}</strong></div>
      </div>

      <section className="sp-card">
        <div className="sp-card-head">
          <h3>{calendar.label}</h3>
          <input
            className="sp-select"
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            aria-label="Choose attendance month"
          />
        </div>

        {loading ? (
          <p className="sp-muted">Loading attendance...</p>
        ) : error ? (
          <p className="sp-low">{error}</p>
        ) : (
          <>
            {marked === 0 && (
              <p className="sp-muted">No attendance has been recorded for this month yet.</p>
            )}
            <div className="sp-calendar">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <div key={day} className="sp-cal-head">{day}</div>
              ))}
              {calendar.cells.map((cell, index) =>
                cell ? (
                  <div key={index} className={`sp-cal-day sp-day-${cell.status}`}>
                    {cell.day}
                  </div>
                ) : <div key={index} />
              )}
            </div>
            <div className="sp-legend">
              <span><i className="lg lg-present" /> Present</span>
              <span><i className="lg lg-late" /> Late</span>
              <span><i className="lg lg-absent" /> Absent</span>
              <span><i className="lg lg-holiday" /> Not marked</span>
            </div>
            {marked > 0 && (
              <table className="sp-table" style={{ marginTop: 16 }}>
                <thead>
                  <tr><th>Date</th><th>Course</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {records.map((r, index) => (
                    <tr key={`${r.date}-${r.sessionId || "day"}-${index}`}>
                      <td>{r.date}</td>
                      <td>{r.courseCode ? `${r.courseCode} \u00b7 ${r.courseName}` : "General attendance"}</td>
                      <td>{r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </section>
      <p className="sp-muted" style={{ marginTop: 14 }}>
        Attendance percentage = (Present + Late) / classes marked. Minimum 75% is recommended.
      </p>
    </>
  );
}


function ResultsTab({ student }) {
  const [results, setResults] = useState([]);
  const [selectedSemester, setSelectedSemester] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    api("/api/my/results")
      .then((data) => {
        if (!active) return;

        const rows = Array.isArray(data) ? data : [];
        setResults(rows);

        const semesters = [...new Set(rows.map((row) => row.semester))]
          .sort((a, b) => {
            const first = Number(String(a).match(/\d+/)?.[0] || 0);
            const second = Number(String(b).match(/\d+/)?.[0] || 0);
            return first - second;
          });

        setSelectedSemester(semesters[semesters.length - 1] || "");
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const semesters = [...new Set(results.map((row) => row.semester))]
    .sort((a, b) => {
      const first = Number(String(a).match(/\d+/)?.[0] || 0);
      const second = Number(String(b).match(/\d+/)?.[0] || 0);
      return first - second;
    });

  const semesterRows = results.filter(
    (row) => row.semester === selectedSemester
  );

  const semesterGpa = semesterRows.length
    ? calcGpa(semesterRows)
    : null;

  const cgpa = results.length
    ? calcGpa(results)
    : null;

  const totalCredits = results.reduce(
    (sum, row) => sum + gpaCredit(row),
    0
  );

  const selectedCredits = semesterRows.reduce(
    (sum, row) => sum + gpaCredit(row),
    0
  );

  const semesterReports = semesters.map((semester) => {
    const rows = results.filter((row) => row.semester === semester);

    return {
      semester,
      gpa: calcGpa(rows),
      credits: rows.reduce(
        (sum, row) => sum + gpaCredit(row),
        0
      ),
      courses: rows.length,
    };
  });

  return (
    <>
      <h2 className="sp-title">Academic Performance Report</h2>
      <p className="sp-sub">
        Your semester-wise GPA, cumulative CGPA and academic transcript.
      </p>

      {loading ? (
        <section className="sp-card">
          <p className="sp-muted">Loading academic report...</p>
        </section>
      ) : error ? (
        <section className="sp-card">
          <p className="sp-low">{error}</p>
        </section>
      ) : results.length === 0 ? (
        <section className="sp-card">
          <h3>No academic records available</h3>
          <p className="sp-muted">
            Your GPA and CGPA report will appear here after your results are published.
          </p>
        </section>
      ) : (
        <>
          <div className="sp-stats">
            <div className="sp-stat">
              <span>Overall CGPA</span>
              <strong>{gpaText(cgpa)}</strong>
            </div>

            <div className="sp-stat">
              <span>Semester GPA</span>
              <strong>{gpaText(semesterGpa)}</strong>
            </div>

            <div className="sp-stat">
              <span>Total Credits</span>
              <strong>{totalCredits.toFixed(2)}</strong>
            </div>

            <div className="sp-stat">
              <span>Completed Courses</span>
              <strong>{results.filter((row) => row.in_gpa !== false).length}</strong>
            </div>
          </div>

          <section className="sp-card">
            <div className="sp-card-head">
              <div>
                <h3>Semester GPA History</h3>
                <p className="sp-muted">
                  Your academic progress across semesters.
                </p>
              </div>
            </div>

            <div style={{ display: "grid", gap: 18, marginTop: 18 }}>
              {semesterReports.map((report) => (
                <div key={report.semester}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      marginBottom: 8,
                    }}
                  >
                    <strong>{report.semester}</strong>
                    <strong>{gpaText(report.gpa)} / 5.00</strong>
                  </div>

                  <div
                    style={{
                      height: 10,
                      background: "#e8edf2",
                      borderRadius: 20,
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.min(((report.gpa || 0) / 5) * 100, 100)}%`,
                        height: "100%",
                        background: "#21865b",
                        borderRadius: 20,
                      }}
                    />
                  </div>

                  <small className="sp-muted">
                    {report.courses} courses · {report.credits.toFixed(2)} credits
                  </small>
                </div>
              ))}
            </div>
          </section>

          <section className="sp-card" style={{ marginTop: 16 }}>
            <div className="sp-card-head">
              <div>
                <h3>Academic Transcript</h3>
                <p className="sp-muted">
                  Select a semester to view detailed results.
                </p>
              </div>

              <div className="sp-actions">
                <select
                  className="sp-select"
                  value={selectedSemester}
                  onChange={(event) =>
                    setSelectedSemester(event.target.value)
                  }
                >
                  {semesters.map((semester) => (
                    <option key={semester} value={semester}>
                      {semester}
                    </option>
                  ))}
                </select>

                <button
                  className="button button-outline"
                  onClick={() => window.print()}
                >
                  ↓ Print transcript
                </button>
              </div>
            </div>

            <div className="sp-print-only">
              <h3>Greenfield University</h3>
              <p>Academic Transcript</p>
              <p>
                Student: {student.name} · ID: {student.id}
              </p>
              <p>Semester: {selectedSemester}</p>
            </div>

            <div className="sp-stats">
              <div className="sp-stat">
                <span>Semester GPA</span>
                <strong>{gpaText(semesterGpa)}</strong>
              </div>

              <div className="sp-stat">
                <span>Semester Credits</span>
                <strong>{selectedCredits.toFixed(2)}</strong>
              </div>

              <div className="sp-stat">
                <span>Courses</span>
                <strong>{semesterRows.length}</strong>
              </div>
            </div>

            <div className="table-scroll">
              <table className="sp-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Subject</th>
                    <th>Credit</th>
                    <th>Marks</th>
                    <th>Grade</th>
                    <th>Point</th>
                  </tr>
                </thead>

                <tbody>
                  {semesterRows.map((row) => {
                    const grade = { grade: row.grade, point: Number(row.point || 0) };
                    const outsideGpa = row.in_gpa === false;

                    return (
                      <tr key={`${row.course_code}-${row.semester}-${row.exam_name || ""}`}>
                        <td>{row.course_code}</td>
                        <td>
                          {row.course_name}
                          {row.exam_name && <small style={{ display: "block", color: "#64748b" }}>{row.exam_name}{outsideGpa ? ` · ${row.status}` : ""}</small>}
                        </td>
                        <td>{Number(row.credit).toFixed(2)}</td>
                        <td>{Number(row.marks).toFixed(2)}</td>
                        <td>
                          <span
                            className={`sp-grade ${
                              grade.grade === "F" ? "sp-grade-f" : ""
                            }`}
                          >
                            {grade.grade}
                          </span>
                        </td>
                        <td>{outsideGpa ? "—" : grade.point.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>

                <tfoot>
                  <tr>
                    <td colSpan="2"><strong>Total</strong></td>
                    <td><strong>{selectedCredits.toFixed(2)}</strong></td>
                    <td colSpan="3">
                      <strong>GPA: {gpaText(semesterGpa)}</strong>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section className="sp-card" style={{ marginTop: 16 }}>
            <h3>Overall Academic Summary</h3>

            <div className="sp-fields">
              <div>
                <small>Student Name</small>
                <p>{student.name}</p>
              </div>

              <div>
                <small>Student ID</small>
                <p>{student.id}</p>
              </div>

              <div>
                <small>Program</small>
                <p>{student.course}</p>
              </div>

              <div>
                <small>Overall CGPA</small>
                <p>{gpaText(cgpa)} / 5.00</p>
              </div>

              <div>
                <small>Total Credits</small>
                <p>{totalCredits.toFixed(2)}</p>
              </div>

              <div>
                <small>Total Semesters</small>
                <p>{semesters.length}</p>
              </div>
            </div>
          </section>
        </>
      )}
    </>
  );
}


function TimetableTab({ timetable = [], loading = false, error = "", holidays = [], student = null }) {
  const entries = Array.isArray(timetable) ? timetable : [];
  const [printError, setPrintError] = useState("");
  const now = new Date();
  const todayValue = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const upcomingHolidays = (Array.isArray(holidays) ? holidays : []).filter((h) => h.end_date >= todayValue).slice(0, 6);
  const holidayDates = (h) => {
    const fmt = (d) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    return h.start_date === h.end_date ? fmt(h.start_date) : `${fmt(h.start_date)} – ${fmt(h.end_date)}`;
  };
  const printRoutine = () => {
    const ok = printTimetable({
      title: `${student?.name || "Student"} · Class routine`,
      subtitle: [student?.id, entries[0]?.timetable_title].filter(Boolean).join(" · "),
      entries,
      holidays: upcomingHolidays,
      show: ["teacher", "room", "section"],
    });
    setPrintError(ok ? "" : "The browser blocked the print window. Allow pop-ups for this site and try again.");
  };

  const weekDays = [
    "Monday", "Tuesday", "Wednesday", "Thursday",
    "Friday", "Saturday", "Sunday"
  ];

  const groupedEntries = weekDays.map((day) => ({
    day,
    classes: entries.filter(
      (entry) => String(entry.day_of_week).toLowerCase() === day.toLowerCase()
    )
  }));

  return (
    <>
      <h2 className="sp-title">Class routine</h2>
      <p className="sp-sub">
        Your published weekly timetable, based on your approved course selections.
      </p>

      <section className="sp-card">
        <div className="sp-card-head">
          <h3>Weekly schedule</h3>
          <span className="sp-muted">
            {entries.length} {entries.length === 1 ? "class" : "classes"}
          </span>
          {entries.length > 0 && (
            <div className="sp-export-actions">
              <button type="button" className="sp-print-button" onClick={() => downloadXlsx(`Class routine ${student?.id || ""}`.trim(), timetableSheets(entries, upcomingHolidays))}>Excel</button>
              <button type="button" className="sp-print-button" onClick={printRoutine}>Print / PDF</button>
            </div>
          )}
        </div>
        {printError && <p className="sp-muted" role="alert">{printError}</p>}

        {!loading && !error && entries.length === 0 && (
          <div className="sp-empty-state" role="status">
            <strong>Your timetable is not available yet.</strong>
            <p>
              Your approved course selection, active enrollment, published timetable
              or section allocation may still be pending. Please contact your
              administrator if you believe your timetable should be available.
            </p>
          </div>
        )}
        {loading ? (
          <div className="sp-empty-state">Loading your timetable...</div>
        ) : error ? (
          <div className="sp-empty-state">
            <p>{error}</p>
            <button
              className="sp-link"
              onClick={() => window.location.reload()}
            >
              Reload portal
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="sp-empty-state">
            Your published timetable is not available yet.
            <p className="sp-muted">
              Your routine will appear here when a timetable for your
              approved courses is published and your section is assigned.
            </p>
          </div>
        ) : (
          <div className="sp-weekly-grid">
            {groupedEntries.map(({ day, classes }) => (
              <section className="sp-day-card" key={day}>
                <div className="sp-day-heading">
                  <h4>{day}</h4>
                  <span>{classes.length} {classes.length === 1 ? "class" : "classes"}</span>
                </div>

                {classes.length === 0 ? (
                  <p className="sp-day-empty">No classes scheduled</p>
                ) : (
                  <div className="sp-day-classes">
                    {classes.map((entry) => (
                      <article className="sp-class-card" key={entry.id}>
                        <div className="sp-class-time">
                          <span>{entry.start_time}</span>
                          <span>{entry.end_time}</span>
                        </div>
                        <div className="sp-class-details">
                          <strong>{entry.course_code || "Course"}</strong>
                          <p>{entry.course_name || "Course name unavailable"}</p>
                          <div className="sp-class-meta">
                            <span>Teacher: {entry.teacher_name || "Not assigned"}</span>
                            <span>Room: {entry.room || "Not assigned"}</span>
                      {(entry.section_code || entry.section_name) && (
                        <span>Section: {[entry.section_code, entry.section_name].filter(Boolean).join(" · ")}</span>
                      )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </section>

      {upcomingHolidays.length > 0 && (
        <section className="sp-card sp-holiday-list">
          <h3>Upcoming holidays</h3>
          <ul>
            {upcomingHolidays.map((h) => (
              <li key={h.id}>
                <span>{holidayDates(h)}</span>
                <strong>{h.title}</strong>
                <small>{h.holiday_type}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function ExamsTab({ student, courses }) {
  const [showCard, setShowCard] = useState(false);
  const [exams, setExams] = useState([]);

  useEffect(() => {
    let active = true;
    api("/api/student/examinations")
      .then((data) => { if (active) setExams(Array.isArray(data) ? data : []); })
      .catch(() => { if (active) setExams([]); });
    return () => { active = false; };
  }, []);

  const totalDue = 0;
  const [cardExamId, setCardExamId] = useState(null);

  const upcoming = exams.filter((e) => daysFromToday(e.date) >= 0);
  const next = upcoming[0];
  const paperName = (e) => e.courseName || courseName(e.code, courses);
  // One admit card per examination (a Midterm and a Final are separate cards).
  const examinations = [...new Map(exams.map((e) => [e.examId, { id: e.examId, name: e.examName, type: e.examType }])).values()];
  const cardId = cardExamId ?? (next ? next.examId : examinations[0] && examinations[0].id);
  const cardExam = examinations.find((x) => x.id === cardId);
  const cardPapers = exams.filter((e) => e.examId === cardId);

  if (showCard) {
    return (
      <>
        <div className="sp-noprint sp-actions" style={{ marginBottom: 14 }}>
          <button className="button button-outline" onClick={() => setShowCard(false)}>
            ← Back to schedule
          </button>
          {examinations.length > 1 && (
            <select aria-label="Examination for the admit card" value={cardId ?? ""} onChange={(event) => setCardExamId(Number(event.target.value))}>
              {examinations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          )}
          <button className="button button-primary" onClick={() => window.print()}>
            ↓ Print admit card
          </button>
        </div>

        <section className="sp-card sp-admit">
          <div className="sp-admit-head">
            <div className="brand-mark">G</div>
            <div>
              <h3>Greenfield University</h3>
              <span>Admit card{cardExam ? ` · ${cardExam.name}` : ""}</span>
            </div>
          </div>

          <div className="sp-fields" style={{ marginBottom: 18 }}>
            <div>
              <small>Student name</small>
              <p>{student.name}</p>
            </div>
            <div>
              <small>Student ID</small>
              <p>{student.id}</p>
            </div>
            <div>
              <small>Course</small>
              <p>{student.course}</p>
            </div>
            <div>
              <small>Year</small>
              <p>{student.year}</p>
            </div>
          </div>

          <div className="table-scroll">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Subject</th>
                  <th>Time</th>
                  <th>Room</th>
                </tr>
              </thead>
              <tbody>
                {cardPapers.map((e) => (
                  <tr key={`${e.examId}-${e.code}`}>
                    <td>{fmtDate(e.date)}</td>
                    <td>{paperName(e)} <span className="sp-muted">({e.code})</span></td>
                    <td>{e.time || "—"}</td>
                    <td>{e.room || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="sp-muted" style={{ marginTop: 16 }}>
            Bring this admit card and your student ID on every exam day.
          </p>

          {totalDue > 0 && (
            <p className="sp-low sp-noprint" style={{ marginTop: 6 }}>
              Note: you have {taka(totalDue)} in unpaid fees. Please clear it before
              collecting the original admit card.
            </p>
          )}
        </section>
      </>
    );
  }

  return (
    <>
      <h2 className="sp-title">Examinations</h2>
      <p className="sp-sub">Your exam schedule and admit card.</p>

      <div className="sp-stats">
        <div className="sp-stat">
          <span>Next exam</span>
          <strong style={{ fontSize: 18 }}>
            {next ? paperName(next) : "None scheduled"}
          </strong>
        </div>
        <div className="sp-stat">
          <span>Days left</span>
          <strong>{next ? daysFromToday(next.date) : "-"}</strong>
        </div>
        <div className="sp-stat">
          <span>Total exams</span>
          <strong>{exams.length}</strong>
        </div>
      </div>

      <section className="sp-card">
        <div className="sp-card-head">
          <h3>Examination schedule</h3>
          <button className="button button-primary" onClick={() => setShowCard(true)} disabled={!exams.length}>
            View admit card
          </button>
        </div>

        {exams.length === 0 ? (
          <p className="sp-empty-state">No examination schedule has been published for your account.</p>
        ) : <div className="table-scroll">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Examination</th>
                <th>Subject</th>
                <th>Time</th>
                <th>Room</th>
                <th>Countdown</th>
              </tr>
            </thead>
            <tbody>
              {exams.map((e) => {
                const left = daysFromToday(e.date);
                return (
                  <tr key={`${e.examId}-${e.code}`}>
                    <td>{fmtDate(e.date)}</td>
                    <td>
                      <strong>{e.examName}</strong>
                      {e.examType && e.examType !== e.examName ? <div className="sp-muted">{e.examType}</div> : null}
                    </td>
                    <td>
                      <strong>{paperName(e)}</strong>
                      <div className="sp-muted">{e.code}</div>
                    </td>
                    <td>{e.time || "—"}</td>
                    <td>{e.room || "—"}</td>
                    <td>
                      {left < 0 ? (
                        <span className="sp-muted">Completed</span>
                      ) : left === 0 ? (
                        <span className="sp-pill sp-pill-unpaid">Today</span>
                      ) : (
                        <span className="sp-pill sp-pill-partial">
                          in {left} days
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>}
      </section>
    </>
  );
}

function LeaveTab() {
  const emptyForm = { type: LEAVE_TYPES[0], from: "", to: "", reason: "" };
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api("/api/my/leaves")
      .then((data) => setItems(Array.isArray(data) ? data : []))
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const count = (status) => items.filter((l) => l.status === status).length;
  const approvedDays = items
    .filter((l) => l.status === "Approved")
    .reduce((sum, l) => sum + daysBetween(l.from, l.to), 0);

  async function submit(event) {
    event.preventDefault();

    if (form.to < form.from) {
      setError("End date cannot be before the start date.");
      return;
    }

    setError("");
    setSaving(true);

    try {
      const created = await api("/api/my/leaves", {
        method: "POST",
        body: JSON.stringify(form),
      });

      setItems((current) => [created, ...current]);
      setForm(emptyForm);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function cancelLeave(id) {
    if (!window.confirm("Cancel this leave request?")) return;

    try {
      await api(`/api/my/leaves/${id}`, { method: "DELETE" });
      setItems((current) => current.map((l) => (l.id === id ? { ...l, status: "Cancelled" } : l)));
    } catch (err) {
      alert(err.message);
    }
  }

  const pillClass = { Pending: "sp-pill-partial", Approved: "sp-pill-paid", Rejected: "sp-pill-unpaid", Cancelled: "" };

  return (
    <>
      <h2 className="sp-title">Leave application</h2>
      <p className="sp-sub">Apply for leave and track your requests.</p>

      <div className="sp-stats">
        <div className="sp-stat">
          <span>Pending</span>
          <strong>{count("Pending")}</strong>
        </div>
        <div className="sp-stat">
          <span>Approved</span>
          <strong>{count("Approved")}</strong>
        </div>
        <div className="sp-stat">
          <span>Rejected</span>
          <strong>{count("Rejected")}</strong>
        </div>
        <div className="sp-stat">
          <span>Approved days</span>
          <strong>{approvedDays}</strong>
        </div>
      </div>

      <div className="sp-grid-2">
        <section className="sp-card">
          <div className="sp-card-head">
            <h3>New request</h3>
          </div>

          <form className="sp-form" onSubmit={submit}>
            <label>
              Leave type
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                {LEAVE_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>

            <div className="sp-form-row">
              <label>
                From
                <input
                  required
                  type="date"
                  value={form.from}
                  onChange={(e) => setForm({ ...form, from: e.target.value })}
                />
              </label>

              <label>
                To
                <input
                  required
                  type="date"
                  value={form.to}
                  onChange={(e) => setForm({ ...form, to: e.target.value })}
                />
              </label>
            </div>

            <label>
              Reason
              <textarea
                required
                rows={4}
                maxLength={500}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="Briefly explain why you need leave"
              />
            </label>

            {error && <p className="sp-low">{error}</p>}

            <button className="button button-primary" type="submit" disabled={saving}>
              {saving ? "Submitting..." : "Submit request"}
            </button>
          </form>
        </section>

        <section className="sp-card">
          <div className="sp-card-head">
            <h3>My requests</h3>
          </div>

          {loading ? (
            <p className="sp-muted">Loading your requests...</p>
          ) : loadError ? (
            <p className="sp-low">{loadError}</p>
          ) : items.length === 0 ? (
            <p className="sp-muted">You have not made any leave requests.</p>
          ) : (
            <ul className="sp-list">
              {items.map((l) => {
                const days = daysBetween(l.from, l.to);
                return (
                  <li key={l.id}>
                    <div>
                      <strong>{l.type}</strong>
                      <span>
                        {fmtDate(l.from)}
                        {l.to !== l.from && ` to ${fmtDate(l.to)}`} · {days} day
                        {days === 1 ? "" : "s"}
                      </span>
                      <span>{l.reason}</span>
                      {l.reviewNote && <span>Review note: {l.reviewNote}</span>}
                    </div>

                    <div className="sp-actions">
                      <span className={`sp-pill ${pillClass[l.status]}`}>{l.status}</span>
                      {l.status === "Pending" && (
                        <button
                          className="button button-outline"
                          onClick={() => cancelLeave(l.id)}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function LibraryTab() {
  const current = BOOKS.filter((b) => !b.returned);
  const history = BOOKS.filter((b) => b.returned);
  const overdueCount = current.filter((b) => bookState(b) === "Overdue").length;
  const totalFine = current.reduce((sum, b) => sum + bookFine(b), 0);

  const pillClass = {
    Overdue: "sp-pill-unpaid",
    "Due soon": "sp-pill-partial",
    Issued: "sp-as-submitted",
    Returned: "sp-pill-paid",
  };

  return (
    <>
      <h2 className="sp-title">Library</h2>
      <p className="sp-sub">Library borrowing information for your account.</p>

      <div className="sp-empty-state">Library loan records are not connected to the student portal yet. No borrowing balance or fine amount is being assumed.</div>

      <section className="sp-card">
        <div className="sp-card-head">
          <h3>Currently issued</h3>
        </div>

        {current.length === 0 ? (
          <p className="sp-muted">No issued-book records are available from the library system.</p>
        ) : (
          <ul className="sp-list">
            {current.map((b) => {
              const state = bookState(b);
              const left = daysFromToday(b.due);
              const fine = bookFine(b);

              let note = `Due ${fmtDate(b.due)}`;
              if (left < 0) note += ` · ${Math.abs(left)} days late · fine ${taka(fine)}`;
              else if (left === 0) note += " · due today";
              else note += ` · ${left} day${left === 1 ? "" : "s"} left`;

              return (
                <li key={b.id}>
                  <div>
                    <strong>{b.title}</strong>
                    <span>
                      {b.author} · issued {fmtDate(b.issued)}
                    </span>
                    <span>{note}</span>
                  </div>
                  <span className={`sp-pill ${pillClass[state]}`}>{state}</span>
                </li>
              );
            })}
          </ul>
        )}


      </section>

      <section className="sp-card" style={{ marginTop: 16 }}>
        <div className="sp-card-head">
          <h3>Borrowing history</h3>
        </div>

        {history.length === 0 ? <p className="sp-muted">No borrowing history is available.</p> : <div className="table-scroll">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Book</th>
                <th>Issued</th>
                <th>Returned</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {history.map((b) => (
                <tr key={b.id}>
                  <td>
                    <strong>{b.title}</strong>
                    <div className="sp-muted">{b.author}</div>
                  </td>
                  <td>{fmtDate(b.issued)}</td>
                  <td>{fmtDate(b.returned)}</td>
                  <td>
                    <span className="sp-pill sp-pill-paid">Returned</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
      </section>
    </>
  );
}

function FeesTab({ student }) {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadFees() {
    setLoading(true);
    setError("");
    try {
      const data = await api("/api/my/fees");
      setInvoices(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Could not load your fee statement");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadFees();
  }, []);

  const { amount: totalAmount, paid: totalPaid, due: totalDue } = getFeeSummary(invoices);

  return (
    <>
      <h2 className="sp-title">Fees and payments</h2>
      <p className="sp-sub">Your invoices, recorded payments and outstanding balance.</p>
      <div className="sp-stats">
        <div className="sp-stat"><span>Total fees</span><strong>{taka(totalAmount)}</strong></div>
        <div className="sp-stat"><span>Paid</span><strong>{taka(totalPaid)}</strong></div>
        <div className="sp-stat"><span>Due</span><strong className={totalDue > 0 ? "sp-low" : ""}>{taka(totalDue)}</strong></div>
      </div>
      <section className="sp-card">
        <div className="sp-card-head">
          <h3>Invoices</h3>
          <div className="sp-actions">
            <button className="button button-outline" onClick={() => window.print()}>↓ Print statement</button>
            <button className="button button-outline" onClick={loadFees} disabled={loading}>Refresh</button>
          </div>
        </div>
        <p className="sp-print-only">Fee statement · {student.name} · {student.id}</p>
        {error && <div className="sp-fee-alert sp-fee-error">{error}</div>}
        {loading ? <div className="sp-empty">Loading your fee statement...</div> :
          invoices.length === 0 ? <div className="sp-empty">No fee invoices have been issued to your account.</div> : (
            <div className="table-scroll">
              <table className="sp-table">
                <thead><tr><th>Invoice</th><th>Description</th><th>Amount</th><th>Paid</th><th>Due</th><th>Due date</th><th>Status</th></tr></thead>
                <tbody>
                  {invoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>{invoice.invoiceNo}</td>
                      <td><strong>{invoice.title}</strong>{invoice.notes && <div className="sp-muted">{invoice.notes}</div>}</td>
                      <td>{taka(Number(invoice.amount))}</td>
                      <td>{taka(Number(invoice.paid))}</td>
                      <td>{taka(Number(invoice.due))}</td>
                      <td>{formatFeeDate(invoice.dueDate)}</td>
                      <td><span className={`sp-pill sp-pill-${invoice.status.toLowerCase()}`}>{invoice.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>
      {!loading && invoices.some((invoice) => invoice.payments?.length > 0) && (
        <section className="sp-card sp-fee-history">
          <div className="sp-card-head"><h3>Payment history</h3></div>
          <div className="table-scroll">
            <table className="sp-table">
              <thead><tr><th>Date</th><th>Invoice</th><th>Method</th><th>Reference</th><th>Amount</th><th>Receipt</th></tr></thead>
              <tbody>
                {invoices.flatMap((invoice) => (invoice.payments || []).map((payment) => (
                  <tr key={payment.id}>
                    <td>{formatFeeDate(payment.paid_at)}</td><td>{invoice.invoiceNo}</td>
                    <td>{payment.payment_method}</td><td>{payment.reference_no || "—"}</td>
                    <td>{taka(Number(payment.amount))}</td>
                    <td>
                      <button type="button" className="button button-outline" onClick={() => api(`/api/my/fees/payments/${payment.id}/receipt`).then((receipt) => printReceipt(receipt)).catch(() => {})}>
                        {payment.receipt_no || "Receipt"}
                      </button>
                    </td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

function NoticesTab() {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [announcementError, setAnnouncementError] = useState("");
  const [replyId, setReplyId] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);

  const loadAnnouncements = useCallback(async () => {
    setLoading(true);
    setAnnouncementError("");
    try {
      const rows = await api("/api/my/messages");
      setAnnouncements(Array.isArray(rows) ? rows : []);
    } catch (error) {
      setAnnouncementError(error.message || "Could not load messages.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnnouncements();
  }, [loadAnnouncements]);

  async function openAnnouncement(message) {
    if (message.is_read || message.is_sent) return;
    try {
      await api(`/api/messages/${message.id}/read`, { method: "PUT" });
      setAnnouncements((current) => current.map((item) => item.id === message.id ? { ...item, is_read: true } : item));
    } catch (error) {
      setAnnouncementError(error.message || "Could not update message status.");
    }
  }

  const unreadCount = announcements.filter((item) => !item.is_read && !item.is_sent).length;

  async function sendReply(event, message) {
    event.preventDefault();
    setReplyBusy(true);
    setAnnouncementError("");
    try {
      await api(`/api/messages/${message.id}/reply`, { method: "POST", body: JSON.stringify({ body: replyText }) });
      setReplyId(null);
      setReplyText("");
      await loadAnnouncements();
    } catch (error) {
      setAnnouncementError(error.message || "Could not send the reply.");
    } finally {
      setReplyBusy(false);
    }
  }

  return (
    <>
      <h2 className="sp-title">Messages & notices</h2>
      <p className="sp-sub">Official messages and announcements sent to your student account.</p>
      <section className="sp-card">
        <div className="sp-card-head"><h3>Announcements</h3></div>
        <AnnouncementList />
      </section>
      <section className="sp-card">
        <div className="sp-card-head"><h3>Notifications</h3></div>
        <NotificationList />
      </section>
      <section className="sp-card">
        <div className="sp-card-head">
          <div>
            <h3>Messages</h3>
            <p className="sp-muted">{unreadCount} unread message{unreadCount === 1 ? "" : "s"}</p>
          </div>
          <button type="button" className="sp-link" onClick={loadAnnouncements} disabled={loading}>Refresh</button>
        </div>
        {announcementError && <p className="sp-alert sp-alert-error" role="alert">{announcementError}</p>}
        {loading ? <p className="sp-muted">Loading your messages…</p> : announcements.length === 0 ? (
          <p className="sp-empty-state">There are no messages or notices for your account yet.</p>
        ) : (
          <ul className="sp-notices">
            {announcements.map((message) => (
              <li key={message.id}>
                <button type="button" className="sp-notice-row" onClick={() => openAnnouncement(message)} aria-label={`Mark ${message.subject || "message"} as read`}>
                  <span className={`sp-unread ${message.is_read || message.is_sent ? "sp-unread-off" : ""}`} aria-hidden="true" />
                  <div className="sp-notice-text">
                    <strong>{message.subject}</strong>
                    <span>{message.is_sent ? `You to ${message.recipient_email || "-"}` : (message.sender_email || "University administration")} · {message.created_at ? new Date(message.created_at).toLocaleDateString() : "Date unavailable"}</span>
                    <p className="sp-notice-body">{message.body}</p>
                  </div>
                </button>
                {!message.is_sent && (replyId === message.id ? (
                  <form className="sp-form" onSubmit={(event) => sendReply(event, message)}>
                    <textarea required maxLength={10000} rows={3} value={replyText} onChange={(event) => setReplyText(event.target.value)} aria-label="Reply" />
                    <div className="sp-actions">
                      <button className="button button-primary" type="submit" disabled={replyBusy}>{replyBusy ? "Sending..." : "Send reply"}</button>
                      <button className="button button-outline" type="button" onClick={() => setReplyId(null)}>Cancel</button>
                    </div>
                  </form>
                ) : (
                  <button type="button" className="sp-link" onClick={() => { setReplyId(message.id); setReplyText(""); }}>Reply</button>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function PasswordTab() {
  const empty = { current: "", next: "", confirm: "" };
  const [form, setForm] = useState(empty);
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setMessage(null);

    if (form.next.length < 8) {
      setMessage({ type: "error", text: "New password must be at least 8 characters." });
      return;
    }

    if (form.next !== form.confirm) {
      setMessage({ type: "error", text: "New password and confirmation do not match." });
      return;
    }

    if (form.next === form.current) {
      setMessage({ type: "error", text: "New password must be different from the current one." });
      return;
    }

    setSaving(true);

    try {
      const token = localStorage.getItem("token");

      const response = await fetch(`${API_ORIGIN}/api/change-password`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPassword: form.current,
          newPassword: form.next,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not change password");
      }

      setForm(empty);
      setMessage({ type: "ok", text: "Password changed successfully." });
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  const inputType = show ? "text" : "password";

  return (
    <>
      <h2 className="sp-title">Change password</h2>
      <p className="sp-sub">Keep your account safe by using a strong password.</p>

      <section className="sp-card" style={{ maxWidth: 480 }}>
        <form className="sp-form" onSubmit={submit}>
          <label>
            Current password
            <input
              required
              type={inputType}
              value={form.current}
              onChange={(e) => setForm({ ...form, current: e.target.value })}
              autoComplete="current-password"
            />
          </label>

          <label>
            New password
            <input
              required
              type={inputType}
              value={form.next}
              onChange={(e) => setForm({ ...form, next: e.target.value })}
              autoComplete="new-password"
              placeholder="At least 8 characters"
            />
          </label>

          <label>
            Confirm new password
            <input
              required
              type={inputType}
              value={form.confirm}
              onChange={(e) => setForm({ ...form, confirm: e.target.value })}
              autoComplete="new-password"
            />
          </label>

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 400 }}>
            <input
              type="checkbox"
              checked={show}
              onChange={(e) => setShow(e.target.checked)}
            />
            Show passwords
          </label>

          {message && (
            <p
              className={message.type === "error" ? "sp-low" : ""}
              style={message.type === "ok" ? { color: "#1c7c4a", fontWeight: 600 } : {}}
            >
              {message.text}
            </p>
          )}

          <button className="button button-primary" type="submit" disabled={saving}>
            {saving ? "Saving..." : "Update password"}
          </button>
        </form>
      </section>
    </>
  );
}

export default StudentPortal;
