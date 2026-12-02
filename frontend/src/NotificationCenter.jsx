import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";
import "./NotificationCenter.css";

// In-app notifications and published announcements for the signed-in user (all three roles).

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Could not complete the request");
  return data;
}

const REFRESH_MS = 60000;

// Unread count for a bell; refreshes every minute and whenever refreshKey changes.
export function useUnreadNotifications(refreshKey) {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let active = true;
    const load = () => request("/my/notifications")
      .then((data) => { if (active) setUnread(Number(data.unread) || 0); })
      .catch(() => {});
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => { active = false; clearInterval(timer); };
  }, [refreshKey]);

  return unread;
}

export function NotificationList({ compact = false, onChange }) {
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await request("/my/notifications");
      setItems(Array.isArray(data.items) ? data.items : []);
      setUnread(Number(data.unread) || 0);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function markRead(item) {
    if (item.isRead) return;
    try {
      await request(`/my/notifications/${item.id}/read`, { method: "PUT" });
      setItems((current) => current.map((row) => (row.id === item.id ? { ...row, isRead: true } : row)));
      setUnread((count) => Math.max(0, count - 1));
      if (onChange) onChange();
    } catch (err) {
      setError(err.message);
    }
  }

  async function markAll() {
    try {
      await request("/my/notifications/read-all", { method: "PUT" });
      setItems((current) => current.map((row) => ({ ...row, isRead: true })));
      setUnread(0);
      if (onChange) onChange();
    } catch (err) {
      setError(err.message);
    }
  }

  const shown = compact ? items.slice(0, 8) : items;

  return (
    <div className={`nc-list${compact ? " nc-compact" : ""}`}>
      <div className="nc-head">
        <span>{unread} unread</span>
        <span className="nc-actions">
          <button type="button" className="nc-link" onClick={load}>Refresh</button>
          {unread > 0 && <button type="button" className="nc-link" onClick={markAll}>Mark all as read</button>}
        </span>
      </div>
      {error && <p className="nc-error" role="alert">{error}</p>}
      {loading ? (
        <p className="nc-muted">Loading notifications...</p>
      ) : shown.length === 0 ? (
        <p className="nc-muted">You have no notifications.</p>
      ) : (
        <ul>
          {shown.map((item) => (
            <li key={item.id}>
              <button type="button" className={`nc-item${item.isRead ? "" : " nc-unread"}`} onClick={() => markRead(item)}>
                <strong>{item.title}</strong>
                <span className="nc-meta">{item.type} · {item.createdAt}</span>
                <span className="nc-text">{item.message}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AnnouncementList() {
  const [items, setItems] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    request("/my/notices")
      .then((rows) => setItems(Array.isArray(rows) ? rows : []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="nc-muted">Loading announcements...</p>;
  if (error) return <p className="nc-error" role="alert">{error}</p>;
  if (!items.length) return <p className="nc-muted">There are no current announcements.</p>;

  return (
    <ul className="nc-list nc-announcements">
      {items.map((notice) => (
        <li key={notice.id}>
          <button type="button" className="nc-item" onClick={() => setOpenId(openId === notice.id ? null : notice.id)}>
            <strong>{notice.title}</strong>
            <span className="nc-meta">
              {notice.audience === "All" ? "Everyone" : notice.audience} · {notice.publishedAt}
              {notice.expiresOn ? ` · until ${notice.expiresOn}` : ""}
            </span>
            <span className={openId === notice.id ? "nc-body" : "nc-text"}>{notice.content}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// Teacher portal section: notifications and announcements.
export function TeacherNoticesPanel() {
  return (
    <section className="teacher-panel" id="teacher-notices">
      <div className="teacher-panel-heading">
        <div>
          <h2>Notices</h2>
          <p>Announcements from the administration and your notifications.</p>
        </div>
      </div>
      <h3 className="nc-subhead">Announcements</h3>
      <AnnouncementList />
      <h3 className="nc-subhead">Notifications</h3>
      <NotificationList />
    </section>
  );
}
