const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const bcrypt = require("bcryptjs");
const db = require("../src/config/db");
const app = require("../app");
const { login } = require("../src/controllers/authController");

// Phase 14 (Block BE).

let server;
let port;
before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  port = server.address().port;
});
after(() => new Promise((resolve) => server.close(resolve)));

const get = (path) => new Promise((resolve, reject) => {
  http.get({ hostname: "127.0.0.1", port, path }, (res) => {
    let text = "";
    res.on("data", (c) => { text += c; });
    res.on("end", () => resolve({ status: res.statusCode, type: res.headers["content-type"] || "", text }));
  }).on("error", reject);
});

test("an unknown API address answers JSON 404, not an HTML page", async () => {
  const res = await get("/api/no-such-route");
  assert.equal(res.status, 404);
  assert.match(res.type, /application\/json/);
  assert.deepEqual(JSON.parse(res.text), { error: "Not found" });
});

// An unknown account used to answer in about 3 ms and a known one in about 360 ms (one bcrypt
// comparison), which told an attacker which emails and IDs exist. Both now run one comparison.
test("login runs a password comparison even when the account does not exist", async () => {
  const originalQuery = db.query;
  const originalCompare = bcrypt.compare;
  let compared = 0;
  db.query = (sql, params, cb) => {
    const callback = typeof params === "function" ? params : cb;
    if (/login_logs|failure_count/i.test(sql)) return callback(null, /failure_count/i.test(sql) ? [{ failure_count: 0 }] : { insertId: 1 });
    return callback(null, []); // no such user
  };
  bcrypt.compare = async (plain, hash) => { compared += 1; assert.match(String(hash), /^\$2[aby]\$12\$/); return true; };
  try {
    const res = await new Promise((resolve) => {
      const r = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; resolve(this); return this; } };
      login({ body: { email: "nobody@example.test", password: "Whatever#2026" }, ip: "127.0.0.1", headers: {}, socket: {}, get: () => "" }, r);
    });
    assert.equal(res.statusCode, 401, "a matching dummy hash must never let anyone in");
    assert.equal(compared, 1);
  } finally {
    db.query = originalQuery;
    bcrypt.compare = originalCompare;
  }
});
