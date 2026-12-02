// Shared building blocks for the student and teacher portals: API helpers, cards, charts,
// toasts, modal, file picker. Charts are plain SVG (no chart library).
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { API_BASE } from "../services/apiConfig";
import { Icon } from "./icons";

/* ---------------- API ---------------- */

function token() {
  try {
    return localStorage.getItem("token") || "";
  } catch {
    return "";
  }
}

// JSON request against /api. A FormData body is sent as multipart.
export async function apiCall(path, options = {}) {
  const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
  const body = options.body && !isForm && typeof options.body !== "string" ? JSON.stringify(options.body) : options.body;
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    body,
    headers: {
      ...(body && !isForm ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token()}`,
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || data.message || "Could not complete the request");
    error.status = response.status;
    throw error;
  }
  return data;
}

// Files are served only to a signed-in user, so they are fetched with the token and saved.
export async function downloadFile(path, fallbackName = "download") {
  const response = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${token()}` } });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Could not download the file");
  }
  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") || "";
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  const name = match ? decodeURIComponent(match[1]) : fallbackName;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function fetchObjectUrl(path) {
  const response = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${token()}` } });
  if (!response.ok) return null;
  return URL.createObjectURL(await response.blob());
}

// Load data once (and again when deps change). Returns { data, loading, error, reload }.
export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, loading: Boolean(path), error: "" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return undefined;
    let active = true;
    setState((current) => ({ ...current, loading: true, error: "" }));
    apiCall(path)
      .then((data) => active && setState({ data, loading: false, error: "" }))
      .catch((err) => active && setState({ data: null, loading: false, error: err.message }));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick, ...deps]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { ...state, reload };
}

/* ---------------- Formatting ---------------- */

export function fmtDate(value, options = { day: "2-digit", month: "short", year: "numeric" }) {
  if (!value) return "—";
  const text = String(value);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00`) : new Date(text.replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? text : date.toLocaleDateString("en-GB", options);
}

export function fmtDateTime(value) {
  if (!value) return "—";
  const date = new Date(String(value).replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function timeAgo(value) {
  const date = new Date(String(value || "").replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return "";
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return fmtDate(value);
}

// "in 3 days", "2 h left", "overdue by 1 day"
export function dueText(value) {
  const date = new Date(String(value || "").replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return "";
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const hours = Math.round(abs / 3600000);
  const days = Math.round(abs / 86400000);
  const span = hours < 24 ? `${Math.max(1, hours)} h` : `${days} day${days === 1 ? "" : "s"}`;
  return diff >= 0 ? `${span} left` : `overdue by ${span}`;
}

export function fileSize(bytes) {
  const n = Number(bytes) || 0;
  if (!n) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

export function initials(name = "") {
  return String(name).replace(/^(dr|prof|mr|mrs|ms)\.?\s+/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/* ---------------- Toasts ---------------- */

const ToastContext = createContext({ notify: () => {} });

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const notify = useCallback((message, tone = "success") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((list) => [...list, { id, message, tone }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4200);
  }, []);
  const value = useMemo(() => ({ notify }), [notify]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="ps-toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`ps-toast is-${t.tone}`}>
            <Icon name={t.tone === "error" ? "alert" : "checkCircle"} size={18} />
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext).notify;
}

/* ---------------- Layout pieces ---------------- */

export function PageHeader({ title, subtitle, icon, actions, children }) {
  return (
    <header className="ps-page-head">
      <div className="ps-page-title">
        {icon && <span className="ps-page-icon"><Icon name={icon} size={22} /></span>}
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="ps-page-actions">{actions}</div>}
      {children}
    </header>
  );
}

export function Card({ title, subtitle, action, children, className = "", icon, pad = true }) {
  return (
    <section className={`ps-card ${pad ? "" : "is-flush"} ${className}`}>
      {(title || action) && (
        <div className="ps-card-head">
          <div className="ps-card-title">
            {icon && <span className="ps-card-icon"><Icon name={icon} size={16} /></span>}
            <div>
              {title && <h2>{title}</h2>}
              {subtitle && <p>{subtitle}</p>}
            </div>
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatCard({ label, value, hint, icon, tone = "leaf", onClick, loading }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} className={`ps-stat is-${tone}`} onClick={onClick}>
      <span className="ps-stat-icon"><Icon name={icon || "chart"} size={20} /></span>
      <span className="ps-stat-body">
        <span className="ps-stat-label">{label}</span>
        <strong className="ps-stat-value">{loading ? <span className="ps-skel ps-skel-text" /> : value}</strong>
        {hint && <span className="ps-stat-hint">{hint}</span>}
      </span>
    </Tag>
  );
}

export function Badge({ children, tone = "neutral", dot = false }) {
  return <span className={`ps-badge is-${tone}`}>{dot && <i />}{children}</span>;
}

export function EmptyState({ icon = "sparkle", title, children, action }) {
  return (
    <div className="ps-empty">
      <span className="ps-empty-icon"><Icon name={icon} size={26} /></span>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ rows = 3, height = 18 }) {
  return (
    <div className="ps-skel-stack" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <span key={i} className="ps-skel" style={{ height, width: `${92 - i * 11}%` }} />
      ))}
    </div>
  );
}

export function ErrorNote({ children, onRetry }) {
  if (!children) return null;
  return (
    <div className="ps-alert is-error" role="alert">
      <Icon name="alert" size={18} />
      <span>{children}</span>
      {onRetry && <button type="button" className="ps-btn is-ghost is-sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Alert({ tone = "info", icon, children }) {
  return (
    <div className={`ps-alert is-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <Icon name={icon || (tone === "warn" ? "alert" : tone === "success" ? "checkCircle" : "info")} size={18} />
      <div>{children}</div>
    </div>
  );
}

export function Tabs({ value, onChange, items, label = "Sections" }) {
  return (
    <div className="ps-tabs" role="tablist" aria-label={label}>
      {items.map((item) => {
        const key = typeof item === "string" ? item : item.value;
        const text = typeof item === "string" ? item : item.label;
        const count = typeof item === "string" ? null : item.count;
        return (
          <button key={key} type="button" role="tab" aria-selected={value === key} className={value === key ? "is-active" : ""} onClick={() => onChange(key)}>
            {text}
            {count !== null && count !== undefined && <span className="ps-tab-count">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({ open, title, onClose, children, footer, wide = false }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const onKey = (event) => {
      if (event.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", onKey);
    setTimeout(() => (ref.current?.querySelector(".ps-modal-body input:not([type=hidden]):not([type=file]), .ps-modal-body textarea, .ps-modal-body select") || ref.current?.querySelector("button"))?.focus(), 30);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="ps-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`ps-modal ${wide ? "is-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <div className="ps-modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="ps-icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="ps-modal-body">{children}</div>
        {footer && <div className="ps-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children, wide = false }) {
  return (
    <label className={`ps-field ${wide ? "is-wide" : ""}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function FilePicker({ file, onChange, accept, hint = "PDF, Word, PowerPoint, Excel, images or ZIP · up to 10 MB" }) {
  const inputRef = useRef(null);
  const [drag, setDrag] = useState(false);
  return (
    <div
      className={`ps-drop ${drag ? "is-drag" : ""} ${file ? "has-file" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files[0]) onChange(e.dataTransfer.files[0]); }}
    >
      <input ref={inputRef} type="file" accept={accept} hidden onChange={(e) => onChange(e.target.files[0] || null)} />
      <Icon name={file ? "file" : "upload"} size={22} />
      {file ? (
        <div className="ps-drop-file">
          <strong>{file.name}</strong>
          <small>{fileSize(file.size)}</small>
        </div>
      ) : (
        <div className="ps-drop-file">
          <strong>Drop a file here or <button type="button" className="ps-linkish" onClick={() => inputRef.current?.click()}>browse</button></strong>
          <small>{hint}</small>
        </div>
      )}
      {file && <button type="button" className="ps-icon-btn" aria-label="Remove file" onClick={() => onChange(null)}><Icon name="x" size={16} /></button>}
    </div>
  );
}

export function Avatar({ name, src, size = 36 }) {
  return (
    <span className="ps-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      {src ? <img src={src} alt="" /> : initials(name)}
    </span>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search" }) {
  return (
    <label className="ps-search">
      <Icon name="search" size={16} />
      <input type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/* ---------------- Charts (SVG) ---------------- */

const SERIES = ["var(--ps-c1)", "var(--ps-c2)", "var(--ps-c3)", "var(--ps-c4)", "var(--ps-c5)", "var(--ps-c6)", "var(--ps-c7)"];

// Circular progress for a single percentage.
export function Ring({ value, size = 120, stroke = 11, label, sub, tone }) {
  const pct = value === null || value === undefined ? 0 : Math.max(0, Math.min(100, Number(value)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = tone || (pct >= 75 ? "var(--ps-good)" : pct >= 60 ? "var(--ps-warn)" : "var(--ps-bad)");
  return (
    <div className="ps-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label || ""} ${value === null || value === undefined ? "no data" : `${pct}%`}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ps-track)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: "stroke-dasharray .8s ease" }}
        />
      </svg>
      <div className="ps-ring-center">
        <strong>{label ?? (value === null || value === undefined ? "—" : `${pct}%`)}</strong>
        {sub && <small>{sub}</small>}
      </div>
    </div>
  );
}

// Horizontal bars with labels; value 0-max.
export function BarList({ items, max = 100, unit = "%", threshold }) {
  if (!items.length) return null;
  return (
    <ul className="ps-barlist">
      {items.map((item) => {
        const v = item.value === null || item.value === undefined ? null : Number(item.value);
        const pct = v === null ? 0 : Math.max(0, Math.min(100, (v / max) * 100));
        const low = threshold !== undefined && v !== null && v < threshold;
        return (
          <li key={item.label}>
            <div className="ps-barlist-top">
              <span title={item.title || item.label}>{item.label}</span>
              <strong className={low ? "is-low" : ""}>{v === null ? "—" : `${v}${unit}`}</strong>
            </div>
            <div className="ps-barlist-track">
              <span className={`ps-barlist-fill ${low ? "is-low" : ""}`} style={{ width: `${pct}%`, background: low ? undefined : item.color }} />
              {threshold !== undefined && <i className="ps-barlist-mark" style={{ left: `${(threshold / max) * 100}%` }} title={`Minimum ${threshold}${unit}`} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// Vertical column chart (e.g. grade distribution).
export function ColumnChart({ data, height = 180, valueLabel = "" }) {
  const max = Math.max(1, ...data.map((d) => Number(d.value) || 0));
  return (
    <div className="ps-columns" style={{ height }} role="img" aria-label={data.map((d) => `${d.label}: ${d.value}${valueLabel}`).join(", ")}>
      {data.map((d, i) => (
        <div className="ps-col" key={d.label}>
          <span className="ps-col-value">{d.value}</span>
          <span className="ps-col-bar" style={{ height: `${((Number(d.value) || 0) / max) * 100}%`, background: d.color || SERIES[i % SERIES.length] }} />
          <span className="ps-col-label">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

// Line/area chart over labelled points; values may be null (gaps are skipped).
export function LineChart({ points, min = 0, max, height = 190, format = (v) => v, color = "var(--ps-c1)" }) {
  const width = 420;
  const pad = { l: 34, r: 14, t: 14, b: 28 };
  const values = points.map((p) => p.value).filter((v) => v !== null && v !== undefined);
  const top = max ?? Math.max(1, ...values) * 1.1;
  const x = (i) => pad.l + (points.length <= 1 ? (width - pad.l - pad.r) / 2 : (i * (width - pad.l - pad.r)) / (points.length - 1));
  const y = (v) => pad.t + (1 - (v - min) / (top - min || 1)) * (height - pad.t - pad.b);
  const real = points.map((p, i) => ({ ...p, i })).filter((p) => p.value !== null && p.value !== undefined);
  const line = real.map((p, k) => `${k ? "L" : "M"}${x(p.i)},${y(p.value)}`).join(" ");
  const area = real.length ? `${line} L${x(real[real.length - 1].i)},${height - pad.b} L${x(real[0].i)},${height - pad.b} Z` : "";
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => min + f * (top - min));
  const gid = useId().replace(/:/g, "");
  return (
    <svg className="ps-line" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={points.map((p) => `${p.label}: ${p.value ?? "no data"}`).join(", ")}>
      <defs>
        <linearGradient id={`g${gid}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {grid.map((g) => (
        <g key={g}>
          <line x1={pad.l} x2={width - pad.r} y1={y(g)} y2={y(g)} className="ps-line-grid" />
          <text x={pad.l - 6} y={y(g) + 4} textAnchor="end" className="ps-line-axis">{format(Math.round(g * 100) / 100)}</text>
        </g>
      ))}
      {area && <path d={area} fill={`url(#g${gid})`} />}
      {line && <path d={line} fill="none" stroke={color} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      {real.map((p) => (
        <g key={p.label}>
          <circle cx={x(p.i)} cy={y(p.value)} r="4.5" fill="var(--ps-surface)" stroke={color} strokeWidth="2.4" vectorEffect="non-scaling-stroke" />
        </g>
      ))}
      {points.map((p, i) => (
        <text key={p.label} x={x(i)} y={height - 8} textAnchor="middle" className="ps-line-axis">{p.label}</text>
      ))}
    </svg>
  );
}

// Donut with legend.
export function Donut({ data, size = 150, stroke = 20, center, sub }) {
  const total = data.reduce((s, d) => s + (Number(d.value) || 0), 0);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="ps-donut">
      <div className="ps-ring" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={data.map((d) => `${d.label} ${d.value}`).join(", ")}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ps-track)" strokeWidth={stroke} />
          {total > 0 && data.map((d, i) => {
            const len = ((Number(d.value) || 0) / total) * c;
            const el = (
              <circle key={d.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color || SERIES[i % SERIES.length]} strokeWidth={stroke}
                strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-offset} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="ps-ring-center"><strong>{center ?? total}</strong>{sub && <small>{sub}</small>}</div>
      </div>
      <ul className="ps-legend">
        {data.map((d, i) => (
          <li key={d.label}><i style={{ background: d.color || SERIES[i % SERIES.length] }} />{d.label}<strong>{d.display ?? d.value}</strong></li>
        ))}
      </ul>
    </div>
  );
}

export function Progress({ value, max = 100, tone }) {
  const pct = Math.max(0, Math.min(100, ((Number(value) || 0) / (max || 1)) * 100));
  return <span className={`ps-progress ${tone ? `is-${tone}` : ""}`}><span style={{ width: `${pct}%` }} /></span>;
}

/* ---------------- Week helpers ---------------- */

export const WEEK_DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

export function todayName(date = new Date()) {
  return date.toLocaleDateString("en-US", { weekday: "long" });
}

export function hhmm(value) {
  return String(value || "").slice(0, 5);
}

export function nowMinutes(date = new Date()) {
  return date.getHours() * 60 + date.getMinutes();
}

export function minutesOf(value) {
  const [h, m] = hhmm(value).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}
