const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const {
  DEFAULT_SETTING_KEY,
  parseLimit,
  collegeDefaultHours,
  versionWorkload,
} = require("../utils/teacherWorkload");

// GET /api/timetable/workload?version_id=: weekly load of each teacher in the version.
async function getVersionWorkload(req, res) {
  const versionId = Number(req.query.version_id);
  if (!Number.isInteger(versionId) || versionId < 1) {
    return res.status(400).json({ error: "Choose a timetable version." });
  }
  try {
    const q = db.promise();
    const [versions] = await q.query("SELECT id FROM timetable_versions WHERE id = ? LIMIT 1", [versionId]);
    if (!versions.length) return res.status(404).json({ error: "Timetable version not found." });
    res.json({ version_id: versionId, ...(await versionWorkload(q, versionId)) });
  } catch (error) {
    console.error("Teacher workload failed:", error);
    res.status(500).json({ error: "Could not load teacher workload." });
  }
}

// PUT /api/timetable/workload/default { hours }: the college default weekly limit.
async function updateDefaultLimit(req, res) {
  const parsed = parseLimit((req.body || {}).hours, { allowEmpty: false });
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    const q = db.promise();
    const before = await collegeDefaultHours(q);
    await q.query(
      `INSERT INTO system_settings (setting_key, setting_value, setting_type, setting_group, description, is_public, updated_by)
       VALUES (?, ?, 'number', 'timetable', 'College default weekly teaching hours for a teacher without a limit of their own', 0, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
      [DEFAULT_SETTING_KEY, String(parsed.value), req.user.id]
    );
    writeAuditLog(req, {
      action: "WORKLOAD_DEFAULT_UPDATED",
      entityType: "system_setting",
      oldValues: { [DEFAULT_SETTING_KEY]: before },
      newValues: { [DEFAULT_SETTING_KEY]: parsed.value },
    });
    res.json({ success: true, default_hours: parsed.value });
  } catch (error) {
    console.error("Workload default update failed:", error);
    res.status(500).json({ error: "Could not save the default limit." });
  }
}

// PUT /api/timetable/workload/teachers/:id { max_weekly_hours }: a teacher's own limit; empty
// returns the teacher to the college default. Existing classes are not changed: a new limit
// applies to the next class added and to the next publish.
async function updateTeacherLimit(req, res) {
  const teacherId = Number(req.params.id);
  if (!Number.isInteger(teacherId) || teacherId < 1) return res.status(400).json({ error: "Invalid teacher." });
  const parsed = parseLimit((req.body || {}).max_weekly_hours, { allowEmpty: true });
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    const q = db.promise();
    const [rows] = await q.query("SELECT id, name, max_weekly_hours FROM teachers WHERE id = ? LIMIT 1", [teacherId]);
    if (!rows.length) return res.status(404).json({ error: "Teacher not found." });
    await q.query("UPDATE teachers SET max_weekly_hours = ? WHERE id = ?", [parsed.value, teacherId]);
    writeAuditLog(req, {
      action: "TEACHER_WORKLOAD_LIMIT_UPDATED",
      entityType: "teacher",
      entityId: teacherId,
      oldValues: { max_weekly_hours: rows[0].max_weekly_hours == null ? null : Number(rows[0].max_weekly_hours) },
      newValues: { max_weekly_hours: parsed.value },
    });
    res.json({ success: true, teacher_id: teacherId, max_weekly_hours: parsed.value });
  } catch (error) {
    console.error("Teacher limit update failed:", error);
    res.status(500).json({ error: "Could not save the teacher's limit." });
  }
}

module.exports = { getVersionWorkload, updateDefaultLimit, updateTeacherLimit };
