import { useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";

// Semester fee assignment and the adjustment dialog of the Fees & Payments page.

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

export function SemesterFeeForm({ feeTypes, onCreated }) {
  const [years, setYears] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [form, setForm] = useState({ academicYearId: "", semesterId: "", feeTypeId: "", title: "", amount: "", dueDate: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    request("/academic-years").then((rows) => setYears(Array.isArray(rows) ? rows : [])).catch(() => {});
    request("/semesters").then((rows) => setSemesters(Array.isArray(rows) ? rows.filter((s) => s.status === "Active") : [])).catch(() => {});
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (!window.confirm("Create this invoice for every student with an active enrollment in the semester? Students who already have it are skipped.")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request("/fees/semester", { method: "POST", body: JSON.stringify(form) });
      setNotice(`${result.created} invoice(s) created, ${result.skipped} student(s) already had this fee.`);
      if (onCreated) await onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const set = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.value }));
  return (
    <section className="surface fee-form-card">
      <div className="section-heading"><div><h2>Semester fee</h2><p>Charge one fee to every student with an active enrollment in a semester.</p></div></div>
      {error && <div className="fee-alert fee-alert-error">{error}</div>}
      {notice && <div className="fee-alert">{notice}</div>}
      <form className="fee-form-grid" onSubmit={submit}>
        <label className="fee-field"><span>Academic year</span>
          <select required value={form.academicYearId} onChange={set("academicYearId")}>
            <option value="">Select academic year</option>
            {years.map((y) => <option key={y.id} value={y.id}>{y.year_name}</option>)}
          </select>
        </label>
        <label className="fee-field"><span>Semester</span>
          <select required value={form.semesterId} onChange={set("semesterId")}>
            <option value="">Select semester</option>
            {semesters.map((s) => <option key={s.id} value={s.id}>{s.department_code ? `${s.department_code} - ` : ""}{s.semester_name}</option>)}
          </select>
        </label>
        <label className="fee-field"><span>Fee category</span>
          <select value={form.feeTypeId} onChange={set("feeTypeId")}>
            <option value="">No category</option>
            {feeTypes.map((t) => <option key={t.id} value={t.id}>{t.fee_name}</option>)}
          </select>
        </label>
        <label className="fee-field"><span>Fee description</span><input required maxLength={180} value={form.title} onChange={set("title")} placeholder="e.g. Semester 1 tuition" /></label>
        <label className="fee-field"><span>Amount (BDT)</span><input required type="number" min="0.01" step="0.01" value={form.amount} onChange={set("amount")} /></label>
        <label className="fee-field"><span>Due date</span><input required type="date" min={(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })()} value={form.dueDate} onChange={set("dueDate")} /></label>
        <div className="fee-form-actions"><button className="button button-primary" type="submit" disabled={busy}>{busy ? "Creating..." : "Create semester invoices"}</button></div>
      </form>
    </section>
  );
}

export function AdjustmentDialog({ invoice, onClose, onSaved }) {
  const [form, setForm] = useState({ type: "Waiver", amount: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const netPaid = Number(invoice.paid || 0) - Number(invoice.refunded || 0);
  // Policy: a waiver or discount can lower the charge to zero (also after payment); a refund returns
  // only the credit, the money paid above the amount charged.
  const charged = Number(invoice.netAmount ?? invoice.amount ?? 0);
  const credit = Number(invoice.credit || 0);
  const limit = form.type === "Refund" ? credit : charged;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request(`/fees/${invoice.id}/adjustments`, { method: "POST", body: JSON.stringify(form) });
      if (onSaved) await onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <section className="modal fee-payment-modal" role="dialog" aria-modal="true" aria-labelledby="fee-adjust-title">
        <div className="modal-heading">
          <div><p className="eyebrow">INVOICE {invoice.invoiceNo}</p><h2 id="fee-adjust-title">Authorized adjustment</h2><span>Charged {charged.toFixed(2)} {"·"} Paid {netPaid.toFixed(2)} {"·"} Due {invoice.due.toFixed(2)}{credit > 0 ? ` · Credit ${credit.toFixed(2)}` : ""}</span></div>
          <button className="modal-close" type="button" onClick={onClose}>{"×"}</button>
        </div>
        {error && <div className="fee-alert fee-alert-error">{error}</div>}
        <form onSubmit={submit}>
          <label>Type<select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="Waiver">Waiver (lowers the amount owed)</option>
            <option value="Discount">Discount (lowers the amount owed)</option>
            <option value="Refund">Refund (returns the credit: money paid above the charge)</option>
          </select></label>
          <label>Amount (BDT, at most {limit.toFixed(2)})<input required type="number" min="0.01" max={limit} step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
          <label>Reason (required)<textarea required minLength={5} maxLength={500} rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
          <div className="modal-actions">
            <button className="button button-outline" type="button" onClick={onClose}>Cancel</button>
            <button className="button button-primary" type="submit" disabled={busy || limit <= 0}>{busy ? "Saving..." : "Record adjustment"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
