const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const { requestContext, wrapPool, describe } = require("../src/middleware/dbInputErrors");

const TOO_LONG = { code: "ER_DATA_TOO_LONG", sqlMessage: "Data too long for column 'reason' at row 1" };
const OUT_OF_RANGE = { code: "ER_WARN_DATA_OUT_OF_RANGE", sqlMessage: "Out of range value for column 'capacity' at row 1" };
const SYNTAX = { code: "ER_PARSE_ERROR", sqlMessage: "You have an error in your SQL syntax" };

function fakePool() {
  const errorFor = (sql) => ({ long: TOO_LONG, range: OUT_OF_RANGE, syntax: SYNTAX })[sql] || null;
  const pool = {
    query(sql, params, cb) { setImmediate(() => cb(errorFor(sql), [])); },
    promise() {
      return {
        query: (sql) => (errorFor(sql) ? Promise.reject(errorFor(sql)) : Promise.resolve([[]])),
        getConnection: () => Promise.resolve({ query: (sql) => (errorFor(sql) ? Promise.reject(errorFor(sql)) : Promise.resolve([[]])) }),
      };
    },
  };
  return wrapPool(pool);
}

function run(handler) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; },
    };
    requestContext({}, res, () => handler(res));
  });
}

const fail500 = (res) => res.status(500).json({ error: "Database error" });

test("a value too long for its column answers 400, also from a nested callback query", async () => {
  const db = fakePool();
  const r = await run((res) => db.query("ok", [], () => db.query("long", [], (e) => (e ? fail500(res) : res.json({ ok: true })))));
  assert.deepEqual(r, { status: 400, body: { error: "The value for reason is too long." } });
});

test("promise queries and transaction connections are covered", async () => {
  const db = fakePool();
  const r1 = await run(async (res) => { try { await db.promise().query("range"); res.json({}); } catch (_) { fail500(res); } });
  assert.deepEqual(r1, { status: 400, body: { error: "The value for capacity is out of range." } });
  const r2 = await run(async (res) => { const c = await db.promise().getConnection(); try { await c.query("long"); res.json({}); } catch (_) { fail500(res); } });
  assert.equal(r2.status, 400);
});

test("other database errors still answer 500, and requests do not affect each other", async () => {
  const db = fakePool();
  assert.deepEqual(await run((res) => db.query("syntax", [], (e) => (e ? fail500(res) : res.json({})))), { status: 500, body: { error: "Database error" } });
  const [bad, good] = await Promise.all([
    run((res) => db.query("long", [], (e) => (e ? fail500(res) : res.json({ ok: true })))),
    run((res) => db.query("ok", [], (e) => (e ? fail500(res) : res.json({ ok: true })))),
  ]);
  assert.equal(bad.status, 400);
  assert.deepEqual(good, { status: 200, body: { ok: true } });
  assert.equal(describe(SYNTAX), null);
});

test("the server installs the input-error handling", () => {
  const backend = path.join(__dirname, "..");
  const files = ["server.js", "app.js", "src/app.js", "src/server.js", "src/index.js"].map((f) => path.join(backend, f)).filter((f) => fs.existsSync(f));
  const installed = files.filter((f) => /dbInputErrors"\)\.wrapPool\(/.test(fs.readFileSync(f, "utf8")) && /dbInputErrors"\)\.requestContext/.test(fs.readFileSync(f, "utf8")));
  assert.equal(installed.length, 1);
});