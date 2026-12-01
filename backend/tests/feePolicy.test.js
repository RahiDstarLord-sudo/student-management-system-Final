const { test } = require("node:test");
const assert = require("node:assert/strict");
const db = require("../src/config/db");
const { createAdjustment } = require("../src/controllers/feeController");

// The audit entry is written through db.query after the response. Without this stub a reachable
// database (a developer's backend/.env) received a test audit row and its open pool kept the test
// process from exiting.
db.query = (sql, params, callback) => {
  const cb = typeof params === "function" ? params : callback;
  if (cb) cb(null, { insertId: 1, affectedRows: 1 });
};

// Fee policy (decided 2026-12-01): a waiver or discount may lower the charge to zero, also after the
// invoice is paid; money paid above the charge is a credit; a refund returns at most that credit.
function run(invoice, body) {
  const original = db.promise;
  const writes = [];
  db.promise = () => ({
    getConnection: async () => ({
      beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
      query: async (sql, params) => {
        if (/FROM fee_invoices f WHERE f\.id = \? FOR UPDATE/.test(sql)) return [[{ id: 5, invoice_no: "INV-5", student_id: "GC-1", status: "Active", ...invoice }]];
        if (/INSERT INTO fee_adjustments/.test(sql)) { writes.push(params); return [{ insertId: 9 }]; }
        return [[]];
      },
    }),
    query: async () => [[]],
  });
  return new Promise((resolve) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; resolve({ res: this, writes }); return this; } };
    createAdjustment({ params: { id: "5" }, body: { reason: "Policy test", ...body }, user: { id: 1 } }, res);
  }).finally(() => { db.promise = original; });
}

const paidInFull = { amount: 1000, paid: 1000, reduced: 0, refunded: 0 };

test("a scholarship waiver after full payment is allowed and creates a credit", async () => {
  const { res, writes } = await run(paidInFull, { type: "Waiver", amount: 300 });
  assert.equal(res.statusCode, 201);
  assert.deepEqual([res.body.due, res.body.credit], [0, 300]);
  assert.equal(writes.length, 1);
});

test("a waiver cannot lower the charge below zero", async () => {
  const { res, writes } = await run({ ...paidInFull, reduced: 300 }, { type: "Discount", amount: 700.01 });
  assert.equal(res.statusCode, 400);
  assert.equal(writes.length, 0);
});

test("a refund returns only the credit and never reopens a balance", async () => {
  const ok = await run({ ...paidInFull, reduced: 300 }, { type: "Refund", amount: 300 });
  assert.equal(ok.res.statusCode, 201);
  assert.deepEqual([ok.res.body.due, ok.res.body.credit], [0, 0]);
  const tooMuch = await run({ ...paidInFull, reduced: 300 }, { type: "Refund", amount: 300.01 });
  assert.equal(tooMuch.res.statusCode, 400);
  const noCredit = await run(paidInFull, { type: "Refund", amount: 1 });
  assert.equal(noCredit.res.statusCode, 400);
  assert.equal(noCredit.writes.length, 0);
});
