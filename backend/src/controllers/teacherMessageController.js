const db = require("../config/db");

// Teacher: messages addressed to the signed-in teacher's own user account.
function getMyTeacherMessages(req, res) {
  db.query(
    `SELECT m.id, m.subject, m.body, m.is_read, m.created_at, u.email AS sender_email
     FROM messages m LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.recipient_id = ?
     ORDER BY m.created_at DESC
     LIMIT 250`,
    [req.user.id],
    (err, rows) => {
      if (err) {
        console.error("Teacher messages error:", err);
        return res.status(500).json({ error: "Could not load your messages" });
      }

      res.json(rows.map((row) => ({ ...row, is_read: Boolean(row.is_read) })));
    }
  );
}

module.exports = { getMyTeacherMessages };