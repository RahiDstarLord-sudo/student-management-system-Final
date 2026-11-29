const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const { deleteFee } = require("../src/controllers/feeController");

function createRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

function withDb(handler, fn) {
  const original = db.query;
  const calls = [];
  db.query = (sql, params, cb) => { calls.push({ sql, params }); handler(sql, params, cb); };
  try { fn(calls); } finally { db.query = original; }
}

const invoice = { id: 5, invoice_no: "INV-5", student_id: "GC-1", title: "T", amount: 100, due_date: "2026-12-01", notes: null };

test("cancelling an invoice with payments is refused and nothing is written", () => {
  withDb((sql, p, cb) => cb(null, [{ ...invoice, status: "Active", payment_count: 1 }]), (calls) => {
    const res = createRes();
    deleteFee({ params: { id: "5" }, body: {}, user: {} }, res);
    assert.equal(res.statusCode, 409);
    assert.equal(calls.length, 1);
    assert.ok(!/UPDATE|DELETE/i.test(calls[0].sql.split("\n")[0]));
  });
});

test("an already cancelled invoice returns 409", () => {
  withDb((sql, p, cb) => cb(null, [{ ...invoice, status: "Cancelled", payment_count: 0 }]), () => {
    const res = createRes();
    deleteFee({ params: { id: "5" }, body: {}, user: {} }, res);
    assert.equal(res.statusCode, 409);
  });
});

test("an unpaid active invoice is soft-cancelled, never deleted", () => {
  withDb((sql, p, cb) => {
    if (/^\s*SELECT/i.test(sql)) return cb(null, [{ ...invoice, status: "Active", payment_count: 0 }]);
    cb(null, { affectedRows: 1 });
  }, (calls) => {
    const res = createRes();
    deleteFee({ params: { id: "5" }, body: { reason: "Issued by mistake" }, user: { id: 1 } }, res);
    assert.equal(res.statusCode, 200);
    const write = calls.find((c) => /UPDATE fee_invoices/i.test(c.sql));
    assert.ok(write, "expected an UPDATE");
    assert.deepEqual(write.params, ["Issued by mistake", 5]);
    assert.ok(!calls.some((c) => /DELETE\s+FROM/i.test(c.sql)));
  });
});