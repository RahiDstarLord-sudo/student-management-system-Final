// Teacher workload limit (migration 033). A teacher's weekly teaching load is the sum of the
// lengths of their classes in one week. It counts the classes of the timetable being edited and
// of every other published timetable (another department, year or semester), as the resource
// overlap rule does; legacy unversioned entries are not counted. A class counts only in the weeks
// it runs: inside its effective dates, and always inside its timetable's academic year. So a
// class that ends in March and its replacement from April, or last year's timetable and this
// year's, are never added together.

const DEFAULT_SETTING_KEY = "timetable.teacher_max_weekly_hours";
const FALLBACK_DEFAULT_HOURS = 20;
const MIN_LIMIT = 1;
const MAX_LIMIT = 60;

const round1 = (n) => Math.round(Number(n || 0) * 10) / 10;

function hoursBetween(start, end) {
  const toMinutes = (t) => {
    const [h, m] = String(t).slice(0, 5).split(":").map(Number);
    return h * 60 + m;
  };
  return Math.max(0, toMinutes(end) - toMinutes(start)) / 60;
}

// A valid limit in hours (1-60, half hours) or an error.
function parseLimit(value, { allowEmpty }) {
  if (value === null || value === undefined || value === "") {
    return allowEmpty ? { value: null } : { error: `Enter a limit from ${MIN_LIMIT} to ${MAX_LIMIT} hours.` };
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < MIN_LIMIT || n > MAX_LIMIT || Math.round(n * 2) !== n * 2) {
    return { error: `Enter a limit from ${MIN_LIMIT} to ${MAX_LIMIT} hours, in half hours.` };
  }
  return { value: n };
}

async function collegeDefaultHours(q) {
  const [rows] = await q.query(
    "SELECT setting_value FROM system_settings WHERE setting_key = ? LIMIT 1",
    [DEFAULT_SETTING_KEY]
  );
  const parsed = rows && rows.length ? parseLimit(rows[0].setting_value, { allowEmpty: false }) : null;
  return parsed && parsed.value !== undefined && !parsed.error ? parsed.value : FALLBACK_DEFAULT_HOURS;
}

// Highest weekly load among the given classes. Each class is { hours, from, until } with
// YYYY-MM-DD dates or null (open). The load can only rise where a class starts, so the start
// dates (and "always", for classes without one) are the only dates to check. With `within`,
// only dates inside that class's own period are checked.
function maxWeeklyLoad(classes, within = null) {
  const active = (c, day) => (c.from === null || c.from <= day) && (c.until === null || c.until >= day);
  const inWithin = (day) => !within || ((within.from === null || within.from <= day) && (within.until === null || within.until >= day));
  const points = new Set();
  for (const c of classes) {
    points.add(c.from === null ? "0000-01-01" : c.from);
  }
  if (within) points.add(within.from === null ? "0000-01-01" : within.from);
  let best = 0;
  for (const day of points) {
    if (!inWithin(day)) continue;
    const total = classes.reduce((sum, c) => sum + (active(c, day) ? c.hours : 0), 0);
    if (total > best) best = total;
  }
  return round1(best);
}

// A class runs inside its timetable's academic year: one without dates runs the whole year.
const ENTRY_SELECT = `
  SELECT tt.id, tt.version_id, tt.teacher_id, TIME_FORMAT(tt.start_time, '%H:%i') AS start_time,
         TIME_FORMAT(tt.end_time, '%H:%i') AS end_time,
         DATE_FORMAT(GREATEST(COALESCE(tt.effective_from, ay.start_date), ay.start_date), '%Y-%m-%d') AS effective_from,
         DATE_FORMAT(LEAST(COALESCE(tt.effective_until, ay.end_date), ay.end_date), '%Y-%m-%d') AS effective_until,
         (tt.version_id = cur.id) AS in_version
  FROM timetable_entries tt
  INNER JOIN timetable_versions tv ON tv.id = tt.version_id
  INNER JOIN academic_years ay ON ay.id = tv.academic_year_id
  INNER JOIN timetable_versions cur ON cur.id = ?
  WHERE (tt.version_id = cur.id
         OR (tv.status = 'published'
             AND NOT (tv.department_id = cur.department_id AND tv.academic_year_id = cur.academic_year_id
                      AND tv.semester_id = cur.semester_id)))`;

const toClass = (row) => ({
  id: row.id,
  hours: hoursBetween(row.start_time, row.end_time),
  from: row.effective_from || null,
  until: row.effective_until || null,
  inVersion: Number(row.in_version) === 1,
});

// Before migration 033 there is no max_weekly_hours column and no setting: no limit is applied,
// so timetable entries can still be saved until the migration runs.
const beforeMigration = (error) => error && (error.code === "ER_BAD_FIELD_ERROR" || error.code === "ER_NO_SUCH_TABLE");

async function teacherLimit(q, teacherId) {
  let rows;
  try {
    [rows] = await q.query(
      "SELECT id, name, max_weekly_hours FROM teachers WHERE id = ? LIMIT 1",
      [teacherId]
    );
  } catch (error) {
    if (beforeMigration(error)) return null;
    throw error;
  }
  if (!rows || !rows.length) return null;
  const own = rows[0].max_weekly_hours == null ? null : Number(rows[0].max_weekly_hours);
  const limit = own !== null ? own : await collegeDefaultHours(q);
  return { name: rows[0].name, limit, own };
}

// Entry create or update: refuse a class that takes the teacher above their weekly limit during
// its period. An edit that does not raise the load (for example a class made shorter while the
// teacher is already above a lowered limit) is allowed. `previous` is the stored entry on update.
async function findWorkloadConflict(q, values, excludeId = null, previous = null) {
  if (values.versionId === null || values.versionId === undefined) return null;
  if (values.teacherId === null || values.teacherId === undefined) return null;

  const teacher = await teacherLimit(q, values.teacherId);
  if (!teacher || !teacher.limit) return null;

  const [rows] = await q.query(
    `${ENTRY_SELECT} AND tt.teacher_id = ?${excludeId ? " AND tt.id <> ?" : ""}`,
    excludeId ? [values.versionId, values.teacherId, excludeId] : [values.versionId, values.teacherId]
  );
  const others = rows.map(toClass);
  // A DATE column read by mysql2 is a Date at local midnight, so it is formatted in local time.
  const pad = (n) => String(n).padStart(2, "0");
  const dateText = (d) => {
    if (d === null || d === undefined || d === "") return null;
    if (d instanceof Date) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    return String(d).slice(0, 10);
  };
  const [years] = await q.query(
    `SELECT DATE_FORMAT(ay.start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(ay.end_date, '%Y-%m-%d') AS end_date
     FROM timetable_versions tv INNER JOIN academic_years ay ON ay.id = tv.academic_year_id WHERE tv.id = ? LIMIT 1`,
    [values.versionId]
  );
  const year = years && years[0] ? years[0] : { start_date: null, end_date: null };
  const within = (from, until) => ({
    from: from || year.start_date || null,
    until: until || year.end_date || null,
  });
  const candidate = {
    hours: hoursBetween(values.start, values.end),
    ...within(dateText(values.effectiveFrom), dateText(values.effectiveUntil)),
  };
  const newLoad = maxWeeklyLoad([...others, candidate], candidate);
  if (newLoad <= teacher.limit) return null;

  if (previous && previous.teacher_id !== null && Number(previous.teacher_id) === Number(values.teacherId)) {
    const old = {
      hours: hoursBetween(String(previous.start_time).slice(0, 5), String(previous.end_time).slice(0, 5)),
      ...within(dateText(previous.effective_from), dateText(previous.effective_until)),
    };
    if (newLoad <= maxWeeklyLoad([...others, old], candidate)) return null;
  }

  return {
    type: "teacher_workload",
    error: `This class gives ${teacher.name} ${newLoad} teaching hours a week; the limit is ${round1(teacher.limit)} hours.`,
    hours: newLoad,
    limit: round1(teacher.limit),
  };
}

// Load of every teacher who has a class in the version: hours in this version, in other
// published timetables, and the highest combined weekly load.
async function versionWorkload(q, versionId) {
  const [rows] = await q.query(
    `${ENTRY_SELECT} AND tt.teacher_id IN (SELECT DISTINCT teacher_id FROM timetable_entries WHERE version_id = ? AND teacher_id IS NOT NULL)`,
    [versionId, versionId]
  );
  const byTeacher = new Map();
  for (const row of rows) {
    const key = Number(row.teacher_id);
    if (!byTeacher.has(key)) byTeacher.set(key, []);
    byTeacher.get(key).push(toClass(row));
  }
  const defaultHours = await collegeDefaultHours(q);
  const result = [];
  if (byTeacher.size) {
    const [teachers] = await q.query(
      "SELECT id, teacher_id, name, max_weekly_hours FROM teachers WHERE id IN (?)",
      [Array.from(byTeacher.keys())]
    );
    for (const t of teachers) {
      const classes = byTeacher.get(Number(t.id)) || [];
      const own = t.max_weekly_hours == null ? null : Number(t.max_weekly_hours);
      const limit = own !== null ? own : defaultHours;
      // Only weeks in which this version's classes run matter for this version.
      const inVersion = classes.filter((c) => c.inVersion);
      const load = inVersion.reduce((best, c) => Math.max(best, maxWeeklyLoad(classes, c)), 0);
      result.push({
        teacher_id: Number(t.id),
        teacher_code: t.teacher_id,
        name: t.name,
        version_hours: maxWeeklyLoad(inVersion),
        other_hours: round1(Math.max(0, load - maxWeeklyLoad(inVersion))),
        weekly_hours: load,
        limit: round1(limit),
        own_limit: own === null ? null : round1(own),
        over_limit: load > limit,
      });
    }
  }
  result.sort((a, b) => b.weekly_hours - a.weekly_hours || String(a.name).localeCompare(String(b.name)));
  return { default_hours: round1(defaultHours), teachers: result };
}

// Publish: every teacher of the version must stay within the limit.
async function findWorkloadPublishConflicts(q, versionId) {
  let teachers;
  try {
    ({ teachers } = await versionWorkload(q, versionId));
  } catch (error) {
    if (beforeMigration(error)) return [];
    throw error;
  }
  if (!teachers.some((t) => t.over_limit)) return [];
  const [entries] = await q.query(
    "SELECT id, teacher_id FROM timetable_entries WHERE version_id = ? AND teacher_id IS NOT NULL ORDER BY id",
    [versionId]
  );
  return teachers.filter((t) => t.over_limit).map((t) => {
    const first = entries.find((e) => Number(e.teacher_id) === t.teacher_id);
    return {
      entry_id: first ? first.id : null,
      teacher_id: t.teacher_id,
      teacher_name: t.name,
      conflict_type: "teacher_workload",
      hours: t.weekly_hours,
      limit: t.limit,
      error: `${t.name} would teach ${t.weekly_hours} hours a week; the limit is ${t.limit} hours.`,
    };
  });
}

module.exports = {
  DEFAULT_SETTING_KEY,
  FALLBACK_DEFAULT_HOURS,
  hoursBetween,
  parseLimit,
  maxWeeklyLoad,
  collegeDefaultHours,
  findWorkloadConflict,
  versionWorkload,
  findWorkloadPublishConflicts,
};
