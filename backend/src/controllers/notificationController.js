const db = require("../config/db");

// The signed-in user's own in-app notifications (any of the three roles).

const toId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

function listMyNotifications(req, res) {
  db.query(
    `SELECT id, title, message, notification_type, is_read,
            DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at
     FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50`,
    [req.user.id],
    (err, rows) => {
      if (err) {
        console.error("Notification list error:", err);
        return res.status(500).json({ error: "Could not load notifications" });
      }

      db.query(
        "SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0",
        [req.user.id],
        (countErr, countRows) => {
          if (countErr) {
            console.error("Notification count error:", countErr);
            return res.status(500).json({ error: "Could not load notifications" });
          }

          res.json({
            unread: Number(countRows[0] && countRows[0].unread) || 0,
            items: rows.map((row) => ({
              id: row.id,
              title: row.title,
              message: row.message,
              type: row.notification_type,
              isRead: Boolean(row.is_read),
              createdAt: row.created_at,
            })),
          });
        }
      );
    }
  );
}

function markNotificationRead(req, res) {
  const id = toId(req.params.id);
  if (!id) return res.status(400).json({ error: "A valid notification is required" });

  db.query(
    "UPDATE notifications SET is_read = 1, read_at = NOW() WHERE id = ? AND user_id = ? AND is_read = 0",
    [id, req.user.id],
    (err, result) => {
      if (err) {
        console.error("Notification read error:", err);
        return res.status(500).json({ error: "Could not update the notification" });
      }

      if (result.affectedRows) return res.json({ success: true });

      db.query(
        "SELECT id FROM notifications WHERE id = ? AND user_id = ?",
        [id, req.user.id],
        (checkErr, rows) => {
          if (checkErr) return res.status(500).json({ error: "Could not update the notification" });
          if (!rows.length) return res.status(404).json({ error: "Notification not found" });
          res.json({ success: true });
        }
      );
    }
  );
}

function markAllNotificationsRead(req, res) {
  db.query(
    "UPDATE notifications SET is_read = 1, read_at = NOW() WHERE user_id = ? AND is_read = 0",
    [req.user.id],
    (err, result) => {
      if (err) {
        console.error("Notification read-all error:", err);
        return res.status(500).json({ error: "Could not update notifications" });
      }
      res.json({ success: true, updated: result.affectedRows || 0 });
    }
  );
}

module.exports = { listMyNotifications, markNotificationRead, markAllNotificationsRead };
