const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { ROUTINE_RULES, generateRoutine, toMin } = require("../utils/routineGenerator");
const { validateEntryAssignment, findPublishedResourceConflict } = require("../utils/timetableRules");
const { findWorkloadConflict, collegeDefaultHours } = require("../utils/teacherWorkload");
const {
  validateRoomAndSection,
  findTimetableConflict,
  findTeacherAvailabilityConflict,
  acquireTimetableWriteLock,
  releaseTimetableWriteLock,
} = require("./timetableController");

// POST /api/timetable/generate { department_id, academic_year_id, semester_id }
// Builds a class routine for one department, year and semester into a new Draft (Block BO).
// After the classes are written, each one is checked again with the same rules as a manual
// entry; a class that fails is taken out and listed, so the Draft never holds a class that
// could not have been added by hand.
async function generateRoutineDraft(req, res) {
  const departmentId = Number((req.body || {}).department_id);
  const academicYearId = Number((req.body || {}).academic_year_id);
  const semesterId = Number((req.body || {}).semester_id);
  if (![departmentId, academicYearId, semesterId].every((n) => Number.isInteger(n) && n > 0)) {
    return res.status(400).json({ error: "Choose the department, academic year and semester." });
  }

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

    const [[dept]] = await connection.query("SELECT id, department_name FROM departments WHERE id = ? AND status = 'Active'", [departmentId]);
    const [[year]] = await connection.query(
      `SELECT id, year_name, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date
       FROM academic_years WHERE id = ?`, [academicYearId]);
    const [[semester]] = await connection.query(
      "SELECT id, semester_name FROM semesters WHERE id = ? AND department_id = ? AND status = 'Active'", [semesterId, departmentId]);
    if (!dept || !year || !semester) {
      return fail(400, "Selected department, academic year or semester is invalid. Semester must belong to the selected department.");
    }

    const [courses] = await connection.query(
      "SELECT id, course_code, course_name, credits FROM courses WHERE department_id = ? AND semester_id = ? ORDER BY course_code",
      [departmentId, semesterId]);
    if (!courses.length) return fail(409, "This semester has no courses to schedule.");

    const [sections] = await connection.query(
      `SELECT s.id, s.section_code, s.capacity,
              (SELECT COUNT(*) FROM student_enrollments se WHERE se.section_id = s.id AND LOWER(se.status) = 'active') AS enrolled
       FROM sections s
       INNER JOIN batches b ON b.id = s.batch_id
       INNER JOIN programs p ON p.id = b.program_id
       WHERE s.semester_id = ? AND b.academic_year_id = ? AND p.department_id = ? AND LOWER(s.status) = 'active'
       ORDER BY s.section_code`,
      [semesterId, academicYearId, departmentId]);

    const [assignments] = await connection.query(
      `SELECT tc.id, tc.teacher_id, tc.course_id, tc.section_id, t.name, t.max_weekly_hours
       FROM teacher_courses tc
       INNER JOIN teachers t ON t.id = tc.teacher_id
       WHERE tc.course_id IN (?) AND tc.status = 'Active' AND t.status = 'Active' AND t.registration_status = 'approved'
         AND (tc.academic_year_id IS NULL OR tc.academic_year_id = ?)
         AND (tc.semester_id IS NULL OR tc.semester_id = ?)
       ORDER BY tc.academic_year_id IS NULL, tc.id`,
      [courses.map((c) => c.id), academicYearId, semesterId]);

    const [rooms] = await connection.query(
      "SELECT id, room_code, room_type, capacity FROM rooms WHERE LOWER(status) = 'active' AND room_type IN ('classroom', 'laboratory') ORDER BY room_code");
    if (!rooms.length) return fail(409, "There are no active rooms. Add rooms in Academic Structure first.");

    // Classes of other published timetables that run in the same academic year.
    const [others] = await connection.query(
      `SELECT tt.teacher_id, tt.room_id, tt.room, tt.day_of_week,
              TIME_FORMAT(tt.start_time, '%H:%i') AS start_time, TIME_FORMAT(tt.end_time, '%H:%i') AS end_time
       FROM timetable_entries tt
       INNER JOIN timetable_versions tv ON tv.id = tt.version_id AND tv.status = 'published'
       INNER JOIN academic_years bay ON bay.id = tv.academic_year_id
       WHERE NOT (tv.department_id = ? AND tv.academic_year_id = ? AND tv.semester_id = ?)
         AND COALESCE(tt.effective_from, bay.start_date) <= ? AND COALESCE(tt.effective_until, bay.end_date) >= ?`,
      [departmentId, academicYearId, semesterId, year.end_date, year.start_date]);
    const busy = { teacher: new Map(), room: new Map(), roomText: new Map() };
    const otherHours = new Map();
    const add = (map, key, slot) => { if (!map.has(key)) map.set(key, []); map.get(key).push(slot); };
    for (const o of others) {
      const slot = { day: o.day_of_week, start: toMin(o.start_time), end: toMin(o.end_time) };
      if (o.teacher_id) {
        add(busy.teacher, Number(o.teacher_id), slot);
        otherHours.set(Number(o.teacher_id), (otherHours.get(Number(o.teacher_id)) || 0) + (slot.end - slot.start) / 60);
      }
      if (o.room_id) add(busy.room, Number(o.room_id), slot);
      if (o.room) add(busy.roomText, String(o.room).trim().toLowerCase(), slot);
    }

    const teacherIds = Array.from(new Set(assignments.map((a) => Number(a.teacher_id))));
    const availability = new Map();
    if (teacherIds.length) {
      const [rows] = await connection.query(
        `SELECT teacher_id, day_of_week, TIME_FORMAT(start_time, '%H:%i') AS start_time, TIME_FORMAT(end_time, '%H:%i') AS end_time, availability_type
         FROM teacher_availability
         WHERE teacher_id IN (?) AND (effective_until IS NULL OR effective_until >= ?) AND (effective_from IS NULL OR effective_from <= ?)`,
        [teacherIds, year.start_date, year.end_date]);
      for (const r of rows) add(availability, Number(r.teacher_id), { day: r.day_of_week, start: toMin(r.start_time), end: toMin(r.end_time), type: r.availability_type });
    }
    const defaultHours = await collegeDefaultHours(connection);

    const teacherFor = (courseId, sectionId) => {
      const list = assignments.filter((a) => Number(a.course_id) === Number(courseId));
      const match = list.find((a) => sectionId !== null && a.section_id !== null && Number(a.section_id) === Number(sectionId)) ||
        list.find((a) => a.section_id === null);
      if (!match) return null;
      const own = match.max_weekly_hours == null ? null : Number(match.max_weekly_hours);
      return { id: Number(match.teacher_id), name: match.name, assignmentId: match.id, limit: own !== null ? own : defaultHours, load: otherHours.get(Number(match.teacher_id)) || 0 };
    };
    const units = [];
    for (const course of courses) {
      if (sections.length) {
        for (const section of sections) {
          units.push({ key: `${course.id}:${section.id}`, course, sectionId: Number(section.id), sectionCode: section.section_code, enrolled: Number(section.enrolled || 0), teacher: teacherFor(course.id, Number(section.id)) });
        }
      } else {
        units.push({ key: `${course.id}:none`, course, sectionId: null, sectionCode: null, enrolled: 0, teacher: teacherFor(course.id, null) });
      }
    }

    const { placed, unplaced } = generateRoutine({ units, rooms, busy, availability });

    const [numberRows] = await connection.query(
      `SELECT COALESCE(MAX(version_number), 0) + 1 AS next_version FROM timetable_versions
       WHERE department_id = ? AND academic_year_id = ? AND semester_id = ?`,
      [departmentId, academicYearId, semesterId]);
    const versionNumber = Number(numberRows[0].next_version);
    const title = `${dept.department_name} ${year.year_name} ${semester.semester_name} Auto routine v${versionNumber}`.slice(0, 150);
    const [created] = await connection.query(
      `INSERT INTO timetable_versions (department_id, academic_year_id, semester_id, version_number, title, status, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)`,
      [departmentId, academicYearId, semesterId, versionNumber, title, req.user.id, req.user.id]);
    const versionId = created.insertId;

    let kept = 0;
    for (const p of placed) {
      const values = {
        day: p.day, start: p.start, end: p.end, courseId: p.courseId, teacherId: p.teacherId, versionId,
        roomId: p.roomId, room: p.room, sectionId: p.sectionId, sessionType: p.sessionType,
        semester: semester.semester_name, academicYear: year.year_name, effectiveFrom: null, effectiveUntil: null,
      };
      const [ins] = await connection.query(
        `INSERT INTO timetable_entries
         (day_of_week, start_time, end_time, course_id, teacher_id, room, room_id, section_id, semester, academic_year,
          version_id, session_type, teacher_course_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [p.day, p.start, p.end, p.courseId, p.teacherId, p.room, p.roomId, p.sectionId, semester.semester_name, year.year_name,
          versionId, p.sessionType, p.teacherCourseId]);
      // The same checks as a class added by hand; a class that fails is taken out again.
      const problem =
        (await validateRoomAndSection(connection, values)) ||
        (await validateEntryAssignment(connection, values)) ||
        (await findTimetableConflict(connection, values, ins.insertId)) ||
        (await findPublishedResourceConflict(connection, values)) ||
        (await findTeacherAvailabilityConflict(connection, values)) ||
        (await findWorkloadConflict(connection, values, ins.insertId));
      if (problem) {
        await connection.query("DELETE FROM timetable_entries WHERE id = ?", [ins.insertId]);
        const unit = units.find((u) => u.key === p.unitKey);
        unplaced.push({ course_code: p.courseCode, section_code: unit ? unit.sectionCode : null, teacher: unit && unit.teacher ? unit.teacher.name : null, hours: (toMin(p.end) - toMin(p.start)) / 60, reason: problem.error });
      } else {
        kept += 1;
      }
    }

    await connection.commit();
    inTransaction = false;

    const withoutTeacher = units.filter((u) => !u.teacher).map((u) => `${u.course.course_code}${u.sectionCode ? ` ${u.sectionCode}` : ""}`);
    writeAuditLog(req, {
      action: "TIMETABLE_ROUTINE_GENERATED",
      entityType: "timetable_version",
      entityId: versionId,
      newValues: { department_id: departmentId, academic_year_id: academicYearId, semester_id: semesterId, version_number: versionNumber, placed: kept, unplaced: unplaced.length, rules: ROUTINE_RULES },
    });
    res.status(201).json({
      success: true,
      version: { id: versionId, version_number: versionNumber, title, status: "draft" },
      placed: kept,
      unplaced,
      without_teacher: withoutTeacher,
      rules: ROUTINE_RULES,
    });
  } catch (error) {
    if (inTransaction && connection) await connection.rollback().catch(() => {});
    console.error("Routine generation failed:", error);
    if (!res.headersSent) {
      const busyLock = error.code === "TIMETABLE_LOCK_TIMEOUT";
      res.status(busyLock ? 409 : 500).json({ error: busyLock ? error.message : "Could not build the routine." });
    }
  } finally {
    if (connection) {
      if (locked) await releaseTimetableWriteLock(connection).catch(() => {});
      connection.release();
    }
  }
}

module.exports = { generateRoutineDraft };
