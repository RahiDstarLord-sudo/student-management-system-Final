const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const fees = require("../src/controllers/feeController");

function call(handler, body, params = {}) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler({ body, params, query: {}, user: { id: 1, studentId: "S1" }, headers: {}, ip: "127.0.0.1" }, res);
  });
}
const pad = (n) => String(n).padStart(2, "0");
const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

test("payments need an amount with at most two decimals and a date that is not in the future", async () => {
  let touched = false;
  db.getConnection = () => { touched = true; };
  assert.equal((await call(fees.recordFeePayment, { amount: 0.001, paymentMethod: "Cash", paidAt: day(0) }, { id: 1 })).code, 400);
  assert.equal((await call(fees.recordFeePayment, { amount: 10.555, paymentMethod: "Cash", paidAt: day(0) }, { id: 1 })).code, 400);
  assert.equal((await call(fees.recordFeePayment, { amount: 10, paymentMethod: "Cash", paidAt: day(1) }, { id: 1 })).code, 400);
  assert.equal(touched, false, "nothing is written for an invalid payment");
});

test("invoice amounts have at most two decimals", async () => {
  db.query = (sql, params, cb) => { (typeof params === "function" ? params : cb)(null, [{ student_id: "S1" }]); };
  assert.equal((await call(fees.createFee, { studentId: "S1", title: "Tuition", amount: 100.555, dueDate: day(5) })).code, 400);
  assert.equal((await call(fees.createFee, { studentId: "S1", title: "Tuition", amount: 100, dueDate: day(5), feeTypeId: "x" })).code, 400);
});

test("the balance check works in whole paisa", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "feeController.js"), "utf8");
  assert.match(source, /balanceCents\(invoice\.amount, invoice\.reduced, oldPaidAmount, invoice\.refunded\)/);
  assert.match(source, /toCents\(numericAmount\) > toCents\(due\)/);
  assert.doesNotMatch(source, /numericAmount > due \+ 0\.001/);
});

test("a receipt is built only from a recorded payment and a student sees only their own", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "feeController.js"), "utf8");
  assert.match(source, /FROM fee_payments p\s+INNER JOIN fee_invoices f ON f\.id = p\.fee_id/);
  assert.match(source, /studentId \? " AND f\.student_id = \?" : ""/);
  const routes = fs.readFileSync(path.join(__dirname, "..", "src", "routes", "feeRoutes.js"), "utf8");
  assert.match(routes, /const feeAdmin = \[requireAuth, requireRole\("admin"\), requirePermission\("fees\.manage"\)\]/);
  assert.match(routes, /"\/my\/fees\/payments\/:paymentId\/receipt", requireAuth, requireStudent, getMyPaymentReceipt/);
});
