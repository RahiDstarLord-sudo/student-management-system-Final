// Timetable rules shared by entry create/update and version publish.

// A versioned entry must schedule a course of the version's department and semester, and a
// teacher who holds an active assignment for that course in the version's academic year and
// semester (and section, when the assignment names one). Legacy entries (no version) are left
// to the earlier rules.
// Dates arrive as YYYY-MM-DD text or as a Date read from a DATE column (local midnight).
function dateText(value) {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return String(value).slice(0, 10);
}

async function validateEntryAssignment(connection, values) {
  values.teacherCourseId = null;
  if (values.versionId === null || values.versionId === undefined) return null;

  const [versions] = await connection.query(
    `SELECT tv.department_id, tv.academic_year_id, tv.semester_id, ay.year_name, s.semester_name,
            DATE_FORMAT(ay.start_date, '%Y-%m-%d') AS year_start, DATE_FORMAT(ay.end_date, '%Y-%m-%d') AS year_end
     FROM timetable_versions tv
     INNER JOIN academic_years ay ON ay.id = tv.academic_year_id
     INNER JOIN semesters s ON s.id = tv.semester_id
     WHERE tv.id = ? LIMIT 1`,
    [values.versionId]
  );
  if (!versions.length) return { status: 404, error: "Timetable version not found." };
  const version = versions[0];

  if (String(version.year_name).trim() !== String(values.academicYear).trim() ||
      String(version.semester_name).trim() !== String(values.semester).trim()) {
    return { status: 400, error: "The timetable entry academic year and semester must match the selected version." };
  }

  const from = dateText(values.effectiveFrom);
  const until = dateText(values.effectiveUntil);
  if ((from && version.year_start && from < version.year_start) ||
      (until && version.year_end && until > version.year_end)) {
    return { status: 400, error: `Effective dates must fall within the academic year (${version.year_start} to ${version.year_end}).` };
  }

  if (values.sectionId !== null && values.sectionId !== undefined) {
    const [sections] = await connection.query(
      `SELECT s.semester_id, b.academic_year_id, p.department_id
       FROM sections s
       INNER JOIN batches b ON b.id = s.batch_id
       INNER JOIN programs p ON p.id = b.program_id
       WHERE s.id = ? LIMIT 1`,
      [values.sectionId]
    );
    if (!sections.length ||
        Number(sections[0].semester_id) !== Number(version.semester_id) ||
        Number(sections[0].academic_year_id) !== Number(version.academic_year_id) ||
        Number(sections[0].department_id) !== Number(version.department_id)) {
      return { status: 400, error: "Selected section does not belong to this timetable version academic structure." };
    }
  }

  if (values.courseId === null || values.courseId === undefined) {
    if (values.teacherId !== null && values.teacherId !== undefined) {
      return { status: 400, error: "Select the course before the teacher." };
    }
    return null;
  }

  const [courses] = await connection.query(
    "SELECT id, department_id, semester_id FROM courses WHERE id = ? LIMIT 1",
    [values.courseId]
  );
  if (!courses.length) return { status: 400, error: "Selected course does not exist." };
  if (Number(courses[0].department_id) !== Number(version.department_id) ||
      Number(courses[0].semester_id) !== Number(version.semester_id)) {
    return { status: 400, error: "This course is not offered in the timetable version's department and semester." };
  }

  if (values.teacherId === null || values.teacherId === undefined) return null;

  const [assignments] = await connection.query(
    `SELECT tc.id, tc.section_id
     FROM teacher_courses tc
     INNER JOIN teachers t ON t.id = tc.teacher_id
     WHERE tc.teacher_id = ? AND tc.course_id = ? AND tc.status = 'Active'
       AND t.status = 'Active' AND t.registration_status = 'approved'
       AND (tc.academic_year_id IS NULL OR tc.academic_year_id = ?)
       AND (tc.semester_id IS NULL OR tc.semester_id = ?)
     ORDER BY tc.id`,
    [values.teacherId, values.courseId, version.academic_year_id, version.semester_id]
  );
  const sectionId = values.sectionId === null || values.sectionId === undefined ? null : Number(values.sectionId);
  const match =
    assignments.find((row) => row.section_id !== null && sectionId !== null && Number(row.section_id) === sectionId) ||
    assignments.find((row) => row.section_id === null);
  if (!match) {
    return {
      status: 400,
      error: "This teacher is not assigned to this course for the timetable's semester and section. Assign the course in Teacher Course Assignments first.",
    };
  }
  values.teacherCourseId = match.id;
  return null;
}

// Teachers and rooms are shared across departments and semesters, so a class must not overlap
// a class of another published timetable. The published version of the same department, year
// and semester is replaced when this one is published, so it is not compared.
// A timetable runs only inside its academic year: a class without dates runs from the year's
// first day to its last, so last year's published timetable never blocks this year's rooms and
// teachers (Block BI; before, a class without dates overlapped every year).
const PUBLISHED_OVERLAP_SQL = `
  FROM timetable_entries b
  INNER JOIN timetable_versions tv ON tv.id = b.version_id AND tv.status = 'published'
  INNER JOIN academic_years bay ON bay.id = tv.academic_year_id
  INNER JOIN timetable_versions cur ON cur.id = ?
  INNER JOIN academic_years cay ON cay.id = cur.academic_year_id
  WHERE NOT (tv.department_id = cur.department_id AND tv.academic_year_id = cur.academic_year_id AND tv.semester_id = cur.semester_id)
    AND b.day_of_week = ?
    AND b.start_time < ? AND b.end_time > ?
    AND COALESCE(b.effective_until, bay.end_date) >= COALESCE(?, cay.start_date)
    AND COALESCE(b.effective_from, bay.start_date) <= COALESCE(?, cay.end_date)`;

async function findPublishedResourceConflict(connection, values) {
  if (values.versionId === null || values.versionId === undefined) return null;
  const room = String(values.room || "").trim().toLowerCase() || null;
  const teacherId = values.teacherId ?? null;
  const roomId = values.roomId ?? null;
  if (teacherId === null && roomId === null && room === null) return null;
  const from = values.effectiveFrom ?? null;
  const until = values.effectiveUntil ?? null;

  const [rows] = await connection.query(
    `SELECT b.id, b.teacher_id, b.room_id, b.room ${PUBLISHED_OVERLAP_SQL}
       AND ((? IS NOT NULL AND b.teacher_id = ?)
         OR (? IS NOT NULL AND b.room_id = ?)
         OR (? IS NOT NULL AND b.room IS NOT NULL AND LOWER(TRIM(b.room)) = ?))
     LIMIT 1`,
    [values.versionId, values.day, values.end, values.start, from, until,
      teacherId, teacherId, roomId, roomId, room, room]
  );
  if (!rows.length) return null;
  if (teacherId !== null && Number(rows[0].teacher_id) === Number(teacherId)) {
    return { type: "teacher", error: "This teacher has a class in another published timetable during the selected time." };
  }
  return { type: "room", error: "This room is booked by another published timetable during the selected time." };
}

// Every entry of a version, checked before publishing: course and teacher assignment, and
// overlaps with other published timetables.
async function findPublishRuleConflicts(connection, versionId) {
  const [entries] = await connection.query(
    `SELECT id, day_of_week, start_time, end_time, course_id, teacher_id, room, room_id, section_id,
            semester, academic_year,
            DATE_FORMAT(effective_from, '%Y-%m-%d') AS effective_from,
            DATE_FORMAT(effective_until, '%Y-%m-%d') AS effective_until
     FROM timetable_entries WHERE version_id = ? ORDER BY id`,
    [versionId]
  );
  const conflicts = [];
  for (const entry of entries) {
    const values = {
      versionId,
      day: entry.day_of_week,
      start: String(entry.start_time).slice(0, 8),
      end: String(entry.end_time).slice(0, 8),
      courseId: entry.course_id === null ? null : Number(entry.course_id),
      teacherId: entry.teacher_id === null ? null : Number(entry.teacher_id),
      roomId: entry.room_id === null ? null : Number(entry.room_id),
      room: entry.room,
      sectionId: entry.section_id === null ? null : Number(entry.section_id),
      semester: entry.semester,
      academicYear: entry.academic_year,
      effectiveFrom: entry.effective_from,
      effectiveUntil: entry.effective_until,
    };
    const assignment = await validateEntryAssignment(connection, values);
    if (assignment) {
      conflicts.push({ entry_id: entry.id, conflict_type: "course_assignment", error: assignment.error });
      continue;
    }
    if (values.teacherCourseId !== null) {
      await connection.query("UPDATE timetable_entries SET teacher_course_id = ? WHERE id = ?", [values.teacherCourseId, entry.id]);
    }
    const overlap = await findPublishedResourceConflict(connection, values);
    if (overlap) conflicts.push({ entry_id: entry.id, conflict_type: `published_${overlap.type}`, error: overlap.error });
  }
  return conflicts;
}

module.exports = { validateEntryAssignment, findPublishedResourceConflict, findPublishRuleConflicts };
