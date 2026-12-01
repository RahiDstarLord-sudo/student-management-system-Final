// College holiday calendar (migration 033). A holiday covers every date from start_date to
// end_date, both included, for the whole college. Classes are not held on a holiday: teachers do
// not take attendance, today's classes are empty, and no examination paper is set.

const HOLIDAY_COLUMNS = `id, title, holiday_type,
       DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
       DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date, notes`;

// Before migration 033 the table does not exist: the calendar is then empty, so dashboards and
// attendance keep working until the migration runs.
const missingTable = (error) => error && error.code === "ER_NO_SUCH_TABLE";

// The holiday on one date (YYYY-MM-DD), or null. q is a promise pool or connection.
async function findHolidayOn(q, date) {
  let rows;
  try {
    [rows] = await q.query(
    `SELECT ${HOLIDAY_COLUMNS} FROM academic_holidays
     WHERE start_date <= ? AND end_date >= ?
     ORDER BY start_date ASC, id ASC LIMIT 1`,
    [date, date]
  );
  } catch (error) {
    if (missingTable(error)) return null;
    throw error;
  }
  return rows && rows.length ? rows[0] : null;
}

// Holidays that touch the range from..to (both YYYY-MM-DD), earliest first.
async function holidaysBetween(q, from, to, limit = 100) {
  let rows;
  try {
    [rows] = await q.query(
    `SELECT ${HOLIDAY_COLUMNS} FROM academic_holidays
     WHERE end_date >= ? AND start_date <= ?
     ORDER BY start_date ASC, id ASC LIMIT ?`,
    [from, to, limit]
  );
  } catch (error) {
    if (missingTable(error)) return [];
    throw error;
  }
  return rows || [];
}

function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function holidayDays(holiday) {
  return Math.round((Date.parse(`${holiday.end_date}T00:00:00Z`) - Date.parse(`${holiday.start_date}T00:00:00Z`)) / 86400000) + 1;
}

module.exports = { findHolidayOn, holidaysBetween, addDays, holidayDays, HOLIDAY_COLUMNS };
