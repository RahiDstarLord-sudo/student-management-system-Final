// In-process limits for the public registration routes (decision 2026-12-01).
// Each registration ID gets MAX_PER_ID attempts per 15 minutes, so students registering together
// from one campus network no longer block each other. One address also has a wider cap
// (MAX_PER_ADDRESS) so a single machine cannot try codes for many IDs.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRACKED_KEYS = 20000;

function createLimiter({ maxPerId, maxPerAddress, message }) {
  const attempts = new Map();

  function hit(key, max, now) {
    let record = attempts.get(key);
    if (!record || now - record.startedAt >= WINDOW_MS) {
      record = { startedAt: now, count: 0 };
      attempts.set(key, record);
    }
    if (record.count >= max) return Math.max(1, Math.ceil((WINDOW_MS - (now - record.startedAt)) / 1000));
    return 0;
  }

  return function perIdRateLimit(req, res, next) {
    const now = Date.now();
    for (const [key, record] of attempts) if (now - record.startedAt >= WINDOW_MS) attempts.delete(key);

    const address = `ip:${String(req.ip || req.socket?.remoteAddress || "unknown")}`;
    const body = req.body || {};
    const rawId = String(body.id || body.studentId || body.teacherId || "").trim().toUpperCase().slice(0, 64);
    const idKey = rawId ? `id:${rawId}` : `${address}:no-id`;

    const wait = hit(address, maxPerAddress, now) || hit(idKey, maxPerId, now);
    if (wait) {
      res.set("Retry-After", String(wait));
      return res.status(429).json({ error: message, retryAfterSeconds: wait });
    }
    attempts.get(address).count += 1;
    attempts.get(idKey).count += 1;

    while (attempts.size > MAX_TRACKED_KEYS) attempts.delete(attempts.keys().next().value);
    return next();
  };
}

module.exports = { createLimiter, WINDOW_MS };
