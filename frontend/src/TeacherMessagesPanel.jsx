import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";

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

const EMPTY = { studentId: "", subject: "", body: "" };

export default function TeacherMessagesPanel() {
  const [messages, setMessages] = useState([]);
  const [students, setStudents] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [replyId, setReplyId] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [view, setView] = useState("Received");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const rows = await request("/teachers/me/messages");
      setMessages(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    request("/teachers/me/students")
      .then((rows) => setStudents(Array.isArray(rows) ? rows : []))
      .catch(() => setStudents([]));
  }, []);

  async function openMessage(message) {
    setOpenId(openId === message.id ? null : message.id);
    if (message.is_read || message.is_sent) return;
    try {
      await request(`/messages/${message.id}/read`, { method: "PUT" });
      setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, is_read: true } : item)));
    } catch (err) {
      setError(err.message);
    }
  }

  async function send(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await request("/teachers/me/messages", { method: "POST", body: JSON.stringify(form) });
      setForm(EMPTY);
      setNotice(`Message sent to ${data.recipient_count} student${data.recipient_count === 1 ? "" : "s"}.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(event, message) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(`/messages/${message.id}/reply`, { method: "POST", body: JSON.stringify({ body: replyText }) });
      setReplyId(null);
      setReplyText("");
      setNotice("Reply sent.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const received = messages.filter((item) => !item.is_sent);
  const unread = received.filter((item) => !item.is_read).length;
  const shown = view === "Received" ? received : messages.filter((item) => item.is_sent);

  return (
    <section className="teacher-panel" id="teacher-messages">
      <div className="teacher-panel-heading">
        <div>
          <h2>Messages{unread ? ` (${unread} unread)` : ""}</h2>
          <p>Messages from the administration and your students, and messages you send to the students of your classes.</p>
        </div>
      </div>

      {error && <div className="teacher-alert teacher-alert-error">{error}</div>}
      {notice && <div className="teacher-alert teacher-alert-success">{notice}</div>}

      <form onSubmit={send} style={{ display: "grid", gap: 8, maxWidth: 560, marginBottom: 16 }}>
        <strong>Write to your students</strong>
        <label>
          To{" "}
          <select required value={form.studentId} onChange={update("studentId")}>
            <option value="">Choose a student</option>
            {students.length > 0 && <option value="all">All my students ({students.length})</option>}
            {students.map((student) => (
              <option key={student.studentId} value={student.studentId}>{student.name} ({student.studentId})</option>
            ))}
          </select>
        </label>
        <label>Subject <input required maxLength={180} value={form.subject} onChange={update("subject")} /></label>
        <label>
          Message
          <textarea required maxLength={10000} rows={4} value={form.body} onChange={update("body")} />
        </label>
        <button type="submit" disabled={busy || !students.length}>{busy ? "Sending..." : "Send message"}</button>
        {!students.length && <small>No students are enrolled in your active classes yet.</small>}
      </form>

      <div className="ps-tabs" role="tablist" aria-label="Messages" style={{ marginTop: 18 }}>
        {["Received", "Sent"].map((item) => (
          <button key={item} type="button" role="tab" aria-selected={view === item} className={view === item ? "is-active" : ""} onClick={() => setView(item)}>{item}</button>
        ))}
      </div>

      {loading ? (
        <p>Loading messages...</p>
      ) : shown.length === 0 ? (
        <p>{view === "Received" ? "You have no messages." : "You have not sent any messages."}</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {shown.map((message) => (
            <li key={message.id} style={{ borderBottom: "1px solid #e2e8f0", padding: "10px 0" }}>
              <button
                type="button"
                onClick={() => openMessage(message)}
                style={{ background: "none", border: 0, padding: 0, cursor: "pointer", textAlign: "left", width: "100%", fontWeight: message.is_read || message.is_sent ? 400 : 700 }}
              >
                {message.subject}
                <span style={{ fontWeight: 400, marginLeft: 8, opacity: 0.7 }}>
                  {message.is_sent ? `To ${message.recipient_email || "-"}` : `From ${message.sender_email || "-"}`}
                  {" · "}{new Date(message.created_at).toLocaleDateString("en-GB")}
                  {message.is_sent ? (message.is_read ? " · Read" : " · Unread") : ""}
                </span>
              </button>
              {openId === message.id && (
                <div>
                  <p style={{ whiteSpace: "pre-wrap" }}>{message.body}</p>
                  {!message.is_sent && (replyId === message.id ? (
                    <form onSubmit={(event) => sendReply(event, message)} style={{ display: "grid", gap: 6, maxWidth: 560 }}>
                      <textarea required maxLength={10000} rows={3} value={replyText} onChange={(event) => setReplyText(event.target.value)} aria-label="Reply" />
                      <span style={{ display: "flex", gap: 8 }}>
                        <button type="submit" disabled={busy}>Send reply</button>
                        <button type="button" onClick={() => setReplyId(null)}>Cancel</button>
                      </span>
                    </form>
                  ) : (
                    <button type="button" onClick={() => { setReplyId(message.id); setReplyText(""); }}>Reply</button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
