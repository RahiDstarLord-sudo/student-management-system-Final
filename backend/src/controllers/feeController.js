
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
            (SELECT COALESCE(SUM(p2.amount), 0) FROM fee_payments p2 WHERE p2.fee_id = p.fee_id AND p2.id <= p.id) AS paid_to_date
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
    balanceAfter: Math.max(0, toCents(r.invoice_amount) - toCents(r.paid_to_date)) / 100,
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
              (SELECT COALESCE(SUM(p.amount), 0) FROM fee_payments p WHERE p.fee_id = f.id) AS paid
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
      const dueCents = Math.max(0, toCents(inv.amount) - toCents(inv.paid));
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
    const byCategory = Array.from(categories.values())
      .map((c) => ({ category: c.category, invoiced: c.invoiced / 100, collected: c.collected / 100, outstanding: c.outstanding / 100 }))
      .sort((a, b) => a.category.localeCompare(b.category));
    return res.json({
      from, to, today,
      collected: collected / 100, paymentCount: payments.length,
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
           COALESCE(SUM(p.amount), 0) AS paid_amount
    FROM fee_invoices f
    JOIN students s ON s.student_id = f.student_id
    LEFT JOIN fee_types ft ON ft.id = f.fee_type_id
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

        res.json(
          invoices.map((invoice) => {
            const amount = Number(invoice.amount);
            const paid = Number(invoice.paid_amount);
            const cancelled = invoice.invoice_status === "Cancelled";
            const due = cancelled ? 0 : Math.max(0, toCents(amount) - toCents(paid)) / 100;

            return {
              id: invoice.id,
              invoiceNo: invoice.invoice_no,
              studentId: invoice.student_id,
              studentName: invoice.student_name,
              title: invoice.title,
              amount,
              paid,
              due,
              dueDate: invoice.due_date,
              notes: invoice.notes || "",
              cancelReason: invoice.cancel_reason || "",
              feeTypeId: invoice.fee_type_id || null,
              feeType: invoice.fee_type_name || null,
              isOverdue: !cancelled && due > 0 && invoice.due_date < localToday(),
              status: cancelled
                ? "Cancelled"
                : due <= 0
                  ? "Paid"
                  : paid > 0
                    ? "Partial"
                    : "Unpaid",
              payments: paymentMap.get(invoice.id) || [],
            };
          })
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

  db.query(
    "SELECT student_id FROM students WHERE student_id = ?",
    [studentId],
    (studentErr, students) => {
      if (studentErr) {
        console.error(studentErr);
        return res.status(500).json({ error: "Could not verify student" });
      }

      if (!students.length) {
        return res.status(404).json({ error: "Student not found" });
      }

      db.query(
        "SELECT id FROM fee_types WHERE id = ? AND status = 'Active' LIMIT 1",
        [feeTypeId || 0],
        (typeErr, typeRows) => {
      if (typeErr) {
        console.error(typeErr);
        return res.status(500).json({ error: "Could not verify the fee category" });
      }
      if (feeTypeId !== null && !typeRows.length) {
        return res.status(400).json({ error: "Choose an active fee category" });
      }

      const invoiceNo = `INV-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

      db.query(
        `INSERT INTO fee_invoices
          (invoice_no, student_id, fee_type_id, title, amount, due_date, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          invoiceNo,
          studentId,
          feeTypeId,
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
                 FROM fee_payments p WHERE p.fee_id = f.id) AS paid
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
          const due = Number(invoice.amount) - oldPaidAmount;

          if (toCents(numericAmount) > toCents(invoice.amount) - toCents(oldPaidAmount)) {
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
                    dueAmount: Math.max(0, due - numericAmount),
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
         WHERE id = ? AND status = 'Active'`,
        [reason, feeId],
        (err, result) => {
          if (err) {
            console.error(err);
            return res.status(500).json({
              error: "Could not cancel fee invoice",
            });
          }

          if (!result.affectedRows) {
            return res.status(409).json({ error: "Invoice is already cancelled" });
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
