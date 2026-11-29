import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";

const LEAVE_TYPES = ["Sick leave", "Casual leave", "Family event", "Other"];

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Could not complete the request");
  return data;
}

export default function TeacherLeavePanel() {
  const [leaves, setLeaves] = useState([]);
  const [form, setForm] = useState({ type: LEAVE_TYPES[0], from: "", to: "", reason: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const rows = await request("/teachers/me/leaves");
      setLeaves(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await request("/teachers/me/leaves", { method: "POST", body: JSON.stringify(form) });
      setForm({ type: LEAVE_TYPES[0], from: "", to: "", reason: "" });
      setMessage("Leave request submitted.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function cancel(id) {
    setError("");
    setMessage("");
    try {
      await request(`/teachers/me/leaves/${id}`, { method: "DELETE" });
      setMessage("Leave request cancelled.");
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  return (
    <section className="teacher-panel" id="teacher-leave">
      <div className="teacher-panel-heading">
        <div>
          <h2>Leave requests</h2>
          <p>Submit a leave request for administrator approval.</p>
        </div>
      </div>

      {error && <div className="teacher-alert teacher-alert-error">{error}</div>}
      {message && <div className="teacher-alert teacher-alert-success">{message}</div>}

      <form onSubmit={submit} style={{ display: "grid", gap: 8, maxWidth: 480 }}>
        <label>
          Type{" "}
          <select value={form.type} onChange={update("type")}>
            {LEAVE_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label>From <input type="date" required value={form.from} onChange={update("from")} /></label>
        <label>To <input type="date" required value={form.to} onChange={update("to")} /></label>
        <label>
          Reason
          <textarea required maxLength={500} rows={3} value={form.reason} onChange={update("reason")} />
        </label>
        <button type="submit" disabled={saving}>{saving ? "Submitting..." : "Submit request"}</button>
      </form>

      {loading ? (
        <p>Loading leave requests...</p>
      ) : leaves.length === 0 ? (
        <p>You have not submitted any leave requests.</p>
      ) : (
        <div className="teacher-table-wrap">
          <table className="teacher-table">
            <thead>
              <tr><th>Type</th><th>From</th><th>To</th><th>Reason</th><th>Status</th><th>Review note</th><th /></tr>
            </thead>
            <tbody>
              {leaves.map((leave) => (
                <tr key={leave.id}>
                  <td>{leave.type}</td>
                  <td>{leave.from}</td>
                  <td>{leave.to}</td>
                  <td>{leave.reason}</td>
                  <td>{leave.status}</td>
                  <td>{leave.reviewNote || (leave.reviewedAt ? "No note" : "-")}</td>
                  <td>
                    {leave.status === "Pending" && (
                      <button type="button" onClick={() => cancel(leave.id)}>Cancel</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}