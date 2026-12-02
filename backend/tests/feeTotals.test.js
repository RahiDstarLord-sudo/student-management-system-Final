const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const db = require("../src/config/db");
const { deleteFee } = require("../src/controllers/feeController");
const data = import("../../frontend/src/studentDashboardData.mjs");

const createRes = () => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });

test("fee totals leave out cancelled invoices, waivers and refunds", async () => {
  const { getFeeSummary } = await data;
  // figures as the API returns them; the summary only adds them up
  assert.deepEqual(getFeeSummary([
    { amount: 800, netAmount: 600, paid: 600, refunded: 100, due: 100, status: "Partial" },
    { amount: 1000, netAmount: 1000, paid: 400.5, refunded: 0, due: 599.5, status: "Partial" },
    { amount: 500, netAmount: 500, paid: 0, refunded: 0, due: 0, status: "Cancelled" },
  ]), { amount: 1600, paid: 900.5, due: 699.5 });
});

test("fee totals add paisa without floating point drift", async () => {
  const { getFeeSummary } = await data;
  const rows = Array.from({ length: 10 }, () => ({ amount: 0.1, netAmount: 0.1, paid: 0.1, due: 0 }));
  assert.deepEqual(getFeeSummary(rows), { amount: 1, paid: 1, due: 0 });
});

test("cancelling only succeeds while the invoice has no payment, checked in the same UPDATE", () => {
  const original = db.query;
  const calls = [];
  db.query = (sql, params, cb) => {
    calls.push(sql);
    if (/^\s*SELECT/i.test(sql)) return cb(null, [{ id: 5, invoice_no: "INV-5", student_id: "GC-1", title: "T", amount: 100, status: "Active", payment_count: 0 }]);
    cb(null, { affectedRows: 0 }); // a payment arrived between the check and the update
  };
  try {
    const res = createRes();
    deleteFee({ params: { id: "5" }, body: {}, user: { id: 1 } }, res);
    assert.equal(res.statusCode, 409);
    const update = calls.find((s) => /UPDATE fee_invoices/i.test(s));
    assert.match(update, /NOT EXISTS \(SELECT 1 FROM fee_payments p WHERE p\.fee_id = fee_invoices\.id\)/);
  } finally {
    db.query = original;
  }
});

test("fee pages show taka with two decimals when there are paisa and use the shared totals", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../frontend/src/App.jsx"), "utf8");
  const portal = fs.readFileSync(path.join(__dirname, "../../frontend/src/StudentPortal.jsx"), "utf8");
  assert.match(app, /function bdt\(n\)[\s\S]{0,200}minimumFractionDigits: Number\.isInteger\(v\) \? 0 : 2/);
  assert.ok(!/toLocaleString\("en-BD"\)/.test(app), "every fee amount goes through bdt()");
  assert.match(app, /invoice\.status !== "Cancelled"/);
  assert.match(portal, /getFeeSummary\(invoices\)/);
  assert.match(portal, /function taka\(n\)[\s\S]{0,200}minimumFractionDigits: Number\.isInteger\(v\) \? 0 : 2/);
});
