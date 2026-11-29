const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");
const notices = require("../src/controllers/noticeController");
const notifications = require("../src/controllers/notificationController");

function createRes() {
  return {
    statusCode: 200, body: null,
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}

function withDb(handler, fn) {
  const original = db.query;
  const calls = [];
  db.query = (sql, a, b) => {
    const params = typeof a === "function" ? undefined : a;
    const cb = typeof a === "function" ? a : b;
    calls.push({ sql, params });
    handler(sql, params, cb);
  };
  try { fn(calls); } finally { db.query = original; }
}

async function withConnection(handler, fn) {
  const original = db.promise;
  const calls = [];
  const state = { committed: false, rolledBack: false, released: false };
  const connection = {
    beginTransaction: async () => {},
    commit: async () => { state.committed = true; },
    rollback: async () => { state.rolledBack = true; },
    release: () => { state.released = true; },
    query: async (sql, params) => { calls.push({ sql, params }); return [handler(sql, params)]; },
  };
  const originalQuery = db.query;
  db.promise = () => ({ getConnection: async () => connection, query: connection.query });
  // the audit log entry is written through db.query; it must not reach a real database
  db.query = (sql, a, b) => { const cb = typeof a === "function" ? a : b; if (cb) cb(null, { insertId: 1 }); };
  try { await fn(calls, state); } finally { db.promise = original; db.query = originalQuery; }
}

const admin = (body, id = "5") => ({ user: { id: 1, role: "admin" }, params: { id }, body });
const future = (() => { const d = new Date(); d.setDate(d.getDate() + 10); return d.toISOString().slice(0, 10); })();

test("an announcement needs a title, text, a known audience and an expiry that is not past", () => {
  const ok = { title: "Library hours", content: "Open until 8 pm.", audience: "Students" };
  assert.ok(notices.readNotice(ok).value);
  assert.equal(notices.readNotice({ ...ok, expiresOn: future }).value.expiresAt, `${future} 23:59:59`);
  for (const bad of [{ ...ok, title: " " }, { ...ok, title: "x".repeat(181) }, { ...ok, content: "" }, { ...ok, audience: "Staff" },
    { ...ok, audience: "Parents" }, { ...ok, expiresOn: "2026-02-30" }, { ...ok, expiresOn: "2000-01-01" }]) {
    assert.ok(notices.readNotice(bad).error, JSON.stringify(bad));
  }
});

test("a new announcement is saved as a draft by the signed-in administrator", () => {
  withDb((s, p, cb) => cb(null, { insertId: 12 }), (calls) => {
    const res = createRes();
    notices.createNotice(admin({ title: "Exam week", content: "Exams start Monday.", audience: "All" }), res);
    assert.equal(res.statusCode, 201);
    assert.match(calls[0].sql, /VALUES \(\?, \?, \?, 'Draft', \?, \?\)/);
    assert.deepEqual(calls[0].params, ["Exam week", "Exams start Monday.", "All", null, 1]);
  });
});

test("an archived announcement is not edited and a published audience does not change", () => {
  for (const [status, audience] of [["Archived", "All"], ["Published", "Teachers"]]) {
    withDb((s, p, cb) => cb(null, /^SELECT/.test(s) ? [{ id: 5, status, audience: "All" }] : { affectedRows: 1 }), (calls) => {
      const res = createRes();
      notices.updateNotice(admin({ title: "T", content: "C", audience }), res);
      assert.equal(res.statusCode, 409);
      assert.equal(calls.length, 1);
    });
  }
});

test("publishing a draft notifies exactly its audience, inside one transaction", async () => {
  await withConnection((sql) => {
    if (/FROM notices WHERE id = \? FOR UPDATE/.test(sql)) return [{ id: 5, title: "Holiday", content: "Closed on Friday.", audience: "Students", status: "Draft", expired: 0 }];
    if (/INSERT INTO notifications/.test(sql)) return { affectedRows: 3 };
    return { affectedRows: 1 };
  }, async (calls, state) => {
    const res = createRes();
    await notices.publishNotice(admin({}), res);
    assert.equal(res.body.recipients, 3);
    assert.ok(state.committed && state.released);
    assert.match(calls[1].sql, /SET status = 'Published', published_at = NOW\(\)/);
    const insert = calls.find((c) => /INSERT INTO notifications/.test(c.sql));
    assert.match(insert.sql, /status = 'active' AND role IN \(\?\)/);
    assert.deepEqual(insert.params, [5, "Holiday", "Closed on Friday.", "Notice", "student"]);
  });

  for (const row of [{ status: "Published", expired: 0 }, { status: "Draft", expired: 1 }]) {
    await withConnection((sql) => (/FOR UPDATE/.test(sql) ? [{ id: 5, title: "T", content: "C", audience: "All", ...row }] : { affectedRows: 1 }), async (calls, state) => {
      const res = createRes();
      await notices.publishNotice(admin({}), res);
      assert.ok([400, 409].includes(res.statusCode));
      assert.ok(state.rolledBack);
      assert.equal(calls.some((c) => /INSERT INTO notifications/.test(c.sql)), false);
    });
  }
});

test("readers see only published, unexpired announcements for their own role", () => {
  for (const [role, expected] of [["student", ["All", "Students"]], ["teacher", ["All", "Teachers"]]]) {
    withDb((s, p, cb) => cb(null, []), (calls) => {
      const res = createRes();
      notices.listMyNotices({ user: { id: 9, role } }, res);
      assert.deepEqual(calls[0].params, expected);
      assert.match(calls[0].sql, /n\.status = 'Published' AND \(n\.expires_at IS NULL OR n\.expires_at > NOW\(\)\)/);
    });
  }
});

test("notifications are read and marked only for the signed-in user", () => {
  withDb((s, p, cb) => cb(null, /COUNT/.test(s) ? [{ unread: 2 }] : [{ id: 3, title: "T", message: "M", notification_type: "Leave", is_read: 0, created_at: "2026-11-29 10:00" }]), (calls) => {
    const res = createRes();
    notifications.listMyNotifications({ user: { id: 9 } }, res);
    assert.equal(res.body.unread, 2);
    assert.equal(res.body.items[0].isRead, false);
    assert.deepEqual(calls[0].params, [9]);
  });
  withDb((s, p, cb) => cb(null, /^UPDATE/.test(s) ? { affectedRows: 0 } : []), (calls) => {
    const res = createRes();
    notifications.markNotificationRead({ user: { id: 9 }, params: { id: "3" } }, res);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(calls[0].params, [3, 9]);
  });
  withDb((s, p, cb) => cb(null, { affectedRows: 4 }), (calls) => {
    const res = createRes();
    notifications.markAllNotificationsRead({ user: { id: 9 } }, res);
    assert.equal(res.body.updated, 4);
    assert.match(calls[0].sql, /WHERE user_id = \? AND is_read = 0/);
    assert.deepEqual(calls[0].params, [9]);
  });
});

test("announcement management is an administrator route, and publishing results notifies students", () => {
  const routes = fs.readFileSync(path.join(__dirname, "..", "src", "routes", "noticeRoutes.js"), "utf8");
  assert.match(routes, /const manage = \[requireAuth, requireRole\("admin"\), requirePermission\("messages\.manage"\)\]/);
  for (const line of routes.split("\n").filter((l) => /router\.\w+\("\/notices/.test(l))) assert.match(line, /\.\.\.manage/);
  const workflow = fs.readFileSync(path.join(__dirname, "..", "src", "controllers", "examResultsWorkflowController.js"), "utf8");
  assert.match(workflow, /if \(published && !\(oldPublication && Number\(oldPublication\.is_published\)\)\) \{\s*notifyResultsPublished\(examinationId\);/);
});
