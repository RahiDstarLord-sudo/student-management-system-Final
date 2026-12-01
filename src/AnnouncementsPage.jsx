import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";

// Administrator: academic announcements. A draft is published to everyone, students or teachers
// (each recipient gets a notification), and archived when it no longer applies.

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

const EMPTY = { title: "", content: "", audience: "All", expiresOn: "" };
const AUDIENCE_LABEL = { All: "Everyone", Students: "Students", Teachers: "Teachers" };
const STATUS_CLASS = { Draft: "status-pending", Published: "status-active", Archived: "status-inactive" };

export default function AnnouncementsPage() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [filter, setFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const rows = await request("/notices");
      setItems(Array.isArray(rows) ? rows : []);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const editing = items.find((item) => item.id === editingId) || null;
  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  function startEdit(item) {
    setEditingId(item.id);
    setForm({ title: item.title, content: item.content, audience: item.audience, expiresOn: item.expiresOn || "" });
    setMessage("");
    setError("");
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY);
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      if (editingId) {
        await request(`/notices/${editingId}`, { method: "PUT", body: JSON.stringify(form) });
        setMessage("Announcement updated.");
      } else {
        await request("/notices", { method: "POST", body: JSON.stringify(form) });
        setMessage("Draft saved. Publish it when it is ready.");
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function act(item, action) {
    const question = action === "publish"
      ? `Publish "${item.title}" to ${AUDIENCE_LABEL[item.audience].toLowerCase()}? Each recipient gets a notification.`
      : `Archive "${item.title}"? It will no longer be shown to anyone.`;
    if (!window.confirm(question)) return;
    setError("");
    setMessage("");
    try {
      const data = await request(`/notices/${item.id}/${action}`, { method: "POST" });
      setMessage(action === "publish" ? `Published; ${data.recipients} notification(s) sent.` : "Announcement archived.");
      if (editingId === item.id) resetForm();
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  const visible = items.filter((item) => filter === "All" || item.status === filter);

  return (
    <section className="surface student-management">
      <div className="section-heading student-management-heading">
        <div>
          <h2>Announcements</h2>
          <p>{items.filter((item) => item.status === "Published" && !item.expired).length} currently published</p>
        </div>
        <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter by status">
          <option>All</option>
          <option>Draft</option>
          <option>Published</option>
          <option>Archived</option>
        </select>
      </div>

      {error && <p style={{ color: "#c0392b" }} role="alert">{error}</p>}
      {message && <p style={{ color: "#28764f" }}>{message}</p>}

      <form onSubmit={save} style={{ display: "grid", gap: 10, maxWidth: 640, margin: "12px 0 20px" }}>
        <strong>{editingId ? `Edit announcement` : "New announcement"}</strong>
        <label>
          Title
          <input required maxLength={180} value={form.title} onChange={update("title")} />
        </label>
        <label>
          Text
          <textarea required maxLength={10000} rows={5} value={form.content} onChange={update("content")} />
        </label>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <label>
            Audience
            <select value={form.audience} onChange={update("audience")} disabled={editing && editing.status === "Published"}>
              <option value="All">Everyone</option>
              <option value="Students">Students</option>
              <option value="Teachers">Teachers</option>
            </select>
          </label>
          <label>
            Show until (optional)
            <input type="date" value={form.expiresOn} onChange={update("expiresOn")} />
          </label>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="button button-primary" type="submit" disabled={saving}>
            {saving ? "Saving..." : editingId ? "Save changes" : "Save draft"}
          </button>
          {editingId && <button className="button button-outline" type="button" onClick={resetForm}>Cancel edit</button>}
        </div>
      </form>

      {loading ? (
        <p>Loading announcements...</p>
      ) : (
        <div className="table-scroll">
          <table className="student-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Audience</th>
                <th>Status</th>
                <th>Published</th>
                <th>Shown until</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {visible.length ? visible.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.title}</strong>
                    <div className="record-id">{item.createdBy || "-"} · {item.createdAt}</div>
                  </td>
                  <td>{AUDIENCE_LABEL[item.audience] || item.audience}</td>
                  <td>
                    <span className={`status ${STATUS_CLASS[item.status] || ""}`}>{item.status}</span>
                    {item.expired && item.status === "Published" && <div className="record-id">Expired</div>}
                  </td>
                  <td>{item.publishedAt || "-"}</td>
                  <td>{item.expiresOn || "No end date"}</td>
                  <td>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {item.status !== "Archived" && (
                        <button className="button button-outline" type="button" onClick={() => startEdit(item)}>Edit</button>
                      )}
                      {item.status === "Draft" && (
                        <button className="button button-primary" type="button" onClick={() => act(item, "publish")}>Publish</button>
                      )}
                      {item.status !== "Archived" && (
                        <button className="button button-outline" type="button" onClick={() => act(item, "archive")}>Archive</button>
                      )}
                    </div>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan="6" className="no-records">No announcements in this group.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
