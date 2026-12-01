
const db = require("../config/db");
const { isRealDate } = require("../utils/dateUtils");
const { writeAuditLog } = require("../utils/auditLogger");

// ---- money: amounts are positive with at most two decimals; comparisons use whole paisa
const MAX_AMOUNT = 99999999.99;
const toCents = (value) => Math.round(Number(value) * 100);
function validMoney(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= MAX_AMOUNT && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
}
function localToday() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
const receiptNo = (paymentId) => `RCPT-${String(paymentId).padStart(6, "0")}`;

// ---- adjustments (fee policy decided 2026-12-01): a waiver or discount lowers the amount charged,
// down to zero, also on an invoice already paid (a scholarship after payment); money paid above the
// amount charged is a credit, and a refund returns at most that credit, so the student never owes
// again because of a refund.
const REDUCED_SQL = "(SELECT COALESCE(SUM(a.amount), 0) FROM fee_adjustments a WHERE a.fee_id = f.id AND a.adjustment_type IN ('Waiver', 'Discount'))";
const REFUNDED_SQL = "(SELECT COALESCE(SUM(a.amount), 0) FROM fee_adjustments a WHERE a.fee_id = f.id AND a.adjustment_type = 'Refund')";
const ADJUSTMENT_TYPES = ["Waiver", "Discount", "Refund"];
function balanceCents(amount, reduced, paid, refunded) {
  return Math.max(0, toCents(amount) - toCents(reduced) - (toCents(paid) - toCents(refunded)));
}

async function createAdjustment(req, res) {
  const feeId = Number(req.params.id);
  const type = String(req.body?.type || "");
  const amount = req.body?.amount;
  const reason = String(req.body?.reason || "").trim();
  if (!Number.isInteger(feeId) || feeId < 1) return res.status(400).json({ error: "Invalid invoice" });
  if (!ADJUSTMENT_TYPES.includes(type) || !validMoney(amount) || reason.length < 5 || reason.length > 500) {
    return res.status(400).json({ error: "Choose Waiver, Discount or Refund, an amount with at most two decimals and a reason of 5 to 500 characters" });
  }
  let conn;
  let inTransaction = false;
  try {
    conn = await db.promise().getConnection();
    await conn.beginTransaction();
    inTransaction = true;
    const [rows] = await conn.query(
      `SELECT f.id, f.invoice_no, f.student_id, f.amount, f.status,
              (SELECT COALESCE(SUM(p.amount), 0) FROM fee_payments p WHERE p.fee_id = f.id) AS paid,
              ${REDUCED_SQL} AS reduced, ${REFUNDED_SQL} AS refunded
       FROM fee_invoices f WHERE f.id = ? FOR UPDATE`,
      [feeId]
    );
    if (!rows.length) { await conn.rollback(); inTransaction = false; return res.status(404).json({ error: "Invoice not found" }); }
    const inv = rows[0];
    if (inv.status === "Cancelled") { await conn.rollback(); inTransaction = false; return res.status(409).json({ error: "A cancelled invoice cannot be adjusted" }); }
    const dueCents = balanceCents(inv.amount, inv.reduced, inv.paid, inv.refunded);
    const chargedCents = toCents(inv.amount) - toCents(inv.reduced);
    const netPaidCents = toCents(inv.paid) - toCents(inv.refunded);
    const creditCents = Math.max(0, netPaidCents - chargedCents);
    if (type !== "Refund" && toCents(amount) > chargedCents) {
      await conn.rollback(); inTransaction = false;
      return res.status(400).json({ error: `A ${type.toLowerCase()} cannot exceed the amount still charged (${(chargedCents / 100).toFixed(2)})` });
    }
    if (type === "Refund" && toCents(amount) > creditCents) {
      await conn.rollback(); inTransaction = false;
      return res.status(400).json({ error: `A refund can only return money paid above the amount charged (credit ${(creditCents / 100).toFixed(2)})` });
    }
    const [result] = await conn.query(
      "INSERT INTO fee_adjustments (fee_id, adjustment_type, amount, reason, adjusted_at, authorized_by) VALUES (?, ?, ?, ?, ?, ?)",
      [feeId, type, Number(amount), reason, localToday(), req.user.id]
    );
    await conn.commit();
    inTransaction = false;
    const newCharged = type === "Refund" ? chargedCents : chargedCents - toCents(amount);
    const newNetPaid = type === "Refund" ? netPaidCents - toCents(amount) : netPaidCents;
    const newDue = Math.max(0, newCharged - newNetPaid);
    const newCredit = Math.max(0, newNetPaid - newCharged);
    writeAuditLog(req, {
      action: "FEE_ADJUSTMENT_RECORDED",
      entityType: "fee_adjustment",
      entityId: result.insertId,
      oldValues: { feeId, invoiceNo: inv.invoice_no, studentId: inv.student_id, dueAmount: dueCents / 100 },
      newValues: { feeId, type, amount: Number(amount), reason, dueAmount: newDue / 100, credit: newCredit / 100 },
    });
    return res.status(201).json({ success: true, id: result.insertId, due: newDue / 100, credit: newCredit / 100 });
  } catch (err) {
    if (inTransaction) await conn.rollback().catch(() => {});
    console.error("Fee adjustment error:", err);
    return res.status(500).json({ error: "Could not record the adjustment" });
  } finally {
    if (conn) conn.release();
  }
}

// ---- semester fees: one invoice for every student with an active enrollment in the semester.
// A student who already has an active invoice of the same title for that semester is skipped,
// so running it again creates nothing twice.
async function createSemesterFees(req, res) {
  const yearId = Number(req.body?.academicYearId);
  const semesterId = Number(req.body?.semesterId);
  const feeTypeId = req.body?.feeTypeId === undefined || req.body?.feeTypeId === null || req.body?.feeTypeId === "" ? null : Number(req.body.feeTypeId);
  const title = String(req.body?.title || "").trim();
  const amount = req.body?.amount;
  const dueDate = String(req.body?.dueDate || "");
  const notes = String(req.body?.notes || "").trim();
  if (!Number.isInteger(yearId) || yearId < 1 || !Number.isInteger(semesterId) || semesterId < 1 ||
      (feeTypeId !== null && (!Number.isInteger(feeTypeId) || feeTypeId < 1)) ||
      !title || title.length > 180 || !validMoney(amount) || !isRealDate(dueDate)) {
    return res.status(400).json({ error: "Provide the academic year, semester, a description, an amount with at most two decimals and a due date" });
  }
  // Decided 2026-12-02 (Block BP, Claude's default): a new invoice cannot be due in the past.
  if (dueDate < localToday()) {
    return res.status(400).json({ error: "The due date cannot be in the past" });
  }
  let conn;
  let inTransaction = false;
  try {
    conn = await db.promise().getConnection();
    const [[check]] = await conn.query(
      `SELECT (SELECT id FROM academic_years WHERE id = ?) AS year_ok,
              (SELECT id FROM semesters WHERE id = ? AND status = 'Active') AS semester_ok,
              (SELECT id FROM fee_types WHERE id = ? AND status = 'Active') AS type_ok`,
      [yearId, semesterId, feeTypeId || 0]
    );
    if (!check.year_ok || !check.semester_ok) return res.status(400).json({ error: "Choose an existing academic year and an active semester" });
    if (feeTypeId !== null && !check.type_ok) return res.status(400).json({ error: "Choose an active fee category" });
    await conn.beginTransaction();
    inTransaction = true;
    const [students] = await conn.query(
      `SELECT DISTINCT se.student_id FROM student_enrollments se
       INNER JOIN students s ON s.student_id = se.student_id AND LOWER(s.status) = 'active'
       WHERE se.academic_year_id = ? AND se.semester_id = ? AND LOWER(se.status) = 'active'
       ORDER BY se.student_id`,
      [yearId, semesterId]
    );
    const [existing] = await conn.query(
      "SELECT student_id FROM fee_invoices WHERE academic_year_id = ? AND semester_id = ? AND title = ? AND status = 'Active' FOR UPDATE",
      [yearId, semesterId, title]
    );
    const already = new Set(existing.map((row) => row.student_id));
    let created = 0;
    for (const row of students) {
      if (already.has(row.student_id)) continue;
      const invoiceNo = `INV-${Date.now()}-${created}-${Math.floor(Math.random() * 900 + 100)}`;
      await conn.query(
        `INSERT INTO fee_invoices (invoice_no, student_id, fee_type_id, academic_year_id, semester_id, title, amount, due_date, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [invoiceNo, row.student_id, feeTypeId, yearId, semesterId, title, Number(amount), dueDate, notes]
      );
      created += 1;
    }
    await conn.commit();
    inTransaction = false;
    writeAuditLog(req, {
      action: "FEE_SEMESTER_INVOICES_CREATED",
      entityType: "fee_invoice",
      entityId: `${yearId}:${semesterId}`,
      newValues: { academicYearId: yearId, semesterId, feeTypeId, title, amount: Number(amount), dueDate, created, skipped: students.length - created },
    });
    return res.status(201).json({ success: true, created, skipped: students.length - created, students: students.length });
  } catch (err) {
    if (inTransaction) await conn.rollback().catch(() => {});
    console.error("Semester fee error:", err);
    return res.status(500).json({ error: "Could not create the semester invoices" });
  } finally {
    if (conn) conn.release();
  }
}

// ---- fee categories (fee_types)
async function listFeeTypes(req, res) {
  try {
    const [rows] = await db.promise().query("SELECT id, fee_code, fee_name, description, status FROM fee_types ORDER BY fee_name");
    return res.json(rows);
  } catch (err) {
    console.error("Fee types error:", err);
    return res.status(500).json({ error: "Could not load fee categories" });
  }
}

function feeTypePayload(body) {
  const code = String(body.fee_code || "").trim().toUpperCase();
  const name = String(body.fee_name || "").trim();
  const description = String(body.description || "").trim();
  const status = body.status === undefined ? "Active" : String(body.status);
  if (!/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(code) || !name || name.length > 120 || description.length > 500 || !["Active", "Inactive"].includes(status)) {
    return { error: "Provide a code (letters, digits, - or _), a name up to 120 characters and a status of Active or Inactive" };
  }
  return { code, name, description: description || null, status };
}

async function createFeeType(req, res) {
  const v = feeTypePayload(req.body || {});
  if (v.error) return res.status(400).json({ error: v.error });
  try {
    const [result] = await db.promise().query(
      "INSERT INTO fee_types (fee_code, fee_name, description, status) VALUES (?, ?, ?, ?)",
      [v.code, v.name, v.description, v.status]
    );
    writeAuditLog(req, { action: "FEE_TYPE_CREATED", entityType: "fee_type", entityId: result.insertId, newValues: v });
    return res.status(201).json({ id: result.insertId, fee_code: v.code, fee_name: v.name, description: v.description, status: v.status });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "A fee category with this code or name already exists" });
    console.error("Fee type create error:", err);
    return res.status(500).json({ error: "Could not save the fee category" });
  }
}

async function updateFeeType(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid fee category" });
  const v = feeTypePayload(req.body || {});
  if (v.error) return res.status(400).json({ error: v.error });
  try {
    const [current] = await db.promise().query("SELECT * FROM fee_types WHERE id = ? LIMIT 1", [id]);
    if (!current.length) return res.status(404).json({ error: "Fee category not found" });
    await db.promise().query(
      "UPDATE fee_types SET fee_code = ?, fee_name = ?, description = ?, status = ? WHERE id = ?",
      [v.code, v.name, v.description, v.status, id]
    );
    writeAuditLog(req, { action: "FEE_TYPE_UPDATED", entityType: "fee_type", entityId: id, oldValues: current[0], newValues: v });
    return res.json({ id, fee_code: v.code, fee_name: v.name, description: v.description, status: v.status });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "A fee category with this code or name already exists" });
    console.error("Fee type update error:", err);
    return res.status(500).json({ error: "Could not save the fee category" });
  }
}

// ---- receipts: built only from a recorded payment
async function loadReceipt(paymentId, studentId = null) {
  const [rows] = await db.promise().query(
    `SELECT p.id, p.fee_id, p.amount, p.payment_method, p.reference_no,
            DATE_FORMAT(p.paid_at, '%Y-%m-%d') AS paid_at, DATE_FORMAT(p.created_at, '%Y-%m-%d %H:%i') AS recorded_at,
            f.invoice_no, f.title, f.amount AS invoice_amount, f.student_id, s.name AS student_name,
            (SELECT COALESCE(SUM(p2.amount), 0) FROM fee_payments p2 WHERE p2.fee_id = p.fee_id AND p2.id <= p.id) AS paid_to_date,
            (SELECT COALESCE(SUM(a.amount), 0) FROM fee_adjustments a WHERE a.fee_id = p.fee_id AND a.adjustment_type IN ('Waiver', 'Discount') AND a.created_at <= p.created_at) AS reduced_before,
            (SELECT COALESCE(SUM(a.amount), 0) FROM fee_adjustments a WHERE a.fee_id = p.fee_id AND a.adjustment_type = 'Refund' AND a.created_at < p.created_at) AS refunded_before
     FROM fee_payments p
     INNER JOIN fee_invoices f ON f.id = p.fee_id
     INNER JOIN students s ON s.student_id = f.student_id
     WHERE p.id = ?${studentId ? " AND f.student_id = ?" : ""}
     LIMIT 1`,
    studentId ? [paymentId, studentId] : [paymentId]
  );
  if (!rows.length) return null;
  const r = rows[0];
  return {
    receiptNo: receiptNo(r.id),
    paymentId: r.id,
    paidAt: r.paid_at,
    recordedAt: r.recorded_at,
    studentId: r.student_id,
    studentName: r.student_name,
    invoiceNo: r.invoice_no,
    title: r.title,
    amount: Number(r.amount),
    paymentMethod: r.payment_method,
    referenceNo: r.reference_no || null,
    invoiceAmount: Number(r.invoice_amount),
    paidToDate: Number(r.paid_to_date),
    balanceAfter: balanceCents(r.invoice_amount, r.reduced_before, r.paid_to_date, r.refunded_before) / 100,
  };
}

async function getPaymentReceipt(req, res) {
  const paymentId = Number(req.params.paymentId);
  if (!Number.isInteger(paymentId) || paymentId < 1) return res.status(400).json({ error: "Invalid payment" });
  try {
    const receipt = await loadReceipt(paymentId);
    if (!receipt) return res.status(404).json({ error: "Payment not found" });
    return res.json(receipt);
  } catch (err) {
    console.error("Receipt error:", err);
    return res.status(500).json({ error: "Could not load the receipt" });
  }
}

async function getMyPaymentReceipt(req, res) {
  const paymentId = Number(req.params.paymentId);
  if (!Number.isInteger(paymentId) || paymentId < 1) return res.status(400).json({ error: "Invalid payment" });
  try {
    const receipt = await loadReceipt(paymentId, req.user.studentId);
    if (!receipt) return res.status(404).json({ error: "Payment not found" });
    return res.json(receipt);
  } catch (err) {
    console.error("Receipt error:", err);
    return res.status(500).json({ error: "Could not load the receipt" });
  }
}

// ---- financial report: collections in the period (by payment date), invoices due in the
// period, and today's outstanding and overdue balances of active invoices, by fee category.
async function getFeeReport(req, res) {
  const from = String(req.query.from || "");
  const to = String(req.query.to || "");
  if (!isRealDate(from) || !isRealDate(to) || from > to) return res.status(400).json({ error: "A valid date range is required" });
  const today = localToday();
  try {
    const [invoices] = await db.promise().query(
      `SELECT f.id, f.amount, DATE_FORMAT(f.due_date, '%Y-%m-%d') AS due_date, COALESCE(ft.fee_name, 'Uncategorised') AS category,
              (SELECT COALESCE(SUM(p.amount), 0) FROM fee_payments p WHERE p.fee_id = f.id) AS paid,
              ${REDUCED_SQL} AS reduced, ${REFUNDED_SQL} AS refunded
       FROM fee_invoices f LEFT JOIN fee_types ft ON ft.id = f.fee_type_id
       WHERE f.status = 'Active'`
    );
    const [payments] = await db.promise().query(
      `SELECT p.amount, COALESCE(ft.fee_name, 'Uncategorised') AS category
       FROM fee_payments p INNER JOIN fee_invoices f ON f.id = p.fee_id LEFT JOIN fee_types ft ON ft.id = f.fee_type_id
       WHERE p.paid_at BETWEEN ? AND ?`,
      [from, to]
    );
    const categories = new Map();
    const bucket = (name) => {
      if (!categories.has(name)) categories.set(name, { category: name, invoiced: 0, collected: 0, outstanding: 0 });
      return categories.get(name);
    };
    let invoiced = 0, outstanding = 0, overdue = 0, invoiceCount = 0, openInvoices = 0, overdueInvoices = 0;
    for (const inv of invoices) {
      const dueCents = balanceCents(inv.amount, inv.reduced, inv.paid, inv.refunded);
      const b = bucket(inv.category);
      if (inv.due_date >= from && inv.due_date <= to) {
        invoiced += toCents(inv.amount);
        b.invoiced += toCents(inv.amount);
        invoiceCount += 1;
      }
      if (dueCents > 0) {
        outstanding += dueCents;
        b.outstanding += dueCents;
        openInvoices += 1;
        if (inv.due_date < today) { overdue += dueCents; overdueInvoices += 1; }
      }
    }
    let collected = 0;
    for (const p of payments) {
      collected += toCents(p.amount);
      bucket(p.category).collected += toCents(p.amount);
    }
    const [adjustments] = await db.promise().query(
      `SELECT a.adjustment_type, a.amount, COALESCE(ft.fee_name, 'Uncategorised') AS category
       FROM fee_adjustments a INNER JOIN fee_invoices f ON f.id = a.fee_id LEFT JOIN fee_types ft ON ft.id = f.fee_type_id
       WHERE a.adjusted_at BETWEEN ? AND ?`,
      [from, to]
    );
    let waived = 0, refunded = 0;
    for (const a of adjustments) {
      if (a.adjustment_type === "Refund") {
        refunded += toCents(a.amount);
        collected -= toCents(a.amount);
        bucket(a.category).collected -= toCents(a.amount);
      } else {
        waived += toCents(a.amount);
      }
    }
    const byCategory = Array.from(categories.values())
      .map((c) => ({ category: c.category, invoiced: c.invoiced / 100, collected: c.collected / 100, outstanding: c.outstanding / 100 }))
      .sort((a, b) => a.category.localeCompare(b.category));
    return res.json({
      from, to, today,
      collected: collected / 100, paymentCount: payments.length,
      waived: waived / 100, refunded: refunded / 100,
      invoiced: invoiced / 100, invoiceCount,
      outstanding: outstanding / 100, openInvoices,
      overdue: overdue / 100, overdueInvoices,
      byCategory,
    });
  } catch (err) {
    console.error("Fee report error:", err);
    return res.status(500).json({ error: "Could not build the financial report" });
  }
}

// Load fee invoices with payment history.
function loadFeeInvoices(whereSql, params, res, errorMessage) {
  const sql = `
    SELECT f.id, f.invoice_no, f.student_id, f.title, f.amount,
           DATE_FORMAT(f.due_date, '%Y-%m-%d') AS due_date,
           f.notes, f.created_at, f.status AS invoice_status,
           f.cancel_reason, s.name AS student_name, f.fee_type_id, ft.fee_name AS fee_type_name,
           f.academic_year_id, f.semester_id, ay.year_name, sem.semester_name,
           ${REDUCED_SQL} AS reduced_amount, ${REFUNDED_SQL} AS refunded_amount,
           COALESCE(SUM(p.amount), 0) AS paid_amount
    FROM fee_invoices f
    JOIN students s ON s.student_id = f.student_id
    LEFT JOIN fee_types ft ON ft.id = f.fee_type_id
    LEFT JOIN academic_years ay ON ay.id = f.academic_year_id
    LEFT JOIN semesters sem ON sem.id = f.semester_id
    LEFT JOIN fee_payments p ON p.fee_id = f.id
    ${whereSql}
    GROUP BY f.id
    ORDER BY f.due_date DESC, f.id DESC
  `;

  db.query(sql, params, (err, invoices) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: errorMessage });
    }

    if (invoices.length === 0) return res.json([]);

    const ids = invoices.map((invoice) => invoice.id);

    db.query(
      `SELECT id, fee_id, amount, payment_method, reference_no,
              DATE_FORMAT(paid_at, '%Y-%m-%d') AS paid_at,
              CONCAT('RCPT-', LPAD(id, 6, '0')) AS receipt_no
       FROM fee_payments
       WHERE fee_id IN (${ids.map(() => "?").join(",")})
       ORDER BY paid_at DESC, id DESC`,
      ids,
      (paymentErr, payments) => {
        if (paymentErr) {
          console.error(paymentErr);
          return res.status(500).json({ error: errorMessage });
        }

        const paymentMap = new Map();

        payments.forEach((payment) => {
          if (!paymentMap.has(payment.fee_id)) {
            paymentMap.set(payment.fee_id, []);
          }

          paymentMap.get(payment.fee_id).push(payment);
        });

        db.query(
          `SELECT id, fee_id, adjustment_type AS type, amount, reason, DATE_FORMAT(adjusted_at, '%Y-%m-%d') AS adjusted_at
           FROM fee_adjustments WHERE fee_id IN (${ids.map(() => "?").join(",")}) ORDER BY id DESC`,
          ids,
          (adjustErr, adjustments) => {
        if (adjustErr) {
          console.error(adjustErr);
          return res.status(500).json({ error: errorMessage });
        }
        const adjustmentMap = new Map();
        adjustments.forEach((item) => {
          if (!adjustmentMap.has(item.fee_id)) adjustmentMap.set(item.fee_id, []);
          adjustmentMap.get(item.fee_id).push({ ...item, amount: Number(item.amount) });
        });

        res.json(
          invoices.map((invoice) => {
            const amount = Number(invoice.amount);
            const paid = Number(invoice.paid_amount);
            const reduced = Number(invoice.reduced_amount);
            const refunded = Number(invoice.refunded_amount);
            const cancelled = invoice.invoice_status === "Cancelled";
            const due = cancelled ? 0 : balanceCents(amount, reduced, paid, refunded) / 100;
            const credit = cancelled ? 0 : Math.max(0, (toCents(paid) - toCents(refunded)) - (toCents(amount) - toCents(reduced))) / 100;

            return {
              id: invoice.id,
              invoiceNo: invoice.invoice_no,
              studentId: invoice.student_id,
              studentName: invoice.student_name,
              title: invoice.title,
              amount,
              paid,
              due,
              credit,
              dueDate: invoice.due_date,
              notes: invoice.notes || "",
              cancelReason: invoice.cancel_reason || "",
              feeTypeId: invoice.fee_type_id || null,
              feeType: invoice.fee_type_name || null,
              reduced,
              refunded,
              netAmount: (toCents(amount) - toCents(reduced)) / 100,
              academicYearId: invoice.academic_year_id || null,
              semesterId: invoice.semester_id || null,
              academicYear: invoice.year_name || null,
              semester: invoice.semester_name || null,
              adjustments: adjustmentMap.get(invoice.id) || [],
              isOverdue: !cancelled && due > 0 && invoice.due_date < localToday(),
              status: cancelled
                ? "Cancelled"
                : due <= 0
                  ? "Paid"
                  : paid - refunded > 0 || reduced > 0
                    ? "Partial"
                    : "Unpaid",
              payments: paymentMap.get(invoice.id) || [],
            };
          })
        );
          }
        );
      }
    );
  });
}

// Staff: view all fee invoices.
function getAllFees(req, res) {
  loadFeeInvoices("", [], res, "Could not load fee invoices");
}

// Staff: create a fee invoice.
function createFee(req, res) {
  const { studentId, title, amount, dueDate, notes } = req.body || {};
  const numericAmount = Number(amount);
  const cleanTitle = String(title || "").trim();
  const feeTypeId = req.body?.feeTypeId === undefined || req.body?.feeTypeId === null || req.body?.feeTypeId === ""
    ? null : Number(req.body.feeTypeId);
  if (feeTypeId !== null && (!Number.isInteger(feeTypeId) || feeTypeId < 1)) {
    return res.status(400).json({ error: "Choose a valid fee category" });
  }
  const pick = (value) => (value === undefined || value === null || value === "" ? null : Number(value));
  const invoiceYearId = pick(req.body?.academicYearId);
  const invoiceSemesterId = pick(req.body?.semesterId);
  if ((invoiceYearId === null) !== (invoiceSemesterId === null) ||
      (invoiceYearId !== null && (!Number.isInteger(invoiceYearId) || invoiceYearId < 1 || !Number.isInteger(invoiceSemesterId) || invoiceSemesterId < 1))) {
    return res.status(400).json({ error: "Give both the academic year and the semester, or neither" });
  }

  if (
    !studentId ||
    !cleanTitle ||
    cleanTitle.length > 180 ||
    !validMoney(amount) ||
    !isRealDate(dueDate)
  ) {
    return res.status(400).json({
      error: "Provide a student, description, valid amount and due date",
    });
  }
  // Decided 2026-12-02 (Block BP, Claude's default): a new invoice cannot be due in the past, and
  // only an active student is invoiced (as the semester fee already does).
  if (dueDate < localToday()) {
    return res.status(400).json({ error: "The due date cannot be in the past" });
  }

  db.query(
    "SELECT student_id, status FROM students WHERE student_id = ?",
    [studentId],
    (studentErr, students) => {
      if (studentErr) {
        console.error(studentErr);
        return res.status(500).json({ error: "Could not verify student" });
      }

      if (!students.length) {
        return res.status(404).json({ error: "Student not found" });
      }
      if (String(students[0].status || "").toLowerCase() !== "active") {
        return res.status(409).json({ error: "Invoices can only be raised for an active student" });
      }

      db.query(
        `SELECT (SELECT id FROM fee_types WHERE id = ? AND status = 'Active') AS type_ok,
                (SELECT id FROM academic_years WHERE id = ?) AS year_ok,
                (SELECT id FROM semesters WHERE id = ? AND status = 'Active') AS semester_ok`,
        [feeTypeId || 0, invoiceYearId || 0, invoiceSemesterId || 0],
        (typeErr, typeRows) => {
      if (typeErr) {
        console.error(typeErr);
        return res.status(500).json({ error: "Could not verify the fee category" });
      }
      if (feeTypeId !== null && !typeRows[0].type_ok) {
        return res.status(400).json({ error: "Choose an active fee category" });
      }
      if (invoiceYearId !== null && (!typeRows[0].year_ok || !typeRows[0].semester_ok)) {
        return res.status(400).json({ error: "Choose an existing academic year and an active semester" });
      }

      const invoiceNo = `INV-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

      db.query(
        `INSERT INTO fee_invoices
          (invoice_no, student_id, fee_type_id, academic_year_id, semester_id, title, amount, due_date, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          invoiceNo,
          studentId,
          feeTypeId,
          invoiceYearId,
          invoiceSemesterId,
          cleanTitle,
          numericAmount,
          dueDate,
          String(notes || "").trim(),
        ],
        (insertErr, result) => {
          if (insertErr) {
            console.error(insertErr);
            return res.status(500).json({
              error: "Could not create fee invoice",
            });
          }

          writeAuditLog(req, {
            action: "FEE_INVOICE_CREATED",
            entityType: "fee_invoice",
            entityId: result.insertId,
            newValues: {
              invoiceNo,
              studentId,
              feeTypeId,
              title: cleanTitle,
              amount: numericAmount,
              dueDate,
              notes: String(notes || "").trim(),
            },
          });

          res.status(201).json({
            success: true,
            id: result.insertId,
            invoiceNo,
            message: "Fee invoice created successfully",
          });
        }
      );
        }
      );
    }
  );
}

// Staff: record a payment against an invoice.
function recordFeePayment(req, res) {
  const feeId = Number(req.params.id);
  const { amount, paymentMethod, referenceNo, paidAt } = req.body || {};
  const numericAmount = Number(amount);
  const method = String(paymentMethod || "Cash").trim();

  if (
    !Number.isInteger(feeId) ||
    feeId <= 0 ||
    !validMoney(amount) ||
    !method ||
    method.length > 40 ||
    !isRealDate(paidAt)
  ) {
    return res.status(400).json({
      error: "Provide valid payment information (amount with at most two decimals, method and date)",
    });
  }

  if (paidAt > localToday()) {
    return res.status(400).json({ error: "A payment cannot be dated in the future" });
  }

  db.getConnection((connectionErr, connection) => {
    if (connectionErr) {
      console.error(connectionErr);
      return res.status(500).json({
        error: "Could not start payment transaction",
      });
    }

    connection.beginTransaction((beginErr) => {
      if (beginErr) {
        connection.release();
        return res.status(500).json({
          error: "Could not start payment transaction",
        });
      }

      connection.query(
        `SELECT f.amount, f.invoice_no, f.student_id, f.status,
                (SELECT COALESCE(SUM(p.amount), 0)
                 FROM fee_payments p WHERE p.fee_id = f.id) AS paid,
                ${REDUCED_SQL} AS reduced, ${REFUNDED_SQL} AS refunded
         FROM fee_invoices f
         WHERE f.id = ?
         FOR UPDATE`,
        [feeId],
        (selectErr, rows) => {
          if (selectErr || !rows.length) {
            return connection.rollback(() => {
              connection.release();

              if (selectErr) console.error(selectErr);

              res.status(selectErr ? 500 : 404).json({
                error: selectErr
                  ? "Could not verify invoice"
                  : "Invoice not found",
              });
            });
          }

          const invoice = rows[0];

          if (invoice.status === "Cancelled") {
            return connection.rollback(() => {
              connection.release();
              res.status(409).json({
                error: "A cancelled invoice cannot receive payments",
              });
            });
          }

          const oldPaidAmount = Number(invoice.paid);
          const due = balanceCents(invoice.amount, invoice.reduced, oldPaidAmount, invoice.refunded) / 100;

          if (toCents(numericAmount) > toCents(due)) {
            return connection.rollback(() => {
              connection.release();
              res.status(400).json({
                error: "Payment cannot exceed the outstanding balance",
              });
            });
          }

          connection.query(
            `INSERT INTO fee_payments
              (fee_id, amount, payment_method, reference_no, paid_at)
             VALUES (?, ?, ?, ?, ?)`,
            [
              feeId,
              numericAmount,
              method,
              String(referenceNo || "").trim() || null,
              paidAt,
            ],
            (insertErr, paymentResult) => {
              if (insertErr) {
                return connection.rollback(() => {
                  connection.release();
                  console.error(insertErr);
                  res.status(500).json({
                    error: "Could not record payment",
                  });
                });
              }

              connection.commit((commitErr) => {
                if (commitErr) {
                  return connection.rollback(() => {
                    connection.release();
                    res.status(500).json({
                      error: "Could not save payment",
                    });
                  });
                }

                connection.release();

                writeAuditLog(req, {
                  action: "FEE_PAYMENT_RECORDED",
                  entityType: "fee_payment",
                  entityId: paymentResult.insertId,
                  oldValues: {
                    feeId,
                    invoiceNo: invoice.invoice_no,
                    studentId: invoice.student_id,
                    paidAmount: oldPaidAmount,
                    dueAmount: due,
                  },
                  newValues: {
                    feeId,
                    invoiceNo: invoice.invoice_no,
                    studentId: invoice.student_id,
                    paymentAmount: numericAmount,
                    paymentMethod: method,
                    referenceNo: String(referenceNo || "").trim() || null,
                    paidAt,
                    paidAmount: oldPaidAmount + numericAmount,
                    dueAmount: Math.max(0, toCents(due) - toCents(numericAmount)) / 100,
                  },
                });

                res.status(201).json({
                  success: true,
                  paymentId: paymentResult.insertId,
                  receiptNo: receiptNo(paymentResult.insertId),
                  message: "Payment recorded successfully",
                });
              });
            }
          );
        }
      );
    });
  });
}

// Staff: cancel an invoice. Invoices are never deleted, and an invoice that
// already has payments cannot be cancelled, so payment history stays auditable.
function deleteFee(req, res) {
  const feeId = Number(req.params.id);

  if (!Number.isInteger(feeId) || feeId <= 0) {
    return res.status(400).json({ error: "Invalid invoice ID" });
  }

  const reason = String((req.body && req.body.reason) || "").trim().slice(0, 255) || null;

  db.query(
    `SELECT f.id, f.invoice_no, f.student_id, f.title, f.amount, f.due_date,
            f.notes, f.status,
            (SELECT COUNT(*) FROM fee_payments p WHERE p.fee_id = f.id) AS payment_count
     FROM fee_invoices f
     WHERE f.id = ?`,
    [feeId],
    (selectErr, rows) => {
      if (selectErr) {
        console.error(selectErr);
        return res.status(500).json({
          error: "Could not load fee invoice",
        });
      }

      if (!rows.length) {
        return res.status(404).json({ error: "Invoice not found" });
      }

      const oldInvoice = rows[0];

      if (oldInvoice.status === "Cancelled") {
        return res.status(409).json({ error: "Invoice is already cancelled" });
      }

      if (Number(oldInvoice.payment_count) > 0) {
        return res.status(409).json({
          error: "An invoice with recorded payments cannot be cancelled",
        });
      }

      db.query(
        `UPDATE fee_invoices
         SET status = 'Cancelled', cancelled_at = NOW(), cancel_reason = ?
         WHERE id = ? AND status = 'Active'
           AND NOT EXISTS (SELECT 1 FROM fee_payments p WHERE p.fee_id = fee_invoices.id)`,
        [reason, feeId],
        (err, result) => {
          if (err) {
            console.error(err);
            return res.status(500).json({
              error: "Could not cancel fee invoice",
            });
          }

          if (!result.affectedRows) {
            // Cancelled or paid by someone else after the check above.
            return res.status(409).json({ error: "The invoice was cancelled or received a payment meanwhile; reload and check it" });
          }

          writeAuditLog(req, {
            action: "FEE_INVOICE_CANCELLED",
            entityType: "fee_invoice",
            entityId: feeId,
            oldValues: {
              invoiceNo: oldInvoice.invoice_no,
              studentId: oldInvoice.student_id,
              title: oldInvoice.title,
              amount: oldInvoice.amount,
              dueDate: oldInvoice.due_date,
              notes: oldInvoice.notes,
              status: "Active",
            },
            newValues: { status: "Cancelled", reason },
          });

          res.json({
            success: true,
            message: "Invoice cancelled successfully",
          });
        }
      );
    }
  );
}
// Student: view only invoices belonging to the authenticated student.
function getMyFees(req, res) {
  loadFeeInvoices(
    "WHERE f.student_id = ?",
    [req.user.studentId],
    res,
    "Could not load your fee invoices"
  );
}

module.exports = {
  toCents,
  balanceCents,
  localToday,
  REDUCED_SQL,
  REFUNDED_SQL,
  createAdjustment,
  createSemesterFees,
  listFeeTypes,
  createFeeType,
  updateFeeType,
  getPaymentReceipt,
  getMyPaymentReceipt,
  getFeeReport,
  getAllFees,
  createFee,
  recordFeePayment,
  deleteFee,
  getMyFees,
};
