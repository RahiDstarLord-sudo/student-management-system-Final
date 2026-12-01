import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";

// Administrator view of class attendance: totals per class, the sessions behind them, and
// correction of a session's marks with a recorded reason.

const STATUSES = ["Present", "Late", "Absent"];

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function localDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const fieldStyle = { padding: "9px 11px", border: "1px solid #d8deea", borderRadius: 9, background: "#fff", color: "#172033" };
const buttonStyle = { border: "1px solid #d8deea", borderRadius: 9, padding: "8px 12px", background: "#fff", color: "#344054", cursor: "pointer", fontWeight: 600 };
const primaryStyle = { ...buttonStyle, background: "#186446", borderColor: "#186446", color: "#fff" };
const tableStyle = { width: "100%", borderCollapse: "collapse", fontSize: 14 };
const cellStyle = { padding: "9px 10px", borderBottom: "1px solid #eef1f6", textAlign: "left" };

export default function AttendanceReportsPage() {
  const [from, setFrom] = useState(() => `${localDate().slice(0, 8)}01`);
  const [to, setTo] = useState(() => localDate());
  const [report, setReport] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [classFilter, setClassFilter] = useState(null);
  const [openSession, setOpenSession] = useState(null);
  const [marks, setMarks] = useState({});
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (filter = classFilter) => {
    if (!from || !to || from > to) {
      setError("Choose a valid date range.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const range = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
      const [reportRows, sessionRows] = await Promise.all([
        request(`/attendance/report?${range}`),
        request(`/attendance/sessions?${range}${filter ? `&teacherCourseId=${filter.assignmentId}` : ""}`),
      ]);
      setReport(Array.isArray(reportRows) ? reportRows : []);
      setSessions(Array.isArray(sessionRows) ? sessionRows : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [from, to, classFilter]);

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function showClass(row) {
    setClassFilter(row);
    await load(row);
  }

  async function showAll() {
    setClassFilter(null);
    await load(null);
  }

  async function open(sessionId) {
    setError("");
    setNotice("");
    try {
      const data = await request(`/attendance/sessions/${sessionId}`);
      setOpenSession(data);
      setMarks(Object.fromEntries(data.students.map((s) => [s.studentId, s.status || ""])));
      setReason("");
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveCorrection(event) {
    event.preventDefault();
    const records = openSession.students
      .filter((s) => marks[s.studentId])
      .map((s) => ({ studentId: s.studentId, status: marks[s.studentId] }));
    if (!records.length) {
      setError("Mark at least one student.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await request(`/attendance/sessions/${openSession.session.id}/records`, {
        method: "PUT",
        body: JSON.stringify({ records, reason }),
      });
      setNotice(`Attendance corrected: ${result.corrected} change${result.corrected === 1 ? "" : "s"} recorded with the reason.`);
      setOpenSession(null);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="surface" style={{ marginTop: 24, padding: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 18 }}>
        <div>
          <p style={{ margin: "0 0 6px", fontSize: 11, letterSpacing: 1.2, fontWeight: 700, color: "#64748b" }}>ATTENDANCE</p>
          <h2 style={{ margin: 0, fontSize: 24, color: "#172033" }}>Attendance Reports</h2>
          <p style={{ margin: "7px 0 0", color: "#667085", fontSize: 14 }}>
            Class attendance by course and session. Teachers correct their classes for 7 days; older sessions are corrected here with a reason.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
          <label style={{ display: "grid", gap: 4, fontSize: 13, color: "#475467" }}>From
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} style={fieldStyle} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 13, color: "#475467" }}>To
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} style={fieldStyle} />
          </label>
          <button type="button" style={primaryStyle} onClick={() => load()} disabled={loading}>{loading ? "Loading..." : "Show"}</button>
        </div>
      </div>

      {error && <div role="alert" style={{ padding: 12, borderRadius: 9, background: "#fef3f2", color: "#b42318", marginBottom: 14 }}>{error}</div>}
      {notice && <div role="status" style={{ padding: 12, borderRadius: 9, background: "#ecfdf3", color: "#027a48", marginBottom: 14 }}>{notice}</div>}

      <h3 style={{ margin: "8px 0 10px", fontSize: 17 }}>By class</h3>
      {report.length === 0 ? (
        <p style={{ color: "#667085" }}>No class attendance in this period.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={tableStyle}>
            <thead>
              <tr>{["Course", "Teacher", "Section", "Present", "Late", "Absent", "Marks", "Attendance", ""].map((h) => <th key={h} style={cellStyle}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {report.map((row) => (
                <tr key={row.assignmentId}>
                  <td style={cellStyle}>{row.courseCode} {"·"} {row.courseName}</td>
                  <td style={cellStyle}>{row.teacherName || "-"}</td>
                  <td style={cellStyle}>{row.section || "Whole semester"}</td>
                  <td style={cellStyle}>{Number(row.present || 0)}</td>
                  <td style={cellStyle}>{Number(row.late || 0)}</td>
                  <td style={cellStyle}>{Number(row.absent || 0)}</td>
                  <td style={cellStyle}>{Number(row.total || 0)}</td>
                  <td style={cellStyle}>{row.attendancePercentage == null ? "-" : `${row.attendancePercentage}%`}</td>
                  <td style={cellStyle}><button type="button" style={buttonStyle} onClick={() => showClass(row)}>Sessions</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "22px 0 10px", gap: 10, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, fontSize: 17 }}>
          Sessions{classFilter ? ` · ${classFilter.courseCode}${classFilter.section ? ` (${classFilter.section})` : ""}` : ""}
        </h3>
        {classFilter && <button type="button" style={buttonStyle} onClick={showAll}>All classes</button>}
      </div>
      {sessions.length === 0 ? (
        <p style={{ color: "#667085" }}>No sessions in this period.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={tableStyle}>
            <thead>
              <tr>{["Date", "Course", "Section", "Teacher", "Present", "Late", "Absent", ""].map((h) => <th key={h} style={cellStyle}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td style={cellStyle}>{s.date}</td>
                  <td style={cellStyle}>{s.courseCode}</td>
                  <td style={cellStyle}>{s.sectionCode || "Whole semester"}</td>
                  <td style={cellStyle}>{s.teacherName || "-"}</td>
                  <td style={cellStyle}>{s.present}</td>
                  <td style={cellStyle}>{s.late}</td>
                  <td style={cellStyle}>{s.absent}</td>
                  <td style={cellStyle}><button type="button" style={buttonStyle} onClick={() => open(s.id)}>Open</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {openSession && (
        <div role="dialog" aria-modal="true" aria-label="Correct attendance"
          style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", zIndex: 50, padding: 16 }}
          onClick={() => setOpenSession(null)}>
          <form onSubmit={saveCorrection} onClick={(e) => e.stopPropagation()}
            style={{ background: "#fff", borderRadius: 14, padding: 22, width: "min(640px, 100%)", maxHeight: "90vh", overflowY: "auto" }}>
            <h3 style={{ marginTop: 0 }}>
              {openSession.session.courseCode} {"·"} {openSession.session.date}
              {openSession.session.sectionCode ? ` · Section ${openSession.session.sectionCode}` : ""}
            </h3>
            <table style={tableStyle}>
              <thead><tr><th style={cellStyle}>Student</th><th style={cellStyle}>Status</th></tr></thead>
              <tbody>
                {openSession.students.map((s) => (
                  <tr key={s.studentId}>
                    <td style={cellStyle}>{s.name} <span style={{ color: "#667085" }}>({s.studentId})</span></td>
                    <td style={cellStyle}>
                      <select aria-label={`Status for ${s.name}`} value={marks[s.studentId] || ""} style={fieldStyle}
                        onChange={(e) => setMarks((m) => ({ ...m, [s.studentId]: e.target.value }))}>
                        <option value="">Not marked</option>
                        {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <label style={{ display: "grid", gap: 6, marginTop: 14, fontSize: 13, fontWeight: 600, color: "#475467" }}>
              Reason for the correction (required)
              <textarea required minLength={5} maxLength={500} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} style={fieldStyle} />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" style={buttonStyle} onClick={() => setOpenSession(null)}>Cancel</button>
              <button type="submit" style={primaryStyle} disabled={saving}>{saving ? "Saving..." : "Save correction"}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
