const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { insertNotification } = require("../utils/notify");

// Messages between the three roles. The administrator writes to all students, all teachers or
// one student or teacher; a teacher writes to the students of their own classes
// (teacherMessageController); anyone who received a message can reply to its sender. A message
// the recipient has read stays in the history and can no longer be deleted.

const SUBJECT_MAX = 180;
const BODY_MAX = 10000;

const toId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

// Returns { error } or { subject, body }.
function readText(input) {
  const subject = String((input && input.subject) || "").trim();
  const body = String((input && input.body) || "").trim();
  if (!subject || subject.length > SUBJECT_MAX || !body || body.length > BODY_MAX) {
    return { error: "Provide a subject (at most 180 characters) and a message (at most 10000 characters)." };
  }
  return { subject, body };
}

// The label stored in messages.recipient_role for a user role (the column predates the three roles:
// "staff" is used for teacher and administrator accounts).
const roleLabel = (role) => (role === "student" ? "student" : "staff");

const preview = (text) => (text.length > 200 ? `${text.slice(0, 197)}...` : text);

// One notification per recipient; never blocks the message.
function notifyRecipients(userIds, subject, body) {
  if (!userIds.length) return;
  db.query(
    "INSERT INTO notifications (user_id, title, message, notification_type) VALUES ?",
    [userIds.map((id) => [id, `New message: ${subject}`.slice(0, 180), preview(body), "Message"])],
    (err) => {
      if (err) console.error("Message notification error:", err.message);
    }
  );
}

// Inserts one row per recipient, audits it and notifies the recipients. callback(err, result)
function deliver(req, message, callback) {
  const { recipientIds, role, subject, body, audit } = message;
  const values = recipientIds.map((id) => [req.user.id, id, role, subject, body]);
  db.query(
    "INSERT INTO messages (sender_id,recipient_id,recipient_role,subject,body) VALUES ?",
    [values],
    (err, result) => {
      if (err) return callback(err);

      writeAuditLog(req, {
        action: audit.action || "MESSAGE_SENT",
        entityType: "message",
        entityId: result.insertId || null,
        newValues: { recipient_role: role, recipient_count: recipientIds.length, subject, ...audit.values },
      });

      notifyRecipients(recipientIds, subject, body);
      callback(null, result);
    }
  );
}

// Admin: own inbox and sent messages
function getMessages(req, res) {
  db.query(
    `SELECT m.*, u.email AS sender_email, u.email AS sender_name, r.email AS recipient_email, (m.sender_id = ?) AS is_sent
     FROM messages m LEFT JOIN users u ON u.id=m.sender_id LEFT JOIN users r ON r.id=m.recipient_id
     WHERE m.sender_id=? OR m.recipient_id=?
     ORDER BY m.created_at DESC, m.id DESC LIMIT 250`,
    [req.user.id, req.user.id, req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: "Could not load messages" });
      res.json(rows.map(row => ({ ...row, is_read: Boolean(row.is_read), is_sent: Boolean(Number(row.is_sent)) })));
    }
  );
}

// Admin: people who can receive an individual message (active accounts only)
function getMessageRecipients(req, res) {
  const role = req.query && req.query.role;
  const sql = role === "student"
    ? `SELECT u.id AS userId, s.name, s.student_id AS code FROM users u
       INNER JOIN students s ON s.student_id = u.student_id
       WHERE u.role = 'student' AND u.status = 'active' ORDER BY s.name, s.student_id`
    : role === "teacher"
      ? `SELECT u.id AS userId, t.name, t.teacher_id AS code FROM users u
         INNER JOIN teachers t ON t.user_id = u.id
         WHERE u.role = 'teacher' AND u.status = 'active' ORDER BY t.name, t.teacher_id`
      : null;
  if (!sql) return res.status(400).json({ error: "Role must be student or teacher" });

  db.query(sql, (err, rows) => {
    if (err) return res.status(500).json({ error: "Could not load recipients" });
    res.json(rows);
  });
}

// Admin: all students, all teachers, or one student or teacher
function sendMessage(req, res) {
  const { recipient_role } = req.body || {};
  const text = readText(req.body);

  if (!["all_students", "staff", "student", "teacher"].includes(recipient_role) || text.error) {
    return res.status(400).json({
      error: "Choose a valid audience and provide a subject and message.",
    });
  }

  const single = recipient_role === "student" || recipient_role === "teacher";
  const recipientUserId = single ? toId(req.body.recipient_user_id) : null;
  if (single && !recipientUserId) {
    return res.status(400).json({ error: "Choose the person who should receive the message." });
  }

  // The system has exactly three roles; "staff" messages go to teacher accounts.
  // Like announcements, a message to everyone reaches active accounts only (not pending or suspended).
  const userRole = recipient_role === "all_students" || recipient_role === "student" ? "student" : "teacher";
  const role = roleLabel(userRole);

  const lookup = single
    ? ["SELECT id FROM users WHERE id=? AND role=? AND status='active' AND id<>?", [recipientUserId, userRole, req.user.id]]
    : ["SELECT id FROM users WHERE role=? AND status='active' AND id<>? AND (role<>'student' OR student_id IS NOT NULL)", [userRole, req.user.id]];

  db.query(lookup[0], lookup[1], (findErr, recipients) => {
    if (findErr) {
      return res.status(500).json({ error: "Could not find message recipients" });
    }

    if (!recipients.length) {
      return res.status(single ? 404 : 400).json({
        error: single
          ? `No active ${userRole} account was found for this message.`
          : `There are no ${userRole} accounts to receive this message yet.`,
      });
    }

    deliver(req, {
      recipientIds: recipients.map((user) => user.id),
      role,
      subject: text.subject,
      body: text.body,
      audit: { values: single ? { recipient_id: recipientUserId } : {} },
    }, (err) => {
      if (err) return res.status(500).json({ error: "Could not send message" });
      res.status(201).json({ success: true, recipient_count: recipients.length });
    });
  });
}

// Any signed-in user: reply to a message they received; the reply goes to its sender.
function replyToMessage(req, res) {
  const id = toId(req.params.id);
  if (!id) return res.status(400).json({ error: "A valid message is required" });
  const original = String((req.body && req.body.body) || "").trim();
  if (!original || original.length > BODY_MAX) {
    return res.status(400).json({ error: "Write a reply of at most 10000 characters." });
  }

  db.query(
    `SELECT m.id, m.subject, m.sender_id, u.role AS sender_role, u.status AS sender_status
     FROM messages m INNER JOIN users u ON u.id = m.sender_id
     WHERE m.id = ? AND m.recipient_id = ?`,
    [id, req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: "Could not send the reply" });
      if (!rows.length) return res.status(404).json({ error: "Message not found" });
      const message = rows[0];
      if (message.sender_status !== "active") {
        return res.status(409).json({ error: "The sender's account is no longer active." });
      }

      const subject = (/^Re: /i.test(message.subject) ? message.subject : `Re: ${message.subject}`).slice(0, SUBJECT_MAX);
      deliver(req, {
        recipientIds: [message.sender_id],
        role: roleLabel(message.sender_role),
        subject,
        body: original,
        audit: { action: "MESSAGE_REPLIED", values: { reply_to: message.id, recipient_id: message.sender_id } },
      }, (sendErr) => {
        if (sendErr) return res.status(500).json({ error: "Could not send the reply" });
        res.status(201).json({ success: true });
      });
    }
  );
}

function markMessageRead(req, res) {
  db.query(
    "UPDATE messages SET is_read=1 WHERE id=? AND recipient_id=? AND is_read=0",
    [req.params.id, req.user.id],
    (err, result) => {
      if (err) return res.status(500).json({ error: "Could not update message status" });

      if (!result.affectedRows) {
        return db.query(
          "SELECT id FROM messages WHERE id=? AND recipient_id=? AND is_read=1",
          [req.params.id, req.user.id],
          (checkErr, rows) => {
            if (checkErr) {
              return res.status(500).json({ error: "Could not update message status" });
            }

            if (!rows.length) {
              return res.status(404).json({ error: "Message not found" });
            }

            res.json({ success: true });
          }
        );
      }

      writeAuditLog(req, {
        action: "MESSAGE_MARKED_READ",
        entityType: "message",
        entityId: req.params.id,
        oldValues: { is_read: false },
        newValues: { is_read: true },
      });

      res.json({ success: true });
    }
  );
}

// Admin: withdraw a message they sent, only while the recipient has not read it.
function deleteMessage(req, res) {
  db.query(
    "SELECT id, recipient_id, recipient_role, subject, is_read FROM messages WHERE id=? AND sender_id=?",
    [req.params.id, req.user.id],
    (selectErr, rows) => {
      if (selectErr) {
        return res.status(500).json({ error: "Could not delete message" });
      }

      if (!rows.length) {
        return res.status(404).json({ error: "Message not found or not owned by you" });
      }

      const oldValues = rows[0];

      if (Number(oldValues.is_read)) {
        return res.status(409).json({ error: "The recipient has read this message; it stays in the history." });
      }

      db.query(
        "DELETE FROM messages WHERE id=? AND sender_id=? AND is_read=0",
        [req.params.id, req.user.id],
        (err, result) => {
          if (err) return res.status(500).json({ error: "Could not delete message" });

          if (!result.affectedRows) {
            return res.status(409).json({ error: "The recipient has read this message; it stays in the history." });
          }

          writeAuditLog(req, {
            action: "MESSAGE_DELETED",
            entityType: "message",
            entityId: oldValues.id,
            oldValues,
          });

          res.json({ success: true });
        }
      );
    }
  );
}

// Student: received messages and own replies (is_sent marks the replies)
function getMyMessages(req, res) {
  db.query(
    `SELECT m.id,m.subject,m.body,m.is_read,m.created_at,u.email AS sender_email,r.email AS recipient_email,
            (m.sender_id = ?) AS is_sent
     FROM messages m LEFT JOIN users u ON u.id=m.sender_id LEFT JOIN users r ON r.id=m.recipient_id
     WHERE m.recipient_id=? OR m.sender_id=? ORDER BY m.created_at DESC, m.id DESC LIMIT 250`,
    [req.user.id, req.user.id, req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: "Could not load your messages" });
      res.json(rows.map(row => ({ ...row, is_read: Boolean(row.is_read), is_sent: Boolean(Number(row.is_sent)) })));
    }
  );
}

module.exports = {
  readText,
  roleLabel,
  deliver,
  getMessages,
  getMessageRecipients,
  sendMessage,
  replyToMessage,
  markMessageRead,
  deleteMessage,
  getMyMessages,
};
