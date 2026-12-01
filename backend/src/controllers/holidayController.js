const db = require("../config/db");
const { isRealDate, localDate } = require("../utils/dateUtils");
const { writeAuditLog } = require("../utils/auditLogger");
const { HOLIDAY_COLUMNS, addDays, holidaysBetween } = require("../utils/holidayCalendar");
const { notifyHolidayChange } = require("../utils/timetableNotify");

const HOLIDAY_TYPES = ["Public holiday", "College holiday", "Semester break", "Other"];
const MAX_HOLIDAY_DAYS = 120;

function validateHoliday(body) {
  const title = String(body.title || "").trim();
  const holidayType = String(body.holiday_type || "Public holiday").trim();
  const startDate = String(body.start_date || "").trim();
  const endDate = String(body.end_date || body.start_date || "").trim();
  const notes = String(body.notes || "").trim();

  if (!title || title.length > 150) return { error: "Enter a holiday name of up to 150 characters." };
  if (!HOLIDAY_TYPES.includes(holidayType)) return { error: `Holiday type must be one of: ${HOLIDAY_TYPES.join(", ")}.` };
  if (!isRealDate(startDate) || !isRealDate(endDate)) return { error: "Enter real first and last dates." };
  if (endDate < startDate) return { error: "The last day cannot be before the first day." };
  const days = Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000) + 1;
  if (days > MAX_HOLIDAY_DAYS) return { error: `A holiday can last at most ${MAX_HOLIDAY_DAYS} days.` };
  if (notes.length > 500) return { error: "Notes can be up to 500 characters." };

  return { title, holidayType, startDate, endDate, notes: notes || null, days };
}

// Attendance already taken inside a holiday is kept; the answer says how many class sessions
// it covers so the administrator can review them in Attendance Reports.
async function attendanceInside(q, startDate, endDate) {
  const [rows] = await q.query(
    "SELECT COUNT(*) AS n FROM attendance_sessions WHERE attendance_date BETWEEN ? AND ?",
    [startDate, endDate]
  );
  return Number(rows[0] && rows[0].n) || 0;
}

async function findDuplicate(q, v, excludeId = null) {
  const [rows] = await q.query(
    `SELECT id FROM academic_holidays
     WHERE start_date = ? AND end_date = ? AND LOWER(TRIM(title)) = LOWER(?)${excludeId ? " AND id <> ?" : ""}
     LIMIT 1`,
    excludeId ? [v.startDate, v.endDate, v.title, excludeId] : [v.startDate, v.endDate, v.title]
  );
  return rows.length > 0;
}

// Administrator: every holiday, optionally one calendar year (?year=2026).
async function listHolidays(req, res) {
  const year = req.query.year === undefined || req.query.year === "" ? null : Number(req.query.year);
  if (year !== null && (!Number.isInteger(year) || year < 2000 || year > 2100)) {
    return res.status(400).json({ error: "Invalid year." });
  }
  try {
    const where = year === null ? "" : "WHERE end_date >= ? AND start_date <= ?";
    const params = year === null ? [] : [`${year}-01-01`, `${year}-12-31`];
    const [rows] = await db.promise().query(
      `SELECT ${HOLIDAY_COLUMNS} FROM academic_holidays ${where} ORDER BY start_date ASC, id ASC`,
      params
    );
    res.json(rows);
  } catch (error) {
    console.error("List holidays failed:", error);
    res.status(500).json({ error: "Could not load the holiday calendar." });
  }
}

async function createHoliday(req, res) {
  const v = validateHoliday(req.body || {});
  if (v.error) return res.status(400).json({ error: v.error });
  const q = db.promise();
  try {
    if (await findDuplicate(q, v)) {
      return res.status(409).json({ error: "This holiday is already in the calendar." });
    }
    const [result] = await q.query(
      `INSERT INTO academic_holidays (title, holiday_type, start_date, end_date, notes, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [v.title, v.holidayType, v.startDate, v.endDate, v.notes, req.user.id, req.user.id]
    );
    const recordedAttendance = await attendanceInside(q, v.startDate, v.endDate);
    writeAuditLog(req, {
      action: "HOLIDAY_CREATED",
      entityType: "academic_holiday",
      entityId: result.insertId,
      newValues: { title: v.title, holiday_type: v.holidayType, start_date: v.startDate, end_date: v.endDate, notes: v.notes },
    });
    const holiday = { id: result.insertId, title: v.title, holiday_type: v.holidayType, start_date: v.startDate, end_date: v.endDate, notes: v.notes };
    const notified = await notifyHolidayChange("added", holiday, localDate());
    res.status(201).json({
      success: true,
      holiday,
      days: v.days,
      recorded_attendance_sessions: recordedAttendance,
      notified,
    });
  } catch (error) {
    console.error("Create holiday failed:", error);
    res.status(500).json({ error: "Could not save the holiday." });
  }
}

async function updateHoliday(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid holiday." });
  const v = validateHoliday(req.body || {});
  if (v.error) return res.status(400).json({ error: v.error });
  const q = db.promise();
  try {
    const [rows] = await q.query(`SELECT ${HOLIDAY_COLUMNS} FROM academic_holidays WHERE id = ? LIMIT 1`, [id]);
    if (!rows.length) return res.status(404).json({ error: "Holiday not found." });
    if (await findDuplicate(q, v, id)) {
      return res.status(409).json({ error: "This holiday is already in the calendar." });
    }
    await q.query(
      `UPDATE academic_holidays SET title = ?, holiday_type = ?, start_date = ?, end_date = ?, notes = ?, updated_by = ?
       WHERE id = ?`,
      [v.title, v.holidayType, v.startDate, v.endDate, v.notes, req.user.id, id]
    );
    const recordedAttendance = await attendanceInside(q, v.startDate, v.endDate);
    writeAuditLog(req, {
      action: "HOLIDAY_UPDATED",
      entityType: "academic_holiday",
      entityId: id,
      oldValues: rows[0],
      newValues: { title: v.title, holiday_type: v.holidayType, start_date: v.startDate, end_date: v.endDate, notes: v.notes },
    });
    const holiday = { id, title: v.title, holiday_type: v.holidayType, start_date: v.startDate, end_date: v.endDate, notes: v.notes };
    // A change of name, type or dates is announced (to the new dates, or the old ones if the
    // holiday moved into the past); a change of notes alone is not.
    const before = rows[0];
    const announced = before.title !== v.title || before.holiday_type !== v.holidayType ||
      before.start_date !== v.startDate || before.end_date !== v.endDate;
    const today = localDate();
    const notified = !announced ? 0
      : v.endDate >= today ? await notifyHolidayChange("changed", holiday, today)
      : await notifyHolidayChange("removed", before, today);
    res.json({
      success: true,
      holiday,
      days: v.days,
      recorded_attendance_sessions: recordedAttendance,
      notified,
    });
  } catch (error) {
    console.error("Update holiday failed:", error);
    res.status(500).json({ error: "Could not update the holiday." });
  }
}

async function deleteHoliday(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid holiday." });
  const q = db.promise();
  try {
    const [rows] = await q.query(`SELECT ${HOLIDAY_COLUMNS} FROM academic_holidays WHERE id = ? LIMIT 1`, [id]);
    if (!rows.length) return res.status(404).json({ error: "Holiday not found." });
    await q.query("DELETE FROM academic_holidays WHERE id = ?", [id]);
    writeAuditLog(req, {
      action: "HOLIDAY_DELETED",
      entityType: "academic_holiday",
      entityId: id,
      oldValues: rows[0],
    });
    const notified = await notifyHolidayChange("removed", rows[0], localDate());
    res.json({ success: true, notified });
  } catch (error) {
    console.error("Delete holiday failed:", error);
    res.status(500).json({ error: "Could not remove the holiday." });
  }
}

// Any signed-in user: holidays of the last 14 days (the days a teacher may still record
// attendance for) and the next 180 days.
async function listUpcomingHolidays(req, res) {
  const today = localDate();
  try {
    const rows = await holidaysBetween(db.promise(), addDays(today, -14), addDays(today, 180), 40);
    res.set("Cache-Control", "private, no-store");
    res.json({ today, holidays: rows });
  } catch (error) {
    console.error("Upcoming holidays failed:", error);
    res.status(500).json({ error: "Could not load the holiday calendar." });
  }
}

module.exports = {
  HOLIDAY_TYPES,
  validateHoliday,
  listHolidays,
  createHoliday,
  updateHoliday,
  deleteHoliday,
  listUpcomingHolidays,
};
