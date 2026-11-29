
const { isRealDate } = require("../utils/dateUtils");
const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { notifyStudent, notifyTeacher } = require("../utils/notify");

const LEAVE_TYPES = ["Sick leave", "Casual leave", "Family event", "Other"];

const LEAVE_SELECT = `SELECT id, student_id, teacher_id, leave_type, reason, status, review_note,
  DATE_FORMAT(from_date, '%Y-%m-%d') AS from_date,
  DATE_FORMAT(to_date, '%Y-%m-%d') AS to_date,
  DATE_FORMAT(reviewed_at, '%Y-%m-%d %H:%i') AS reviewed_at,
  DATE_FORMAT(cancelled_at, '%Y-%m-%d %H:%i') AS cancelled_at,
  (SELECT u.email FROM users u WHERE u.id = leave_requests.reviewed_by) AS reviewer_email
  FROM leave_requests`;

function toLeave(row, studentName) {
  return {
    id: row.id,
    studentId: row.student_id,
    studentName: studentName || null,
    teacherId: row.teacher_id || null,
    requesterType: row.teacher_id ? "teacher" : "student",
    type: row.leave_type,
    from: row.from_date,
    to: row.to_date,
    reason: row.reason,
    status: row.status,
    reviewNote: row.review_note || null,
    reviewedAt: row.reviewed_at || null,
    reviewedBy: row.reviewer_email || null,
    cancelledAt: row.cancelled_at || null,
  };
}

// A new request may not overlap a pending or approved request of the same person.
// column is the requester column: "student_id" or "teacher_id".
function findOverlappingLeave(column, ownerId, from, to, callback) {
  if (column !== "student_id" && column !== "teacher_id") return callback(new Error("Invalid leave owner"));
  db.query(
    `SELECT id, status, DATE_FORMAT(from_date, '%Y-%m-%d') AS from_date, DATE_FORMAT(to_date, '%Y-%m-%d') AS to_date
     FROM leave_requests
     WHERE ${column} = ? AND status IN ('Pending', 'Approved') AND from_date <= ? AND to_date >= ?
     ORDER BY from_date LIMIT 1`,
    [ownerId, to, from],
    (err, rows) => callback(err, Array.isArray(rows) && rows.length ? rows[0] : null)
  );
}

const overlapMessage = (row) =>
  `This overlaps your ${row.status.toLowerCase()} leave from ${row.from_date} to ${row.to_date}`;

function requireStudent(req, res, next) {
  if (req.user.role !== "student" || !req.user.studentId) {
    return res.status(403).json({ error: "Students only" });
  }

  next();
}

// Student: list my own leave requests
function getMyLeaves(req, res) {
  db.query(
    `${LEAVE_SELECT} WHERE student_id = ? ORDER BY id DESC`,
    [req.user.studentId],
    (err, rows) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ error: "Database error" });
      }

      res.json(rows.map((row) => toLeave(row)));
    }
  );
}

// Student: submit a new leave request
function createLeave(req, res) {
  const { type, from, to, reason } = req.body || {};

  if (!LEAVE_TYPES.includes(type)) {
    return res.status(400).json({ error: "Invalid leave type" });
  }

  if (!isRealDate(from) || !isRealDate(to)) {
    return res.status(400).json({
      error: "Valid start and end dates are required",
    });
  }

  if (to < from) {
    return res.status(400).json({
      error: "End date cannot be before the start date",
    });
  }

  const cleanReason = String(reason || "").trim();

  if (!cleanReason || cleanReason.length > 500) {
    return res.status(400).json({
      error: "Reason is required (maximum 500 characters)",
    });
  }

  findOverlappingLeave("student_id", req.user.studentId, from, to, (overlapErr, overlap) => {
    if (overlapErr) {
      console.error(overlapErr);
      return res.status(500).json({ error: "Database error" });
    }

    if (overlap) {
      return res.status(409).json({ error: overlapMessage(overlap) });
    }

    db.query(
      "INSERT INTO leave_requests (student_id, leave_type, from_date, to_date, reason) VALUES (?, ?, ?, ?, ?)",
      [req.user.studentId, type, from, to, cleanReason],
      (err, result) => {
        if (err) {
          console.error(err);
          return res.status(500).json({ error: "Database error" });
        }

        writeAuditLog(req, {
          action: "LEAVE_REQUEST_CREATED",
          entityType: "leave_request",
          entityId: result.insertId,
          newValues: {
            student_id: req.user.studentId,
            leave_type: type,
            from_date: from,
            to_date: to,
            status: "Pending",
          },
        });

        res.status(201).json({
          id: result.insertId,
          studentId: req.user.studentId,
          studentName: null,
          type,
          from,
          to,
          reason: cleanReason,
          status: "Pending",
          reviewNote: null,
          reviewedAt: null,
          reviewedBy: null,
          cancelledAt: null,
        });
      }
    );
  });
}

// Student: cancel my own pending request. The request stays in the history as Cancelled.
function cancelMyLeave(req, res) {
  db.query(
    "SELECT id, student_id, leave_type, from_date, to_date, status FROM leave_requests WHERE id = ? AND student_id = ? AND status = 'Pending'",
    [req.params.id, req.user.studentId],
    (selectErr, rows) => {
      if (selectErr) {
        console.error(selectErr);
        return res.status(500).json({ error: "Database error" });
      }

      if (!rows.length) {
        return res.status(404).json({
          error: "Request not found or already decided",
        });
      }

      const oldValues = rows[0];

      db.query(
        "UPDATE leave_requests SET status = 'Cancelled', cancelled_at = NOW() WHERE id = ? AND student_id = ? AND status = 'Pending'",
        [req.params.id, req.user.studentId],
        (err, result) => {
          if (err) {
            console.error(err);
            return res.status(500).json({ error: "Database error" });
          }

          if (result.affectedRows === 0) {
            return res.status(404).json({
              error: "Request not found or already decided",
            });
          }

          writeAuditLog(req, {
            action: "LEAVE_REQUEST_CANCELLED",
            entityType: "leave_request",
            entityId: oldValues.id,
            oldValues,
            newValues: { status: "Cancelled" },
          });

          res.json({ success: true, status: "Cancelled" });
        }
      );
    }
  );
}

// Staff: list all leave requests
function getAllLeaves(req, res) {
  db.query(
    `${LEAVE_SELECT} ORDER BY FIELD(status, 'Pending', 'Approved', 'Rejected', 'Cancelled'), id DESC`,
    (err, rows) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ error: "Database error" });
      }

      db.query("SELECT student_id, name FROM students", (nameErr, students) => {
        if (nameErr) {
          console.error(nameErr);
          return res.status(500).json({ error: "Database error" });
        }

        const names = {};

        students.forEach((student) => {
          names[student.student_id] = student.name;
        });

        db.query("SELECT id, name FROM teachers", (teacherErr, teachers) => {
          if (teacherErr) {
            console.error(teacherErr);
            return res.status(500).json({ error: "Database error" });
          }

          const teacherNames = {};

          teachers.forEach((teacher) => {
            teacherNames[teacher.id] = teacher.name;
          });

          res.json(
            rows.map((row) =>
              toLeave(row, row.teacher_id ? teacherNames[row.teacher_id] : names[row.student_id])
            )
          );
        });
      });
    }
  );
}

// Staff: approve or reject a pending request, with a note (required when rejecting).
// The requester gets an in-app notification of the decision.
function updateLeaveStatus(req, res) {
  const { status } = req.body || {};
  const note = String((req.body && req.body.note) || "").trim();

  if (status !== "Approved" && status !== "Rejected") {
    return res.status(400).json({
      error: "Status must be Approved or Rejected",
    });
  }

  if (note.length > 500) {
    return res.status(400).json({ error: "The review note can be at most 500 characters" });
  }

  if (status === "Rejected" && note.length < 5) {
    return res.status(400).json({ error: "Give a reason of at least 5 characters when rejecting a request" });
  }

  db.query(
    `SELECT id, student_id, teacher_id, leave_type, status,
            DATE_FORMAT(from_date, '%Y-%m-%d') AS from_date,
            DATE_FORMAT(to_date, '%Y-%m-%d') AS to_date
     FROM leave_requests WHERE id = ? AND status = 'Pending'`,
    [req.params.id],
    (selectErr, rows) => {
      if (selectErr) {
        console.error(selectErr);
        return res.status(500).json({ error: "Database error" });
      }

      if (!rows.length) {
        return res.status(404).json({
          error: "Request not found or already decided",
        });
      }

      const oldValues = rows[0];
      const reviewerId = req.user && req.user.id ? req.user.id : null;

      db.query(
        "UPDATE leave_requests SET status = ?, reviewed_by = ?, reviewed_at = NOW(), review_note = ? WHERE id = ? AND status = 'Pending'",
        [status, reviewerId, note || null, req.params.id],
        (err, result) => {
          if (err) {
            console.error(err);
            return res.status(500).json({ error: "Database error" });
          }

          if (result.affectedRows === 0) {
            return res.status(404).json({
              error: "Request not found or already decided",
            });
          }

          writeAuditLog(req, {
            action:
              status === "Approved"
                ? "LEAVE_REQUEST_APPROVED"
                : "LEAVE_REQUEST_REJECTED",
            entityType: "leave_request",
            entityId: oldValues.id,
            oldValues: {
              ...oldValues,
              status: "Pending",
            },
            newValues: {
              status,
              review_note: note || null,
              reviewed_by: reviewerId,
            },
          });

          const range = oldValues.from_date === oldValues.to_date
            ? oldValues.from_date
            : `${oldValues.from_date} to ${oldValues.to_date}`;
          const notification = {
            title: `Leave request ${status.toLowerCase()}`,
            message: `Your ${oldValues.leave_type.toLowerCase()} request for ${range} was ${status.toLowerCase()}.${note ? ` Note: ${note}` : ""}`,
            type: "Leave",
          };

          if (oldValues.teacher_id) {
            notifyTeacher(oldValues.teacher_id, notification);
          } else {
            notifyStudent(oldValues.student_id, notification);
          }

          res.json({ success: true, status, reviewNote: note || null });
        }
      );
    }
  );
}

module.exports = {
  requireStudent,
  findOverlappingLeave,
  overlapMessage,
  getMyLeaves,
  createLeave,
  cancelMyLeave,
  getAllLeaves,
  updateLeaveStatus,
};
