const db = require("../config/db");
const { MY_STUDENTS_SQL } = require("./teacherController");
const { readText, deliver } = require("./messageController");

// Teacher: received messages and messages the teacher sent (is_sent marks the sent ones)
function getMyTeacherMessages(req, res) {
  db.query(
    `SELECT m.id, m.subject, m.body, m.is_read, m.created_at, u.email AS sender_email, r.email AS recipient_email,
            (m.sender_id = ?) AS is_sent
     FROM messages m LEFT JOIN users u ON u.id = m.sender_id LEFT JOIN users r ON r.id = m.recipient_id
     WHERE m.recipient_id = ? OR m.sender_id = ?
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT 250`,
    [req.user.id, req.user.id, req.user.id],
    (err, rows) => {
      if (err) {
        console.error("Teacher messages error:", err);
        return res.status(500).json({ error: "Could not load your messages" });
      }

      res.json(rows.map((row) => ({ ...row, is_read: Boolean(row.is_read), is_sent: Boolean(Number(row.is_sent)) })));
    }
  );
}

// Teacher: write to one student of their own classes, or to all of them ("all").
function sendTeacherMessage(req, res) {
  const text = readText(req.body);
  if (text.error) return res.status(400).json({ error: text.error });
  const target = String((req.body && req.body.studentId) || "").trim();
  if (!target) return res.status(400).json({ error: "Choose a student, or all your students." });

  const all = target === "all";
  db.query(
    `SELECT DISTINCT u.id FROM (${MY_STUDENTS_SQL}) mine
     INNER JOIN users u ON u.student_id = mine.studentId AND u.role = 'student' AND u.status = 'active'
     ${all ? "" : "WHERE mine.studentId = ?"}`,
    all ? [req.teacher.id] : [req.teacher.id, target],
    (findErr, recipients) => {
      if (findErr) {
        console.error("Teacher message recipients error:", findErr);
        return res.status(500).json({ error: "Could not send the message" });
      }

      if (!recipients.length) {
        return res.status(all ? 400 : 404).json({
          error: all
            ? "None of your students has an active account yet."
            : "This student is not in your classes or has no active account.",
        });
      }

      deliver(req, {
        recipientIds: recipients.map((row) => row.id),
        role: "student",
        subject: text.subject,
        body: text.body,
        audit: { values: { teacher_id: req.teacher.id, student_id: all ? "all" : target } },
      }, (err) => {
        if (err) {
          console.error("Teacher message send error:", err);
          return res.status(500).json({ error: "Could not send the message" });
        }
        res.status(201).json({ success: true, recipient_count: recipients.length });
      });
    }
  );
}

module.exports = { getMyTeacherMessages, sendTeacherMessage };
