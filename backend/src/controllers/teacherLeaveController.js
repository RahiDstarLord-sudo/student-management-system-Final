const { isRealDate } = require("../utils/dateUtils");
const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");

const LEAVE_TYPES = ["Sick leave", "Casual leave", "Family event", "Other"];

function toLeave(row) {
  return {
    id: row.id,
    type: row.leave_type,
    from: row.from_date,
    to: row.to_date,
    reason: row.reason,
    status: row.status,
  };
}

// Teacher: list my own leave requests
function getMyTeacherLeaves(req, res) {
  db.query(
    `SELECT id, leave_type, reason, status,
            DATE_FORMAT(from_date, '%Y-%m-%d') AS from_date,
            DATE_FORMAT(to_date, '%Y-%m-%d') AS to_date
     FROM leave_requests
     WHERE teacher_id = ?
     ORDER BY id DESC`,
    [req.teacher.id],
    (err, rows) => {
      if (err) {
        console.error("Teacher leave list error:", err);
        return res.status(500).json({ error: "Could not load your leave requests" });
      }

      res.json(rows.map(toLeave));
    }
  );
}

// Teacher: submit a leave request
function createTeacherLeave(req, res) {
  const { type, from, to, reason } = req.body || {};

  if (!LEAVE_TYPES.includes(type)) {
    return res.status(400).json({ error: "Invalid leave type" });
  }

  if (!isRealDate(from) || !isRealDate(to)) {
    return res.status(400).json({ error: "Valid start and end dates are required" });
  }

  if (to < from) {
    return res.status(400).json({ error: "End date cannot be before the start date" });
  }

  const cleanReason = String(reason || "").trim();

  if (!cleanReason || cleanReason.length > 500) {
    return res.status(400).json({ error: "Reason is required (maximum 500 characters)" });
  }

  db.query(
    "INSERT INTO leave_requests (teacher_id, leave_type, from_date, to_date, reason) VALUES (?, ?, ?, ?, ?)",
    [req.teacher.id, type, from, to, cleanReason],
    (err, result) => {
      if (err) {
        console.error("Teacher leave create error:", err);
        return res.status(500).json({ error: "Could not submit the leave request" });
      }

      writeAuditLog(req, {
        action: "TEACHER_LEAVE_REQUEST_CREATED",
        entityType: "leave_request",
        entityId: result.insertId,
        newValues: { teacher_id: req.teacher.id, leave_type: type, from_date: from, to_date: to, status: "Pending" },
      });

      res.status(201).json({ id: result.insertId, type, from, to, reason: cleanReason, status: "Pending" });
    }
  );
}

// Teacher: cancel my own pending request
function cancelMyTeacherLeave(req, res) {
  db.query(
    "SELECT id, teacher_id, leave_type, from_date, to_date, status FROM leave_requests WHERE id = ? AND teacher_id = ? AND status = 'Pending'",
    [req.params.id, req.teacher.id],
    (selectErr, rows) => {
      if (selectErr) {
        console.error("Teacher leave lookup error:", selectErr);
        return res.status(500).json({ error: "Could not cancel the leave request" });
      }

      if (!rows.length) {
        return res.status(404).json({ error: "Request not found or already decided" });
      }

      db.query(
        "DELETE FROM leave_requests WHERE id = ? AND teacher_id = ? AND status = 'Pending'",
        [req.params.id, req.teacher.id],
        (err, result) => {
          if (err) {
            console.error("Teacher leave cancel error:", err);
            return res.status(500).json({ error: "Could not cancel the leave request" });
          }

          if (!result.affectedRows) {
            return res.status(404).json({ error: "Request not found or already decided" });
          }

          writeAuditLog(req, {
            action: "TEACHER_LEAVE_REQUEST_CANCELLED",
            entityType: "leave_request",
            entityId: rows[0].id,
            oldValues: rows[0],
          });

          res.json({ success: true });
        }
      );
    }
  );
}

module.exports = { getMyTeacherLeaves, createTeacherLeave, cancelMyTeacherLeave };