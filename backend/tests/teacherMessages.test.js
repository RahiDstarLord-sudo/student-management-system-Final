const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../src/config/db");
const { sendMessage } = require("../src/controllers/messageController");
const { getMyTeacherMessages } = require("../src/controllers/teacherMessageController");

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
  db.query = (sql, params, cb) => { calls.push({ sql, params }); handler(sql, params, cb); };
  try { fn(calls); } finally { db.query = original; }
}

const send = (recipient_role) => ({ user: { id: 1 }, body: { recipient_role, subject: "Notice", body: "Hello" } });

test("a message to staff is addressed to teacher accounts (the system has no staff role)", () => {
  withDb((s, p, cb) => cb(null, []), (calls) => {
    sendMessage(send("staff"), createRes());
    assert.deepEqual(calls[0].params, ["teacher", 1]);
  });
});

test("a message to all students is addressed to student accounts", () => {
  withDb((s, p, cb) => cb(null, []), (calls) => {
    sendMessage(send("all_students"), createRes());
    assert.deepEqual(calls[0].params, ["student", 1]);
  });
});

test("a staff message is stored with one row per teacher recipient", () => {
  withDb((s, p, cb) => {
    if (/^\s*SELECT/i.test(s)) return cb(null, [{ id: 7 }, { id: 8 }]);
    cb(null, { insertId: 1 });
  }, (calls) => {
    const res = createRes();
    sendMessage(send("staff"), res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.recipient_count, 2);
    assert.equal(calls[1].params[0].length, 2);
  });
});

test("teacher inbox only reads messages addressed to the signed-in user", () => {
  withDb((s, p, cb) => cb(null, [{ id: 1, subject: "S", body: "B", is_read: 0, created_at: "x", sender_email: "a@b" }]), (calls) => {
    const res = createRes();
    getMyTeacherMessages({ user: { id: 70 } }, res);
    assert.deepEqual(calls[0].params, [70, 70, 70]);
    assert.match(calls[0].sql, /WHERE m\.recipient_id = \? OR m\.sender_id = \?/);
    assert.equal(res.body[0].is_read, false);
  });
});