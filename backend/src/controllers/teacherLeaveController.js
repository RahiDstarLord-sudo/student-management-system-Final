const { isRealDate } = require("../utils/dateUtils");
const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { findOverlappingLeave, overlapMessage } = require("./leaveController");

const LEAVE_TYPES = ["Sick leave", "Casual leave", "Family event", "Other"];

function toLeave(row) {
  return {
    id: row.id,
    type: row.leave_type,
    from: row.from_date,
    to: row.to_date,
    reason: row.reason,
    status: row.status,
    reviewNote: row.review_note || null,
    reviewedAt: row.reviewed_at || null,
    cancelledAt: row.cancelled_at || null,
  };
}

// Teacher: list my own leave requests
function getMyTeacherLeaves(req, res) {
  db.query(
    `SELECT id, leave_type, reason, status, review_note,
            DATE_FORMAT(from_date, '%Y-%m-%d') AS from_date,
            DATE_FORMAT(to_date, '%Y-%m-%d') AS to_date,
            DATE_FORMAT(reviewed_at, '%Y-%m-%d %H:%i') AS reviewed_at,
            DATE_FORMAT(cancelled_at, '%Y-%m-%d %H:%i') AS cancelled_at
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

  findOverlappingLeave("teacher_id", req.teacher.id, from, to, (overlapErr, overlap) => {
    if (overlapErr) {
      console.error("Teacher leave overlap error:", overlapErr);
      return res.status(500).json({ error: "Could not submit the leave request" });
    }

    if (overlap) {
      return res.status(409).json({ error: overlapMessage(overlap) });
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

        res.status(201).json({ id: result.insertId, type, from, to, reason: cleanReason, status: "Pending", reviewNote: null, reviewedAt: null, cancelledAt: null });
      }
    );
  });
}

// Teacher: cancel my own pending request. The request stays in the history as Cancelled.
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
        "UPDATE leave_requests SET status = 'Cancelled', cancelled_at = NOW() WHERE id = ? AND teacher_id = ? AND status = 'Pending'",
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
            newValues: { status: "Cancelled" },
          });

          res.json({ success: true, status: "Cancelled" });
        }
      );
    }
  );
}

module.exports = { getMyTeacherLeaves, createTeacherLeave, cancelMyTeacherLeave };