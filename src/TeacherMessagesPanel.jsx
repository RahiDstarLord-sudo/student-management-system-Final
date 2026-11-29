import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Could not complete the request");
  return data;
}

export default function TeacherMessagesPanel() {
  const [messages, setMessages] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  async function openMessage(message) {
    setOpenId(openId === message.id ? null : message.id);
    if (message.is_read) return;
    try {
      await request(`/messages/${message.id}/read`, { method: "PUT" });
      setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, is_read: true } : item)));
    } catch (err) {
      setError(err.message);
    }
  }

  const unread = messages.filter((item) => !item.is_read).length;

  return (
    <section className="teacher-panel" id="teacher-messages">
      <div className="teacher-panel-heading">
        <div>
          <h2>Messages{unread ? ` (${unread} unread)` : ""}</h2>
          <p>Notices sent to you by the administration.</p>
        </div>
      </div>

      {error && <div className="teacher-alert teacher-alert-error">{error}</div>}

      {loading ? (
        <p>Loading messages...</p>
      ) : messages.length === 0 ? (
        <p>You have no messages.</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {messages.map((message) => (
            <li key={message.id} style={{ borderBottom: "1px solid #e2e8f0", padding: "10px 0" }}>
              <button
                type="button"
                onClick={() => openMessage(message)}
                style={{ background: "none", border: 0, padding: 0, cursor: "pointer", textAlign: "left", width: "100%", fontWeight: message.is_read ? 400 : 700 }}
              >
                {message.subject}
                <span style={{ fontWeight: 400, marginLeft: 8, opacity: 0.7 }}>
                  {new Date(message.created_at).toLocaleDateString("en-GB")}
                </span>
              </button>
              {openId === message.id && <p style={{ whiteSpace: "pre-wrap" }}>{message.body}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}