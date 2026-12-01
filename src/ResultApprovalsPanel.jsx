import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";

// Result approval of each course of the selected examination: submitted results are approved
// or returned with a note; publication needs every course approved.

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

export default function ResultApprovalsPanel({ examinationId, published, onChange }) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!examinationId) { setRows([]); return; }
    try {
      const data = await request(`/exam-results/approvals?examinationId=${encodeURIComponent(examinationId)}`);
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    }
  }, [examinationId]);

  useEffect(() => { load(); }, [load, published]);

  async function act(row, action) {
    let body;
    if (action === "return") {
      const note = window.prompt(`Why are the ${row.courseCode} results returned? (5 to 500 characters)`);
      if (note === null) return;
      body = JSON.stringify({ note });
    }
    setBusy(`${row.examCourseId}-${action}`);
    setError("");
    setNotice("");
    try {
      const result = await request(`/exam-results/approvals/${row.examCourseId}/${action}`, { method: "POST", ...(body ? { body } : {}) });
      setNotice(`${row.courseCode}: ${result.status}.`);
      await load();
      if (onChange) await onChange();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  if (!examinationId) return null;
  const approved = rows.filter((row) => row.status === "Approved").length;

  return (
    <>
      <div className="section-heading" style={{ marginTop: 28 }}>
        <div>
          <h2>Result approval</h2>
          <p>{approved} of {rows.length} course(s) approved. Results are published only when every course is approved.</p>
        </div>
      </div>
      {error && <p style={{ color: "#c0392b" }}>{error}</p>}
      {notice && <p style={{ color: "#027a48" }}>{notice}</p>}
      <div className="table-scroll"><table className="student-table">
        <thead><tr><th>Course</th><th>Eligible</th><th>Marked</th><th>Missing</th><th>Status</th><th>Note</th><th /></tr></thead>
        <tbody>
          {rows.length ? rows.map((row) => (
            <tr key={row.examCourseId}>
              <td>{row.courseCode} - {row.courseName}</td>
              <td>{row.eligible}</td>
              <td>{row.marked}</td>
              <td>{row.missing}</td>
              <td>{row.status}{row.submittedAt && row.status !== "Draft" ? ` (${row.submittedAt})` : ""}</td>
              <td>{row.note || "-"}</td>
              <td style={{ whiteSpace: "nowrap" }}>
                {!published && (row.status === "Draft" || row.status === "Returned") && (
                  <button type="button" className="button" disabled={Boolean(busy) || row.missing > 0} onClick={() => act(row, "submit")}>Submit</button>
                )}
                {!published && row.status === "Submitted" && (
                  <button type="button" className="button button-primary" disabled={Boolean(busy)} onClick={() => act(row, "approve")}>Approve</button>
                )}
                {!published && (row.status === "Submitted" || row.status === "Approved") && (
                  <button type="button" className="button" disabled={Boolean(busy)} onClick={() => act(row, "return")}>Return</button>
                )}
              </td>
            </tr>
          )) : <tr><td colSpan="7">No courses in this examination.</td></tr>}
        </tbody>
      </table></div>
    </>
  );
}
