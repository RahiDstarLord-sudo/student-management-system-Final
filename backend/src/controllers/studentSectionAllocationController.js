const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");

async function getAllocations(req, res) {
  try {
    const [enrollments] = await db.promise().query(`
      SELECT
        se.id AS enrollment_id,
        se.student_id,
        se.academic_year_id,
        se.semester_id,
        se.section_id,
        s.name AS student_name,
        s.email,
        s.department_id,
        sem.semester_name,
        ay.year_name,
        sec.section_name,
        sec.section_code
      FROM student_enrollments se
      INNER JOIN students s ON s.student_id = se.student_id
      LEFT JOIN semesters sem ON sem.id = se.semester_id
      LEFT JOIN academic_years ay ON ay.id = se.academic_year_id
      LEFT JOIN sections sec ON sec.id = se.section_id
      WHERE LOWER(se.status) = 'active'
        AND LOWER(s.status) = 'active'
      ORDER BY s.name, se.academic_year_id DESC, se.semester_id
    `);

    const [sections] = await db.promise().query(`
      SELECT
        sec.id,
        sec.section_code,
        sec.section_name,
        sec.capacity,
        sec.semester_id,
        b.academic_year_id,
        p.department_id
      FROM sections sec
      INNER JOIN batches b ON b.id = sec.batch_id
      INNER JOIN programs p ON p.id = b.program_id
      WHERE LOWER(sec.status) = 'active'
      ORDER BY sec.section_name
    `);

    res.set("Cache-Control", "private, no-store");
    return res.json({ enrollments, sections });
  } catch (error) {
    console.error("Student section allocation list error:", error);
    return res.status(500).json({ error: "Unable to load student section allocations." });
  }
}

async function updateAllocation(req, res) {
  const enrollmentId = Number(req.params.enrollmentId);
  const body = req.body || {};
  const rawSectionId = body.section_id;
  const sectionId = rawSectionId === null || rawSectionId === "" ? null : Number(rawSectionId);

  if (!Object.prototype.hasOwnProperty.call(body, "section_id")) {
    return res.status(400).json({ error: "section_id is required (use null to clear)." });
  }

  if (!Number.isInteger(enrollmentId) || enrollmentId < 1) {
    return res.status(400).json({ error: "Invalid enrollment ID." });
  }

  if (sectionId !== null && (!Number.isInteger(sectionId) || sectionId < 1)) {
    return res.status(400).json({ error: "Invalid section ID." });
  }

  const conn = await db.promise().getConnection();

  try {
    await conn.beginTransaction();

    const [enrollments] = await conn.query(`
      SELECT se.id, se.student_id, se.academic_year_id, se.semester_id,
             s.department_id
      FROM student_enrollments se
      INNER JOIN students s ON s.student_id = se.student_id
      WHERE se.id = ?
        AND LOWER(se.status) = 'active'
        AND LOWER(s.status) = 'active'
      FOR UPDATE
    `, [enrollmentId]);

    if (!enrollments.length) {
      await conn.rollback();
      return res.status(404).json({ error: "Active student enrollment not found." });
    }

    const enrollment = enrollments[0];

    if (sectionId !== null) {
      const [matches] = await conn.query(`
        SELECT sec.id, sec.capacity
        FROM sections sec
        INNER JOIN batches b ON b.id = sec.batch_id
        INNER JOIN programs p ON p.id = b.program_id
        WHERE sec.id = ?
          AND LOWER(sec.status) = 'active'
          AND sec.semester_id = ?
          AND b.academic_year_id = ?
          AND p.department_id = ?
        FOR UPDATE
      `, [
        sectionId,
        enrollment.semester_id,
        enrollment.academic_year_id,
        enrollment.department_id
      ]);

      if (!matches.length) {
        await conn.rollback();
        return res.status(400).json({
          error: "Selected section does not match the student's department, academic year and semester."
        });
      }

      const capacity = Number(matches[0].capacity || 0);

      if (capacity > 0) {
        const [counts] = await conn.query(`
          SELECT COUNT(*) AS total
          FROM student_enrollments
          WHERE section_id = ?
            AND LOWER(status) = 'active'
            AND id <> ?
        `, [sectionId, enrollmentId]);

        if (Number(counts[0].total) >= capacity) {
          await conn.rollback();
          return res.status(409).json({ error: "This section has reached its capacity." });
        }
      }
    }

    await conn.query(
      "UPDATE student_enrollments SET section_id = ? WHERE id = ?",
      [sectionId, enrollmentId]
    );

    await conn.commit();
    writeAuditLog(req, {
      action: sectionId === null ? "STUDENT_SECTION_CLEARED" : "STUDENT_SECTION_ASSIGNED",
      entityType: "student_enrollment",
      entityId: enrollmentId,
      newValues: { student_id: enrollments[0].student_id, section_id: sectionId },
    });
    return res.json({
      success: true,
      message: sectionId === null ? "Student section allocation cleared." : "Student section assigned successfully.",
      enrollment_id: enrollmentId,
      section_id: sectionId
    });
  } catch (error) {
    await conn.rollback();
    console.error("Student section allocation update error:", error);
    return res.status(500).json({ error: "Unable to update student section allocation." });
  } finally {
    conn.release();
  }
}

module.exports = { getAllocations, updateAllocation };
