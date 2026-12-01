const db = require("../config/db");
const { localDate } = require("../utils/dateUtils");
const { writeAuditLog } = require("../utils/auditLogger");
const { notifyUsersBySql, insertNotification } = require("../utils/notify");
const { findPublishedResourceConflict } = require("../utils/timetableRules");
const { findWorkloadConflict } = require("../utils/teacherWorkload");
const {
  validateRoomAndSection,
  findTimetableConflict,
  findTeacherAvailabilityConflict,
  acquireTimetableWriteLock,
  releaseTimetableWriteLock,
} = require("./timetableController");

// Teacher requests to move a class (table from migration 018, extended by 034). A teacher asks to move one class of a
// published timetable of the current academic year to another day, time or room, with a reason.
// The administrator approves, and the class moves for the rest of the timetable after the same
// checks as any timetable entry, or rejects with a note. The request keeps the old day, time and
// room, so the change stays on record.

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const hhmm = (t) => String(t || "").slice(0, 5);

const ENTRY_SQL = `
  SELECT tt.id, tt.version_id, tt.day_of_week, TIME_FORMAT(tt.start_time, '%H:%i') AS start_time,
         TIME_FORMAT(tt.end_time, '%H:%i') AS end_time, tt.course_id, tt.teacher_id, tt.room, tt.room_id,
         tt.section_id, tt.session_type, tt.semester, tt.academic_year,
         DATE_FORMAT(tt.effective_from, '%Y-%m-%d') AS effective_from,
         DATE_FORMAT(tt.effective_until, '%Y-%m-%d') AS effective_until,
         tv.status AS version_status, tv.academic_year_id, tv.semester_id,
         DATE_FORMAT(ay.end_date, '%Y-%m-%d') AS year_end,
         c.course_code, c.course_name
  FROM timetable_entries tt
  INNER JOIN timetable_versions tv ON tv.id = tt.version_id
  INNER JOIN academic_years ay ON ay.id = tv.academic_year_id
  LEFT JOIN courses c ON c.id = tt.course_id
  WHERE tt.id = ?`;

const REQUEST_SELECT = `
  SELECT r.id, r.timetable_entry_id, r.version_id, t.id AS teacher_id, t.name AS teacher_name, t.teacher_id AS teacher_code,
         c.course_code, c.course_name, sec.section_code,
         r.current_day, TIME_FORMAT(r.current_start_time, '%H:%i') AS current_start, TIME_FORMAT(r.current_end_time, '%H:%i') AS current_end,
         COALESCE(cr.room_code, r.current_room) AS current_room,
         r.requested_day AS proposed_day, TIME_FORMAT(r.requested_start_time, '%H:%i') AS proposed_start,
         TIME_FORMAT(r.requested_end_time, '%H:%i') AS proposed_end,
         r.requested_room_id AS proposed_room_id, pr.room_code AS proposed_room,
         r.reason, CONCAT(UPPER(LEFT(r.status, 1)), SUBSTRING(r.status, 2)) AS status, r.review_note,
         DATE_FORMAT(r.reviewed_at, '%Y-%m-%d %H:%i') AS reviewed_at,
         DATE_FORMAT(r.created_at, '%Y-%m-%d %H:%i') AS created_at,
         tv.title AS version_title, tv.status AS version_status
  FROM timetable_change_requests r
  INNER JOIN teachers t ON t.id = r.teacher_id OR (r.teacher_id IS NULL AND t.user_id = r.requested_by)
  LEFT JOIN timetable_entries tt ON tt.id = r.timetable_entry_id
  LEFT JOIN courses c ON c.id = tt.course_id
  LEFT JOIN sections sec ON sec.id = tt.section_id
  LEFT JOIN timetable_versions tv ON tv.id = r.version_id
  LEFT JOIN rooms cr ON cr.id = r.current_room_id
  LEFT JOIN rooms pr ON pr.id = r.requested_room_id`;

function parseProposal(body) {
  const entryId = Number(body.timetable_entry_id);
  const day = String(body.proposed_day || "");
  const start = String(body.proposed_start || "");
  const end = String(body.proposed_end || "");
  const roomId = body.proposed_room_id === undefined || body.proposed_room_id === null || body.proposed_room_id === ""
    ? null : Number(body.proposed_room_id);
  const reason = String(body.reason || "").trim();
  if (!Number.isInteger(entryId) || entryId < 1) return { error: "Choose the class to move." };
  if (!DAYS.includes(day) || !CLOCK.test(start) || !CLOCK.test(end) || start >= end) {
    return { error: "Choose a day and a start time before the end time." };
  }
  if (roomId !== null && (!Number.isInteger(roomId) || roomId < 1)) return { error: "Choose a valid room." };
  if (reason.length < 5 || reason.length > 500) return { error: "Give a reason of 5 to 500 characters." };
  return { entryId, day, start, end, roomId, reason };
}

// The class as it would be after the move, in the shape the timetable checks use.
async function movedValues(connection, entry, proposal) {
  let room = entry.room;
  const roomId = proposal.roomId !== null ? proposal.roomId : entry.room_id;
  if (proposal.roomId !== null) {
    const [rooms] = await connection.query("SELECT room_code FROM rooms WHERE id = ? LIMIT 1", [proposal.roomId]);
    room = rooms.length ? rooms[0].room_code : room;
  }
  return {
    day: proposal.day,
    start: proposal.start,
    end: proposal.end,
    courseId: entry.course_id === null ? null : Number(entry.course_id),
    teacherId: entry.teacher_id === null ? null : Number(entry.teacher_id),
    versionId: Number(entry.version_id),
    roomId: roomId === null ? null : Number(roomId),
    room,
    sectionId: entry.section_id === null ? null : Number(entry.section_id),
    sessionType: entry.session_type || "lecture",
    semester: entry.semester,
    academicYear: entry.academic_year,
    effectiveFrom: entry.effective_from,
    effectiveUntil: entry.effective_until,
  };
}

// Every rule a timetable entry must meet, for the moved class. Returns an error or null.
async function checkMove(connection, entry, values) {
  const resource = await validateRoomAndSection(connection, values);
  if (resource) return { status: 400, error: resource.error };
  const clash = await findTimetableConflict(connection, values, entry.id);
  if (clash) return { status: 409, error: clash.error };
  const published = await findPublishedResourceConflict(connection, values);
  if (published) return { status: 409, error: published.error };
  const availability = await findTeacherAvailabilityConflict(connection, values);
  if (availability) return { status: 409, error: availability.error };
  const workload = await findWorkloadConflict(connection, values, entry.id, {
    teacher_id: entry.teacher_id, start_time: entry.start_time, end_time: entry.end_time,
    effective_from: entry.effective_from, effective_until: entry.effective_until,
  });
  if (workload) return { status: 409, error: workload.error };
  return null;
}

const describe = (day, start, end, room) => `${day} ${hhmm(start)}-${hhmm(end)}${room ? `, ${room}` : ""}`;

// ---------- Teacher ----------

async function listMyRequests(req, res) {
  try {
    const [rows] = await db.promise().query(
      `${REQUEST_SELECT} WHERE t.id = ? ORDER BY r.id DESC LIMIT 50`,
      [req.teacher.id]
    );
    res.set("Cache-Control", "private, no-store");
    res.json(rows);
  } catch (error) {
    console.error("List timetable requests failed:", error);
    res.status(500).json({ error: "Could not load your class change requests." });
  }
}

async function createMyRequest(req, res) {
  const proposal = parseProposal(req.body || {});
  if (proposal.error) return res.status(400).json({ error: proposal.error });

  let connection;
  let inTransaction = false;
  try {
    connection = await db.promise().getConnection();
    await connection.beginTransaction();
    inTransaction = true;
    const fail = async (status, error) => {
      await connection.rollback();
      inTransaction = false;
      return res.status(status).json({ error });
    };

    const [entries] = await connection.query(ENTRY_SQL, [proposal.entryId]);
    const entry = entries[0];
    if (!entry || Number(entry.teacher_id) !== Number(req.teacher.id)) {
      return fail(403, "You can only ask to move your own classes.");
    }
    if (entry.version_status !== "published" || entry.year_end < localDate()) {
      return fail(409, "Only a class of a published timetable of the current academic year can be moved.");
    }
    const sameRoom = proposal.roomId === null || Number(proposal.roomId) === Number(entry.room_id);
    if (proposal.day === entry.day_of_week && proposal.start === entry.start_time && proposal.end === entry.end_time && sameRoom) {
      return fail(400, "The new day, time or room must differ from the current one.");
    }
    const [pending] = await connection.query(
      "SELECT id FROM timetable_change_requests WHERE timetable_entry_id = ? AND status = 'pending' LIMIT 1",
      [entry.id]
    );
    if (pending.length) return fail(409, "This class already has a request waiting for the administrator.");

    // The move is checked now, so a request that cannot be approved is not sent.
    const values = await movedValues(connection, entry, proposal);
    const problem = await checkMove(connection, entry, values);
    if (problem) return fail(problem.status, `This move is not possible: ${problem.error}`);

    const [result] = await connection.query(
      `INSERT INTO timetable_change_requests
        (timetable_entry_id, version_id, requested_by, teacher_id, current_day, current_start_time, current_end_time,
         current_room_id, current_room, requested_day, requested_start_time, requested_end_time, requested_room_id, reason, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [entry.id, entry.version_id, req.user.id, req.teacher.id, entry.day_of_week, entry.start_time, entry.end_time,
        entry.room_id, entry.room, proposal.day, proposal.start, proposal.end, proposal.roomId, proposal.reason]
    );
    await connection.commit();
    inTransaction = false;

    writeAuditLog(req, {
      action: "TIMETABLE_CHANGE_REQUESTED",
      entityType: "timetable_change_request",
      entityId: result.insertId,
      newValues: { timetable_entry_id: entry.id, from: describe(entry.day_of_week, entry.start_time, entry.end_time, entry.room), to: describe(proposal.day, proposal.start, proposal.end, values.room), reason: proposal.reason },
    });
    try {
      await notifyUsersBySql(db.promise(),
        "SELECT id FROM users WHERE role = 'admin' AND status = 'active'", [],
        { title: "Class change request", message: `${req.teacher.name || "A teacher"} asks to move ${entry.course_code || "a class"} from ${describe(entry.day_of_week, entry.start_time, entry.end_time)} to ${describe(proposal.day, proposal.start, proposal.end, values.room)}. Review it in Timetable > Change requests.`, type: "Timetable" });
    } catch (error) {
      console.error("Change request notification error:", error.message);
    }
    res.status(201).json({ success: true, id: result.insertId, status: "Pending" });
  } catch (error) {
    if (inTransaction && connection) await connection.rollback().catch(() => {});
    console.error("Create timetable request failed:", error);
    if (!res.headersSent) res.status(500).json({ error: "Could not send the request." });
  } finally {
    if (connection) connection.release();
  }
}

async function cancelMyRequest(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid request." });
  try {
    const [result] = await db.promise().query(
      "UPDATE timetable_change_requests SET status = 'cancelled' WHERE id = ? AND (teacher_id = ? OR (teacher_id IS NULL AND requested_by = ?)) AND status = 'pending'",
      [id, req.teacher.id, req.user.id]
    );
    if (!result.affectedRows) return res.status(409).json({ error: "Only your own waiting request can be withdrawn." });
    writeAuditLog(req, { action: "TIMETABLE_CHANGE_CANCELLED", entityType: "timetable_change_request", entityId: id, newValues: { status: "Cancelled" } });
    res.json({ success: true, status: "Cancelled" });
  } catch (error) {
    console.error("Cancel timetable request failed:", error);
    res.status(500).json({ error: "Could not withdraw the request." });
  }
}

// ---------- Administrator ----------

async function listRequests(req, res) {
  const status = req.query.status ? String(req.query.status) : null;
  if (status && !["Pending", "Approved", "Rejected", "Cancelled"].includes(status)) {
    return res.status(400).json({ error: "Invalid status." });
  }
  try {
    const [rows] = await db.promise().query(
      `${REQUEST_SELECT} ${status ? "WHERE r.status = ?" : ""}
       ORDER BY (r.status = 'pending') DESC, r.id DESC LIMIT 200`,
      status ? [status.toLowerCase()] : []
    );
    res.json(rows);
  } catch (error) {
    console.error("List change requests failed:", error);
    res.status(500).json({ error: "Could not load class change requests." });
  }
}

async function approveRequest(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid request." });
  const note = String((req.body || {}).review_note || "").trim().slice(0, 500) || null;

  let connection;
  let locked = false;
  let inTransaction = false;
  try {
    connection = await db.promise().getConnection();
    await acquireTimetableWriteLock(connection);
    locked = true;
    await connection.beginTransaction();
    inTransaction = true;
    const fail = async (status, error) => {
      await connection.rollback();
      inTransaction = false;
      return res.status(status).json({ error });
    };

    const [requests] = await connection.query("SELECT * FROM timetable_change_requests WHERE id = ? FOR UPDATE", [id]);
    const request = requests[0];
    if (!request) return fail(404, "Request not found.");
    if (request.status !== "pending") return fail(409, `This request is already ${request.status}.`);
    if (!request.timetable_entry_id) return fail(409, "The class no longer exists. Reject this request.");

    const [entries] = await connection.query(`${ENTRY_SQL} FOR UPDATE`, [request.timetable_entry_id]);
    const entry = entries[0];
    if (!entry || entry.version_status !== "published" ||
        (request.version_id !== null && Number(entry.version_id) !== Number(request.version_id))) {
      return fail(409, "The timetable of this class has changed since the request. Reject it; the teacher can ask again.");
    }
    if (request.current_day !== null &&
        (entry.day_of_week !== request.current_day || entry.start_time !== hhmm(request.current_start_time) || entry.end_time !== hhmm(request.current_end_time))) {
      return fail(409, "This class has already been moved. Reject the request; the teacher can ask again.");
    }

    const proposal = {
      day: request.requested_day,
      start: hhmm(request.requested_start_time),
      end: hhmm(request.requested_end_time),
      roomId: request.requested_room_id === null ? null : Number(request.requested_room_id),
    };
    if (!proposal.day || !proposal.start || !proposal.end) return fail(409, "This request has no new day and time. Reject it.");
    const values = await movedValues(connection, entry, proposal);
    const problem = await checkMove(connection, entry, values);
    if (problem) return fail(problem.status, `The move cannot be approved now: ${problem.error}`);

    await connection.query(
      "UPDATE timetable_entries SET day_of_week = ?, start_time = ?, end_time = ?, room_id = ?, room = ? WHERE id = ?",
      [values.day, values.start, values.end, values.roomId, values.room, entry.id]
    );
    await connection.query(
      "UPDATE timetable_change_requests SET status = 'approved', review_note = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?",
      [note, req.user.id, id]
    );
    await connection.commit();
    inTransaction = false;

    const from = describe(entry.day_of_week, entry.start_time, entry.end_time, entry.room);
    const to = describe(values.day, values.start, values.end, values.room);
    writeAuditLog(req, {
      action: "TIMETABLE_CHANGE_APPROVED",
      entityType: "timetable",
      entityId: entry.id,
      oldValues: { day_of_week: entry.day_of_week, start_time: entry.start_time, end_time: entry.end_time, room_id: entry.room_id, room: entry.room },
      newValues: { day_of_week: values.day, start_time: values.start, end_time: values.end, room_id: values.roomId, room: values.room, request_id: id },
    });

    const course = entry.course_code ? `${entry.course_code} ${entry.course_name || ""}`.trim() : "Your class";
    let students = 0;
    try {
      insertNotification(await teacherUserId(connection, entry.teacher_id), {
        title: "Class change approved",
        message: `${course} moves from ${from} to ${to}.${note ? ` Note: ${note}` : ""}`,
        type: "Timetable",
      });
      students = await notifyUsersBySql(db.promise(),
        `SELECT u.id FROM users u
         INNER JOIN course_selections cs ON cs.student_id = u.student_id
         WHERE u.role = 'student' AND u.status = 'active'
           AND cs.course_id = ? AND cs.academic_year_id = ? AND cs.semester_id = ? AND LOWER(cs.selection_status) = 'selected'
           AND EXISTS (SELECT 1 FROM student_enrollments se
                       WHERE se.student_id = u.student_id AND se.academic_year_id = cs.academic_year_id
                         AND se.semester_id = cs.semester_id AND LOWER(se.status) = 'active'
                         AND (? IS NULL OR se.section_id = ?))`,
        [entry.course_id, entry.academic_year_id, entry.semester_id, entry.section_id, entry.section_id],
        { title: "Class moved", message: `${course} moves from ${from} to ${to}. Your timetable is updated.`, type: "Timetable" });
    } catch (error) {
      console.error("Change approval notification error:", error.message);
    }
    res.json({ success: true, status: "Approved", from, to, notified_students: students });
  } catch (error) {
    if (inTransaction && connection) await connection.rollback().catch(() => {});
    console.error("Approve timetable request failed:", error);
    if (!res.headersSent) {
      const busy = error.code === "TIMETABLE_LOCK_TIMEOUT";
      res.status(busy ? 409 : 500).json({ error: busy ? error.message : "Could not approve the request." });
    }
  } finally {
    if (connection) {
      if (locked) await releaseTimetableWriteLock(connection).catch(() => {});
      connection.release();
    }
  }
}

async function teacherUserId(q, teacherId) {
  const [rows] = await q.query("SELECT user_id FROM teachers WHERE id = ? LIMIT 1", [teacherId]);
  return rows.length ? rows[0].user_id : null;
}

async function rejectRequest(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid request." });
  const note = String((req.body || {}).review_note || "").trim();
  if (note.length < 5 || note.length > 500) return res.status(400).json({ error: "Give the teacher a reason of 5 to 500 characters." });
  try {
    const q = db.promise();
    const [result] = await q.query(
      "UPDATE timetable_change_requests SET status = 'rejected', review_note = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ? AND status = 'pending'",
      [note, req.user.id, id]
    );
    if (!result.affectedRows) {
      const [rows] = await q.query("SELECT status FROM timetable_change_requests WHERE id = ?", [id]);
      return res.status(rows.length ? 409 : 404).json({ error: rows.length ? `This request is already ${rows[0].status}.` : "Request not found." });
    }
    const [rows] = await q.query(`${REQUEST_SELECT} WHERE r.id = ?`, [id]);
    const r = rows[0];
    writeAuditLog(req, { action: "TIMETABLE_CHANGE_REJECTED", entityType: "timetable_change_request", entityId: id, newValues: { status: "Rejected", review_note: note } });
    insertNotification(await teacherUserId(q, r.teacher_id), {
      title: "Class change not approved",
      message: `Your request to move ${r.course_code || "a class"} to ${describe(r.proposed_day, r.proposed_start, r.proposed_end)} was not approved: ${note}`,
      type: "Timetable",
    });
    res.json({ success: true, status: "Rejected" });
  } catch (error) {
    console.error("Reject timetable request failed:", error);
    res.status(500).json({ error: "Could not reject the request." });
  }
}

module.exports = {
  parseProposal,
  listMyRequests,
  createMyRequest,
  cancelMyRequest,
  listRequests,
  approveRequest,
  rejectRequest,
};
