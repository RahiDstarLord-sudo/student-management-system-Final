const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const { sendMessage, replyToMessage, deleteMessage, getMyMessages } = require("../src/controllers/messageController");
const { sendTeacherMessage } = require("../src/controllers/teacherMessageController");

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

const admin = (body, id) => ({ user: { id: 1, role: "admin" }, params: { id }, body });

test("an individual message needs a person of the chosen role with an active account", () => {
  withDb((s, p, cb) => cb(null, []), (calls) => {
    const res = createRes();
    sendMessage(admin({ recipient_role: "student", subject: "Hi", body: "Hello" }), res);
    assert.equal(res.statusCode, 400);
    assert.equal(calls.length, 0);
    const res2 = createRes();
    sendMessage(admin({ recipient_role: "teacher", recipient_user_id: 9, subject: "Hi", body: "Hello" }), res2);
    assert.equal(res2.statusCode, 404);
    assert.match(calls[0].sql, /WHERE id=\? AND role=\? AND status='active' AND id<>\?/);
    assert.deepEqual(calls[0].params, [9, "teacher", 1]);
  });
});

test("an individual message is stored once, audited and notified", () => {
  withDb((s, p, cb) => {
    if (/^SELECT id FROM users/.test(s)) return cb(null, [{ id: 9 }]);
    cb(null, { insertId: 40, affectedRows: 1 });
  }, (calls) => {
    const res = createRes();
    sendMessage(admin({ recipient_role: "student", recipient_user_id: "9", subject: "Fees", body: "Please visit the office." }), res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.recipient_count, 1);
    const insert = calls.find((c) => /INSERT INTO messages/.test(c.sql));
    assert.deepEqual(insert.params[0], [[1, 9, "student", "Fees", "Please visit the office."]]);
    const note = calls.find((c) => /INSERT INTO notifications/.test(c.sql));
    assert.deepEqual(note.params[0], [[9, "New message: Fees", "Please visit the office.", "Message"]]);
  });
});

test("a teacher writes only to active students of their own classes", () => {
  withDb((s, p, cb) => cb(null, []), (calls) => {
    const res = createRes();
    sendTeacherMessage({ user: { id: 70 }, teacher: { id: 7 }, body: { studentId: "GC-9", subject: "Lab", body: "Bring your notes." } }, res);
    assert.equal(res.statusCode, 404);
    assert.match(calls[0].sql, /tc\.teacher_id = \?/);
    assert.match(calls[0].sql, /tc\.section_id IS NULL OR se\.section_id = tc\.section_id/);
    assert.match(calls[0].sql, /u\.role = 'student' AND u\.status = 'active'/);
    assert.match(calls[0].sql, /WHERE mine\.studentId = \?/);
    assert.deepEqual(calls[0].params, [7, "GC-9"]);
  });
  withDb((s, p, cb) => cb(null, /^SELECT/.test(s.trim()) ? [{ id: 11 }, { id: 12 }] : { insertId: 50 }), (calls) => {
    const res = createRes();
    sendTeacherMessage({ user: { id: 70 }, teacher: { id: 7 }, body: { studentId: "all", subject: "Lab", body: "Bring your notes." } }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.recipient_count, 2);
    assert.deepEqual(calls[0].params, [7]);
    const insert = calls.find((c) => /INSERT INTO messages/.test(c.sql));
    assert.deepEqual(insert.params[0].map((row) => row.slice(0, 3)), [[70, 11, "student"], [70, 12, "student"]]);
  });
});

test("only the recipient can reply, and the reply goes to the sender", () => {
  withDb((s, p, cb) => cb(null, []), (calls) => {
    const res = createRes();
    replyToMessage({ user: { id: 9 }, params: { id: "40" }, body: { body: "Thanks" } }, res);
    assert.equal(res.statusCode, 404);
    assert.match(calls[0].sql, /WHERE m\.id = \? AND m\.recipient_id = \?/);
    assert.deepEqual(calls[0].params, [40, 9]);
  });
  withDb((s, p, cb) => {
    if (/FROM messages m INNER JOIN users/.test(s)) return cb(null, [{ id: 40, subject: "Fees", sender_id: 1, sender_role: "admin", sender_status: "active" }]);
    cb(null, { insertId: 41 });
  }, (calls) => {
    const res = createRes();
    replyToMessage({ user: { id: 9 }, params: { id: "40" }, body: { body: "I will come tomorrow." } }, res);
    assert.equal(res.statusCode, 201);
    const insert = calls.find((c) => /INSERT INTO messages/.test(c.sql));
    assert.deepEqual(insert.params[0], [[9, 1, "staff", "Re: Fees", "I will come tomorrow."]]);
  });
});

test("a message the recipient has read is kept; replies and sent messages show in the history", () => {
  withDb((s, p, cb) => cb(null, [{ id: 40, is_read: 1 }]), (calls) => {
    const res = createRes();
    deleteMessage(admin({}, "40"), res);
    assert.equal(res.statusCode, 409);
    assert.equal(calls.some((c) => /DELETE/.test(c.sql)), false);
  });
  withDb((s, p, cb) => cb(null, [{ id: 41, is_read: 0, is_sent: 1 }]), (calls) => {
    const res = createRes();
    getMyMessages({ user: { id: 9 } }, res);
    assert.match(calls[0].sql, /WHERE m\.recipient_id=\? OR m\.sender_id=\?/);
    assert.equal(res.body[0].is_sent, true);
  });
});

test("a message to all students or all teachers reaches active accounts only", () => {
  for (const audience of ["all_students", "staff"]) {
    withDb((sql, p, cb) => {
      if (/^SELECT id FROM users/.test(sql)) return cb(null, [{ id: 9 }, { id: 10 }]);
      cb(null, { insertId: 1, affectedRows: 2 });
    }, (calls) => {
      const res = createRes();
      sendMessage(admin({ recipient_role: audience, subject: "Closed", body: "Campus closed tomorrow." }), res);
      assert.equal(res.statusCode, 201);
      const lookup = calls.find((c) => /^SELECT id FROM users/.test(c.sql));
      assert.match(lookup.sql, /status='active'/);
      assert.match(lookup.sql, /role<>'student' OR student_id IS NOT NULL/);
      assert.deepEqual(lookup.params, [audience === "staff" ? "teacher" : "student", 1]);
    });
  }
});
