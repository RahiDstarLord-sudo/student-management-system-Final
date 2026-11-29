import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";

// Fee categories and the financial report (collections, invoiced amounts, outstanding and
// overdue balances by category).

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

function localDate(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const money = (value) => `৳${Number(value || 0).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const field = { padding: "9px 11px", border: "1px solid #d8deea", borderRadius: 9, background: "#fff", color: "#172033" };
const button = { border: "1px solid #d8deea", borderRadius: 9, padding: "8px 12px", background: "#fff", color: "#344054", cursor: "pointer", fontWeight: 600 };
const primary = { ...button, background: "#1d4ed8", borderColor: "#1d4ed8", color: "#fff" };
const cell = { padding: "9px 10px", borderBottom: "1px solid #eef1f6", textAlign: "left" };
const EMPTY = { fee_code: "", fee_name: "", description: "" };

export default function FeeReportsPage() {
  const [from, setFrom] = useState(() => `${localDate().slice(0, 8)}01`);
  const [to, setTo] = useState(() => localDate());
  const [report, setReport] = useState(null);
  const [types, setTypes] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const loadTypes = useCallback(async () => {
    const rows = await request("/fee-types");
    setTypes(Array.isArray(rows) ? rows : []);
  }, []);

  const loadReport = useCallback(async () => {
    if (!from || !to || from > to) { setError("Choose a valid date range."); return; }
    setError("");
    try {
      setReport(await request(`/fees/report?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`));
    } catch (err) {
      setError(err.message);
    }
  }, [from, to]);

  useEffect(() => {
    loadTypes().catch((err) => setError(err.message));
    loadReport();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveType(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (editingId) await request(`/fee-types/${editingId}`, { method: "PUT", body: JSON.stringify(form) });
      else await request("/fee-types", { method: "POST", body: JSON.stringify(form) });
      setNotice(editingId ? "Fee category updated." : "Fee category added.");
      setForm(EMPTY);
      setEditingId(null);
      await loadTypes();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleType(type) {
    setError("");
    try {
      await request(`/fee-types/${type.id}`, { method: "PUT", body: JSON.stringify({ ...type, status: type.status === "Active" ? "Inactive" : "Active" }) });
      await loadTypes();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="surface" style={{ marginTop: 24, padding: 24 }}>
      <p style={{ margin: "0 0 6px", fontSize: 11, letterSpacing: 1.2, fontWeight: 700, color: "#64748b" }}>FINANCE AND ACCOUNTS</p>
      <h2 style={{ margin: 0, fontSize: 24, color: "#172033" }}>Fee Reports</h2>
      <p style={{ margin: "7px 0 18px", color: "#667085", fontSize: 14 }}>Fee categories and a financial report from the recorded invoices and payments.</p>
      {error && <div role="alert" style={{ padding: 12, borderRadius: 9, background: "#fef3f2", color: "#b42318", marginBottom: 14 }}>{error}</div>}
      {notice && <div role="status" style={{ padding: 12, borderRadius: 9, background: "#ecfdf3", color: "#027a48", marginBottom: 14 }}>{notice}</div>}

      <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap", marginBottom: 14 }}>
        <label style={{ display: "grid", gap: 4, fontSize: 13 }}>From<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} style={field} /></label>
        <label style={{ display: "grid", gap: 4, fontSize: 13 }}>To<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} style={field} /></label>
        <button type="button" style={primary} onClick={loadReport}>Show report</button>
      </div>

      {report && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 18 }}>
            {[
              ["Collected in period (net of refunds)", money(report.collected), `${report.paymentCount} payment(s), refunds ${money(report.refunded)}`],
              ["Waived or discounted in period", money(report.waived), "Authorized adjustments"],
              ["Invoiced (due in period)", money(report.invoiced), `${report.invoiceCount} invoice(s)`],
              ["Outstanding today", money(report.outstanding), `${report.openInvoices} open invoice(s)`],
              ["Overdue today", money(report.overdue), `${report.overdueInvoices} overdue invoice(s)`],
            ].map(([label, value, note]) => (
              <div key={label} style={{ border: "1px solid #e4e7ec", borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: 13, color: "#667085" }}>{label}</div>
                <strong style={{ fontSize: 20 }}>{value}</strong>
                <div style={{ fontSize: 12, color: "#667085" }}>{note}</div>
              </div>
            ))}
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr>{["Fee category", "Invoiced (due in period)", "Collected in period", "Outstanding today"].map((h) => <th key={h} style={cell}>{h}</th>)}</tr></thead>
              <tbody>
                {report.byCategory.map((row) => (
                  <tr key={row.category}>
                    <td style={cell}>{row.category}</td>
                    <td style={cell}>{money(row.invoiced)}</td>
                    <td style={cell}>{money(row.collected)}</td>
                    <td style={cell}>{money(row.outstanding)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <h3 style={{ margin: "26px 0 10px" }}>Fee categories</h3>
      <form onSubmit={saveType} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end", marginBottom: 12 }}>
        <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Code<input required maxLength={40} value={form.fee_code} onChange={(e) => setForm({ ...form, fee_code: e.target.value })} style={field} /></label>
        <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Name<input required maxLength={120} value={form.fee_name} onChange={(e) => setForm({ ...form, fee_name: e.target.value })} style={field} /></label>
        <label style={{ display: "grid", gap: 4, fontSize: 13, flex: 1, minWidth: 200 }}>Description<input maxLength={500} value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} style={field} /></label>
        <button type="submit" style={primary} disabled={busy}>{editingId ? "Save" : "Add category"}</button>
        {editingId && <button type="button" style={button} onClick={() => { setEditingId(null); setForm(EMPTY); }}>Cancel</button>}
      </form>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead><tr>{["Code", "Name", "Description", "Status", ""].map((h) => <th key={h} style={cell}>{h}</th>)}</tr></thead>
        <tbody>
          {types.length ? types.map((type) => (
            <tr key={type.id}>
              <td style={cell}>{type.fee_code}</td>
              <td style={cell}>{type.fee_name}</td>
              <td style={cell}>{type.description || "-"}</td>
              <td style={cell}>{type.status}</td>
              <td style={{ ...cell, whiteSpace: "nowrap" }}>
                <button type="button" style={button} onClick={() => { setEditingId(type.id); setForm({ fee_code: type.fee_code, fee_name: type.fee_name, description: type.description || "" }); }}>Edit</button>{" "}
                <button type="button" style={button} onClick={() => toggleType(type)}>{type.status === "Active" ? "Deactivate" : "Activate"}</button>
              </td>
            </tr>
          )) : <tr><td style={cell} colSpan={5}>No fee categories yet.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}
