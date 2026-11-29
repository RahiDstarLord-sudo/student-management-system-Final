const db = require("../config/db");

// In-app notifications (notifications table). A notification never blocks the action that
// created it: a failure is logged and the caller carries on.

const clip = (value, max) => String(value == null ? "" : value).slice(0, max);

function insertNotification(userId, { title, message, type = "General", actionUrl = null }) {
  if (!userId) return;
  db.query(
    "INSERT INTO notifications (user_id, title, message, notification_type, action_url) VALUES (?, ?, ?, ?, ?)",
    [userId, clip(title, 180), clip(message, 5000), clip(type, 40), actionUrl ? clip(actionUrl, 500) : null],
    (err) => {
      if (err) console.error("Notification insert error:", err.message);
    }
  );
}

// The login account of a student (users.student_id) or of a teacher (teachers.user_id).
function notifyStudent(studentId, notification) {
  if (!studentId) return;
  db.query(
    "SELECT id FROM users WHERE student_id = ? AND role = 'student' LIMIT 1",
    [studentId],
    (err, rows) => {
      if (err) return console.error("Notification lookup error:", err.message);
      if (rows && rows.length) insertNotification(rows[0].id, notification);
    }
  );
}

function notifyTeacher(teacherId, notification) {
  if (!teacherId) return;
  db.query(
    "SELECT user_id FROM teachers WHERE id = ? AND user_id IS NOT NULL LIMIT 1",
    [teacherId],
    (err, rows) => {
      if (err) return console.error("Notification lookup error:", err.message);
      if (rows && rows.length) insertNotification(rows[0].user_id, notification);
    }
  );
}

module.exports = { insertNotification, notifyStudent, notifyTeacher };
