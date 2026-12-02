// The frame both portals share: sidebar navigation (collapsible on desktop, a drawer on
// phones), a top bar with breadcrumbs, theme switch, notification bell and profile menu.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./icons";
import { Avatar, ToastProvider, apiCall, timeAgo } from "./ui";
import "./portal.css";

const THEME_KEY = "gf-theme";
const COLLAPSE_KEY = "gf-sidebar-collapsed";

function readStored(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked: the choice lasts for this visit only
  }
}

export function useTheme() {
  const [theme, setTheme] = useState(() => {
    const stored = readStored(THEME_KEY, "");
    if (stored === "dark" || stored === "light") return stored;
    return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    writeStored(THEME_KEY, theme);
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [theme]);
  return [theme, setTheme];
}

// The open page is kept in the address (#/assignments) so a reload or the Back button keeps it.
export function useHashView(defaultKey, keys) {
  const valid = useMemo(() => new Set(keys), [keys]);
  const read = useCallback(() => {
    const key = decodeURIComponent(window.location.hash.replace(/^#\/?/, ""));
    return valid.has(key) ? key : defaultKey;
  }, [valid, defaultKey]);
  const [view, setView] = useState(read);
  useEffect(() => {
    const onHash = () => setView(read());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [read]);
  const go = useCallback((key) => {
    if (!valid.has(key)) return;
    if (window.location.hash !== `#/${key}`) window.location.hash = `/${key}`;
    setView(key);
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  }, [valid]);
  return [view, go];
}

function NotificationBell({ onOpenAll }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unread: 0 });
  const ref = useRef(null);

  const load = useCallback(() => {
    apiCall("/my/notifications").then((d) => setData({ items: Array.isArray(d.items) ? d.items : [], unread: Number(d.unread) || 0 })).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  async function markAll() {
    await apiCall("/my/notifications/read-all", { method: "PUT" }).catch(() => {});
    load();
  }

  async function openItem(item) {
    if (!item.isRead) await apiCall(`/my/notifications/${item.id}/read`, { method: "PUT" }).catch(() => {});
    load();
  }

  return (
    <div className="ps-pop-wrap" ref={ref}>
      <button type="button" className="ps-icon-btn ps-bell" aria-label={`Notifications, ${data.unread} unread`} aria-expanded={open} onClick={() => { setOpen(!open); if (!open) load(); }}>
        <Icon name="bell" size={19} />
        {data.unread > 0 && <span className="ps-bell-dot">{data.unread > 9 ? "9+" : data.unread}</span>}
      </button>
      {open && (
        <div className="ps-pop ps-notif-pop" role="dialog" aria-label="Notifications">
          <div className="ps-pop-head">
            <strong>Notifications</strong>
            {data.unread > 0 && <button type="button" className="ps-linkish" onClick={markAll}>Mark all read</button>}
          </div>
          <ul className="ps-notif-list">
            {data.items.length === 0 && <li className="ps-notif-empty">You're all caught up.</li>}
            {data.items.slice(0, 8).map((item) => (
              <li key={item.id}>
                <button type="button" className={item.isRead ? "" : "is-unread"} onClick={() => openItem(item)}>
                  <span className="ps-notif-dot" />
                  <span className="ps-notif-text">
                    <strong>{item.title}</strong>
                    <span>{item.message}</span>
                    <small>{timeAgo(item.createdAt || item.created_at)}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {onOpenAll && <button type="button" className="ps-pop-foot" onClick={() => { setOpen(false); onOpenAll(); }}>View all notifications</button>}
        </div>
      )}
    </div>
  );
}

function ProfileMenu({ user, items = [], onLogout, onNavigate }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="ps-pop-wrap" ref={ref}>
      <button type="button" className="ps-profile-btn" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>
        <Avatar name={user.name} src={user.photo} size={34} />
        <span className="ps-profile-text">
          <strong>{user.name}</strong>
          <small>{user.code}</small>
        </span>
        <Icon name="chevronDown" size={16} />
      </button>
      {open && (
        <div className="ps-pop ps-menu" role="menu">
          <div className="ps-menu-id">
            <Avatar name={user.name} src={user.photo} size={42} />
            <div><strong>{user.name}</strong><small>{user.subtitle}</small></div>
          </div>
          {items.map((item) => (
            <button key={item.key} type="button" role="menuitem" onClick={() => { setOpen(false); onNavigate(item.key); }}>
              <Icon name={item.icon} size={17} />{item.label}
            </button>
          ))}
          <button type="button" role="menuitem" className="is-danger" onClick={onLogout}>
            <Icon name="logout" size={17} />Log out
          </button>
        </div>
      )}
    </div>
  );
}

export default function PortalShell({
  portalLabel,
  nav,
  active,
  onNavigate,
  user,
  onLogout,
  profileItems,
  notificationsKey,
  children,
}) {
  const [theme, setTheme] = useTheme();
  const [collapsed, setCollapsed] = useState(() => readStored(COLLAPSE_KEY, "0") === "1");
  const [drawer, setDrawer] = useState(false);

  useEffect(() => writeStored(COLLAPSE_KEY, collapsed ? "1" : "0"), [collapsed]);
  useEffect(() => {
    if (!drawer) return undefined;
    const esc = (e) => { if (e.key === "Escape") setDrawer(false); };
    document.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [drawer]);

  const flat = nav.flatMap((group) => group.items.map((item) => ({ ...item, group: group.label })));
  const current = flat.find((item) => item.key === active) || flat[0];

  function go(key) {
    setDrawer(false);
    onNavigate(key);
  }

  return (
    <ToastProvider>
      <div className={`ps-root ${collapsed ? "is-collapsed" : ""} ${drawer ? "is-drawer" : ""}`} data-theme={theme}>
        <a className="ps-skip" href="#ps-main">Skip to content</a>
        <aside className="ps-sidebar" aria-label={`${portalLabel} navigation`}>
          <div className="ps-brand">
            <span className="ps-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 32 32" width="22" height="22"><path d="M16 3 4 9v2h24V9L16 3zM6 13v10h3V13H6zm6 0v10h3V13h-3zm5 0v10h3V13h-3zm6 0v10h3V13h-3zM4 25v3h24v-3H4z" fill="currentColor" /></svg>
            </span>
            <span className="ps-brand-text">
              <strong>Greenfield</strong>
              <small>{portalLabel}</small>
            </span>
            <button type="button" className="ps-icon-btn ps-drawer-close" aria-label="Close menu" onClick={() => setDrawer(false)}><Icon name="x" /></button>
          </div>

          <nav className="ps-nav">
            {nav.map((group) => (
              <div className="ps-nav-group" key={group.label}>
                <span className="ps-nav-label">{group.label}</span>
                {group.items.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`ps-nav-item ${active === item.key ? "is-active" : ""}`}
                    aria-current={active === item.key ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                    onClick={() => go(item.key)}
                  >
                    <Icon name={item.icon} size={19} />
                    <span className="ps-nav-text">{item.label}</span>
                    {item.badge ? <span className={`ps-nav-badge ${item.badgeTone ? `is-${item.badgeTone}` : ""}`}>{item.badge}</span> : null}
                  </button>
                ))}
              </div>
            ))}
          </nav>

          <div className="ps-sidebar-foot">
            <button type="button" className="ps-nav-item ps-collapse" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
              <Icon name={collapsed ? "chevronRight" : "chevronLeft"} size={19} />
              <span className="ps-nav-text">Collapse</span>
            </button>
          </div>
        </aside>
        <div className="ps-scrim" onClick={() => setDrawer(false)} aria-hidden="true" />

        <div className="ps-main-col">
          <header className="ps-topbar">
            <button type="button" className="ps-icon-btn ps-hamburger" aria-label="Open menu" onClick={() => setDrawer(true)}><Icon name="menu" /></button>
            <nav className="ps-crumbs" aria-label="Breadcrumb">
              <ol>
                <li><button type="button" onClick={() => go(flat[0].key)}>{portalLabel}</button></li>
                {current && current.group && <li className="ps-crumb-group">{current.group}</li>}
                {current && <li aria-current="page">{current.label}</li>}
              </ol>
            </nav>
            <div className="ps-top-actions">
              <button
                type="button"
                className="ps-icon-btn ps-theme-btn"
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                title={theme === "dark" ? "Light mode" : "Dark mode"}
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              >
                <Icon name={theme === "dark" ? "sun" : "moon"} size={19} />
              </button>
              <NotificationBell key={notificationsKey} onOpenAll={() => go(nav.flatMap((g) => g.items).find((i) => i.notifications)?.key || flat[0].key)} />
              <ProfileMenu user={user} items={profileItems} onLogout={onLogout} onNavigate={go} />
            </div>
          </header>

          <main className="ps-content" id="ps-main" tabIndex={-1}>
            <div className="ps-content-inner" key={active}>{children}</div>
          </main>
          <footer className="ps-footer">Greenfield University · {portalLabel} · {new Date().getFullYear()}</footer>
        </div>
      </div>
    </ToastProvider>
  );
}
