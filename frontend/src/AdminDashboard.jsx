import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";

// Administrator dashboard: every figure comes from GET /api/dashboard/admin (live database counts).

const number = (value) => (value === null || value === undefined ? "—" : Number(value).toLocaleString("en-US"));
const taka = (value) => (value === null || value === undefined ? "—" : `৳${Number(value).toLocaleString("en-BD", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`);
const percent = (value) => (value === null || value === undefined ? "No data" : `${value}%`);

const PENDING = [
  { key: "registrations", label: "Registrations to review", page: "Registration & IDs" },
  { key: "courseRequests", label: "Course requests", page: "Course Requests" },
  { key: "leaveRequests", label: "Leave requests", page: "Leave Requests" },
  { key: "profileRequests", label: "Teacher profile changes", page: "Teacher Profile Approvals" },
  { key: "resultApprovals", label: "Results submitted for approval", page: "Results" },
  { key: "timetableDrafts", label: "Timetable drafts", page: "Timetable" },
];

export default function AdminDashboard({ Metric, onNavigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/dashboard/admin`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` },
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Could not load the dashboard");
      setData(body);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <section className="surface" style={{ padding: 20, marginBottom: 17 }}>Loading dashboard...</section>;
  if (error && !data) {
    return (
      <section className="surface" style={{ padding: 20, marginBottom: 17 }}>
        <p style={{ color: "#c0392b" }}>{error}</p>
        <button className="button button-outline" onClick={load}>Try again</button>
      </section>
    );
  }

  const { people, courses, enrollment, attendance, finance, academics, pending } = data;
  const pendingTotal = PENDING.reduce((sum, item) => sum + (pending[item.key] || 0), 0);
  const maxSemester = Math.max(1, ...enrollment.bySemester.map((row) => row.students));
  const maxGrade = Math.max(1, ...academics.grades.map((row) => row.count));

  return (
    <>
      <section className="metric-grid">
        <Metric label="Active students" value={number(people.students.active)} change="Live records"
          detail={`${number(people.students.total)} student records · ${number(people.students.pending)} awaiting approval`} icon="ST" />
        <Metric label="Teaching staff" value={number(people.teachers.active)} change="Live records"
          detail={`Active, approved teachers · ${number(people.teachers.total)} teacher records`} icon="TC" />
        <Metric label="Courses" value={number(courses.total)} change="Live records"
          detail={`${number(courses.activeAssignments)} active teaching assignments${enrollment.academicYear ? ` in ${enrollment.academicYear.name}` : ""}`} icon="CO" />
        <Metric label="Active enrollments" value={number(enrollment.active)} change={enrollment.academicYear ? enrollment.academicYear.name : "No active year"}
          detail={enrollment.withoutSection ? `${number(enrollment.withoutSection)} without a section` : "Every enrolled student has a section"} icon="ID" />
        <Metric label="Today's attendance" value={percent(attendance.today.rate)} change={attendance.today.marked ? `${number(attendance.today.marked)} marked` : "No data"}
          detail={`Last 30 days: ${percent(attendance.last30Days.rate)} of ${number(attendance.last30Days.marked)} records`} icon="AT" />
        <Metric label="Outstanding fees" value={taka(finance.outstanding)} change={`${number(finance.openInvoices)} open invoices`}
          detail={`Overdue ${taka(finance.overdue)} on ${number(finance.overdueInvoices)} invoices`} icon="FE" />
        <Metric label="Collected this month" value={taka(finance.collectedThisMonth)} change="Net of refunds"
          detail={`All time ${taka(finance.collected)} of ${taka(finance.invoiced)} invoiced`} icon="FR" />
        <Metric label="Pending approvals" value={number(pendingTotal)} change="Across modules"
          detail="Registrations, requests, results and timetable drafts" icon="PA" />
      </section>

      <section className="overview-grid">
        <article className="surface enrollment-card">
          <div className="section-heading">
            <div>
              <h2>Enrollment by semester</h2>
              <p>{enrollment.academicYear ? `Active enrollments in ${enrollment.academicYear.name}` : "No active academic year is set"}</p>
            </div>
          </div>
          {enrollment.bySemester.length ? (
            <div style={{ display: "grid", gap: 8, padding: "4px 0" }}>
              {enrollment.bySemester.map((row) => (
                <div key={row.semesterId} style={{ display: "grid", gridTemplateColumns: "minmax(120px, 1fr) 3fr 48px", gap: 10, alignItems: "center", fontSize: 12 }}>
                  <span>{row.department ? `${row.department} · ` : ""}{row.semester}</span>
                  <span style={{ height: 10, borderRadius: 5, background: "var(--gf-mist-2, #e8eef1)", overflow: "hidden" }}>
                    <span style={{ display: "block", height: "100%", width: `${(row.students / maxSemester) * 100}%`, background: "var(--gf-leaf, #3f7f95)" }} />
                  </span>
                  <strong style={{ textAlign: "right" }}>{number(row.students)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <div className="dashboard-empty-state"><span>No active enrollments in the current academic year.</span></div>
          )}
        </article>

        <article className="surface attendance-card">
          <div className="section-heading">
            <div>
              <h2>Pending approvals</h2>
              <p>Items waiting for an administrator</p>
            </div>
          </div>
          <div className="quick-links">
            {PENDING.map((item) => (
              <button key={item.key} data-waiting={Number(pending[item.key]) > 0 ? "yes" : "no"} onClick={() => onNavigate(item.page)}>
                <span>{number(pending[item.key])}</span>
                <div><strong>{item.label}</strong></div>
                <b>{"→"}</b>
              </button>
            ))}
          </div>
        </article>
      </section>

      <section className="overview-grid">
        <article className="surface enrollment-card">
          <div className="section-heading">
            <div>
              <h2>Academic performance</h2>
              <p>
                {academics.results
                  ? `${number(academics.results)} published results in ${number(academics.publishedExaminations)} examinations · pass rate ${percent(academics.passRate)} · average ${percent(academics.averagePercentage)}`
                  : "No examination results have been published yet"}
              </p>
            </div>
          </div>
          {academics.results > 0 && (
            <>
              <div style={{ display: "flex", gap: 10, alignItems: "flex-end", height: 110, padding: "8px 0" }}>
                {academics.grades.map((row) => (
                  <div key={row.grade} style={{ flex: 1, textAlign: "center", fontSize: 11 }}>
                    <div style={{ height: 80, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                      <span title={`${row.count} results`} style={{ width: "70%", height: `${(row.count / maxGrade) * 100}%`, minHeight: row.count ? 3 : 0, background: row.grade === "F" ? "#c27b6c" : "#3f7f95", borderRadius: "4px 4px 0 0" }} />
                    </div>
                    <strong>{row.grade}</strong>
                    <div>{number(row.count)}</div>
                  </div>
                ))}
              </div>
              <div className="table-scroll">
                <table className="student-table">
                  <thead><tr><th>Examination</th><th>Published</th><th>Results</th><th>Pass rate</th><th>Average</th></tr></thead>
                  <tbody>
                    {academics.recentExaminations.map((exam) => (
                      <tr key={exam.examinationId}>
                        <td>{exam.name}</td>
                        <td>{exam.publishedOn || "-"}</td>
                        <td>{number(exam.results)}</td>
                        <td>{percent(exam.passRate)}</td>
                        <td>{percent(exam.averagePercentage)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </article>

        <article className="surface attendance-card">
          <div className="section-heading">
            <div>
              <h2>Attendance and fees</h2>
              <p>As of {data.today}</p>
            </div>
          </div>
          <div style={{ display: "grid", gap: 10, fontSize: 12 }}>
            <div>
              <strong>Today</strong>
              <div>{attendance.today.marked ? `${number(attendance.today.present)} present, ${number(attendance.today.late)} late, ${number(attendance.today.absent)} absent` : "No attendance marked today."}</div>
            </div>
            <div>
              <strong>Last 30 days</strong>
              <div>{attendance.last30Days.marked ? `${percent(attendance.last30Days.rate)} present or late across ${number(attendance.last30Days.marked)} records` : "No attendance marked in the last 30 days."}</div>
            </div>
            <div>
              <strong>Fees</strong>
              <div>Invoiced {taka(finance.invoiced)} on {number(finance.invoices)} invoices; collected {taka(finance.collected)}; waived or discounted {taka(finance.waivedOrDiscounted)}; outstanding {taka(finance.outstanding)}.</div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="button button-outline" onClick={() => onNavigate("Attendance Reports")}>Attendance reports</button>
              <button className="button button-outline" onClick={() => onNavigate("Fee Reports")}>Fee reports</button>
              <button className="button button-outline" onClick={load}>Refresh</button>
            </div>
          </div>
        </article>
      </section>
    </>
  );
}
