const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createLimiter } = require("../src/middleware/perIdRateLimit");

// Decision 2026-12-01: the public registration limits count per registration ID (5 per 15 minutes),
// with a wider cap per address (100), so a campus network does not block its own students.
function call(limiter, ip, id) {
  let passed = false;
  const res = { statusCode: 200, headers: {}, set(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  limiter({ ip, body: { type: "student", id } }, res, () => { passed = true; });
  return passed ? 200 : res.statusCode;
}

test("many students on one network each get their own five attempts", () => {
  const limiter = createLimiter({ maxPerId: 5, maxPerAddress: 100, message: "x" });
  for (let n = 1; n <= 40; n += 1) assert.equal(call(limiter, "10.0.0.1", `GC-2026-${n}`), 200, `student ${n}`);
});

test("one registration ID is limited to five attempts, from any address", () => {
  const limiter = createLimiter({ maxPerId: 5, maxPerAddress: 100, message: "x" });
  for (let n = 0; n < 5; n += 1) assert.equal(call(limiter, `10.0.0.${n}`, "GC-2026-AAAA"), 200);
  assert.equal(call(limiter, "10.0.0.99", "gc-2026-aaaa"), 429, "IDs are compared without case");
});

test("one address cannot try codes for more than 100 attempts", () => {
  const limiter = createLimiter({ maxPerId: 5, maxPerAddress: 100, message: "x" });
  for (let n = 0; n < 100; n += 1) assert.equal(call(limiter, "10.9.9.9", `GC-${n}`), 200);
  assert.equal(call(limiter, "10.9.9.9", "GC-NEW"), 429);
});
