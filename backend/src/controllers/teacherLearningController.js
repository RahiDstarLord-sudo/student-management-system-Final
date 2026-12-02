// Teacher learning tools: assignments and grading, course materials, course announcements,
// student performance and the anonymous course evaluation summary.
// A teacher reaches only their own active course offerings (teacher_courses.teacher_id); any
// other offering answers 404 so its existence is not revealed.
const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { notifyUsersBySql } = require("../utils/notify");
const { storedKey, removeStored, removeUploaded, sendStored } = require("../utils/uploads");
const {
  DEFAULT_MINIMUM_ATTENDANCE,
  attendancePercent,
  validMarks,
  evaluationSummary,
  gradeDistribution,
  average,
  round,
} = require("../utils/learningRules");
const { gradeForPercentage } = require("../utils/gradeScale");

const pool = () => db.promise();

// Students of one offering: same rule as the teacher's student list.
const OFFERING_STUDENTS_SQL = `
  SELECT DISTINCT s.student_id AS studentId, s.name, s.email
  FROM teacher_courses tc
  INNER JOIN course_selections cs
    ON cs.course_id = tc.course_id AND cs.academic_year_id = tc.academic_year_id
   AND cs.semester_id = tc.semester_id AND cs.selection_status = 'Selected'
  INNER JOIN student_enrollments se
    ON se.student_id = cs.student_id AND se.academic_year_id = cs.academic_year_id
   AND se.semester_id = cs.semester_id AND se.status = 'Active'
   AND (tc.section_id IS NULL OR se.section_id = tc.section_id)
  INNER JOIN students s ON s.student_id = cs.student_id AND s.status = 'Active'
  WHERE tc.id = ?`;

const OFFERING_USERS_SQL = `
  SELECT u.id FROM users u
  WHERE u.role = 'student' AND u.status = 'active'
    AND u.student_id IN (SELECT studentId FROM (${OFFERING_STUDENTS_SQL}) AS offering_students)`;

function idParam(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function cleanText(value, max) {
  const text = String(value == null ? "" : value).trim();
  return text.length > max ? null : text;
}

function toBool(value) {
  return value === true || value === 1 || value === "1" || value === "true" || value === "on";
}

function sqlDateTime(value) {
  const text = String(value || "").trim().replace("T", " ");
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(text)) return null;
  const full = text.length === 16 ? `${text}:00` : text;
  return Number.isNaN(new Date(full.replace(" ", "T")).getTime()) ? null : full;
}

async function ownOffering(teacherId, offeringId) {
  const [rows] = await pool().query(
    `SELECT tc.id, tc.course_id, tc.section_id, tc.academic_year_id, tc.semester_id,
            c.course_code, c.course_name, c.credits, sec.section_code
     FROM teacher_courses tc
     INNER JOIN courses c ON c.id = tc.course_id
     LEFT JOIN sections sec ON sec.id = tc.section_id
     WHERE tc.id = ? AND tc.teacher_id = ? AND tc.status = 'Active'`,
    [offeringId, teacherId]
  );
  return rows[0] || null;
}

async function ownAssignment(teacherId, assignmentId) {
  const [rows] = await pool().query(
    `SELECT a.*, c.course_code, c.course_name
     FROM course_assignments a
     INNER JOIN teacher_courses tc ON tc.id = a.teacher_course_id
     INNER JOIN courses c ON c.id = tc.course_id
     WHERE a.id = ? AND a.deleted_at IS NULL AND tc.teacher_id = ?`,
    [assignmentId, teacherId]
  );
  return rows[0] || null;
}

function fail(res, err, message) {
  console.error(message, err);
  return res.status(500).json({ error: message });
}

function notFound(res, what = "Course offering") {
  return res.status(404).json({ error: `${what} not found` });
}

/* ---------- Offerings ---------- */

async function listMyOfferings(req, res) {
  try {
    const [rows] = await pool().query(
      `SELECT tc.id, c.course_code AS courseCode, c.course_name AS courseName, c.credits,
              sec.section_code AS sectionCode, ay.year_name AS academicYear, sem.semester_name AS semester,
              (SELECT COUNT(*) FROM course_assignments a WHERE a.teacher_course_id = tc.id AND a.deleted_at IS NULL) AS assignments,
              (SELECT COUNT(*) FROM course_materials m WHERE m.teacher_course_id = tc.id AND m.deleted_at IS NULL) AS materials,
              (SELECT COUNT(*) FROM assignment_submissions sub INNER JOIN course_assignments a ON a.id = sub.assignment_id
                 WHERE a.teacher_course_id = tc.id AND a.deleted_at IS NULL AND sub.marks IS NULL) AS toGrade
       FROM teacher_courses tc
       INNER JOIN courses c ON c.id = tc.course_id
       LEFT JOIN sections sec ON sec.id = tc.section_id
       LEFT JOIN academic_years ay ON ay.id = tc.academic_year_id
       LEFT JOIN semesters sem ON sem.id = tc.semester_id
       WHERE tc.teacher_id = ? AND tc.status = 'Active'
       ORDER BY c.course_code, sec.section_code`,
      [req.teacher.id]
    );
    const counts = await Promise.all(rows.map((row) => pool().query(`SELECT COUNT(*) AS n FROM (${OFFERING_STUDENTS_SQL}) x`, [row.id])));
    return res.json(rows.map((row, index) => ({
      ...row,
      credits: Number(row.credits),
      assignments: Number(row.assignments),
      materials: Number(row.materials),
      toGrade: Number(row.toGrade),
      students: Number(counts[index][0][0].n),
    })));
  } catch (err) {
    return fail(res, err, "Could not load your courses");
  }
}

async function listOfferingStudents(req, res) {
  const offeringId = idParam(req.params.offeringId);
  try {
    if (!offeringId || !(await ownOffering(req.teacher.id, offeringId))) return notFound(res);
    const [rows] = await pool().query(`${OFFERING_STUDENTS_SQL} ORDER BY s.name`, [offeringId]);
    return res.json(rows);
  } catch (err) {
    return fail(res, err, "Could not load the students of this course");
  }
}

/* ---------- Assignments ---------- */

// DATETIME values arrive as JS dates in the server's time zone; the API answers "YYYY-MM-DD HH:mm".
function localDateTime(value) {
  if (!(value instanceof Date)) return value ? String(value).slice(0, 16).replace("T", " ") : null;
  const pad = (n) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

function assignmentRow(row) {
  return {
    id: row.id,
    offeringId: row.teacher_course_id,
    title: row.title,
    instructions: row.instructions || "",
    maxMarks: Number(row.max_marks),
    dueAt: localDateTime(row.due_at),
    allowLate: Boolean(Number(row.allow_late)),
    allowResubmit: Boolean(Number(row.allow_resubmit)),
    attachmentName: row.attachment_name || null,
    hasAttachment: Boolean(row.attachment_path),
    status: row.status,
    createdAt: row.created_at,
    courseCode: row.course_code,
    courseName: row.course_name,
    sectionCode: row.section_code || null,
    submissions: row.submissions === undefined ? undefined : Number(row.submissions),
    graded: row.graded === undefined ? undefined : Number(row.graded),
    students: row.students === undefined ? undefined : Number(row.students),
  };
}

function assignmentPayload(body) {
  const title = cleanText(body.title, 180);
  if (!title) return { error: "Title is required (at most 180 characters)" };
  const instructions = cleanText(body.instructions, 10000);
  if (instructions === null) return { error: "Instructions may be at most 10000 characters" };
  const maxMarks = Number(body.maxMarks);
  if (!Number.isFinite(maxMarks) || maxMarks <= 0 || maxMarks > 1000) return { error: "Maximum marks must be between 0 and 1000" };
  const dueAt = sqlDateTime(body.dueAt);
  if (!dueAt) return { error: "A valid deadline is required" };
  const status = ["Draft", "Published", "Closed"].includes(body.status) ? body.status : "Published";
  return { title, instructions: instructions || null, maxMarks, dueAt, allowLate: toBool(body.allowLate) ? 1 : 0, allowResubmit: body.allowResubmit === undefined ? 1 : (toBool(body.allowResubmit) ? 1 : 0), status };
}

async function listAssignments(req, res) {
  const offeringId = idParam(req.params.offeringId);
  try {
    const where = ["a.deleted_at IS NULL", "tc.teacher_id = ?"];
    const params = [req.teacher.id];
    if (offeringId) {
      where.push("a.teacher_course_id = ?");
      params.push(offeringId);
    }
    const [rows] = await pool().query(
      `SELECT a.*, c.course_code, c.course_name, sec.section_code,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) AS submissions,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.marks IS NOT NULL) AS graded
       FROM course_assignments a
       INNER JOIN teacher_courses tc ON tc.id = a.teacher_course_id
       INNER JOIN courses c ON c.id = tc.course_id
       LEFT JOIN sections sec ON sec.id = tc.section_id
       WHERE ${where.join(" AND ")}
       ORDER BY a.due_at DESC, a.id DESC`,
      params
    );
    const offerings = [...new Set(rows.map((row) => row.teacher_course_id))];
    const studentCounts = new Map();
    for (const id of offerings) {
      const [[count]] = await pool().query(`SELECT COUNT(*) AS n FROM (${OFFERING_STUDENTS_SQL}) x`, [id]);
      studentCounts.set(id, Number(count.n));
    }
    return res.json(rows.map((row) => assignmentRow({ ...row, students: studentCounts.get(row.teacher_course_id) || 0 })));
  } catch (err) {
    return fail(res, err, "Could not load assignments");
  }
}

async function createAssignment(req, res) {
  const offeringId = idParam(req.params.offeringId);
  try {
    const offering = offeringId ? await ownOffering(req.teacher.id, offeringId) : null;
    if (!offering) {
      removeUploaded(req);
      return notFound(res);
    }
    const payload = assignmentPayload(req.body || {});
    if (payload.error) {
      removeUploaded(req);
      return res.status(400).json({ error: payload.error });
    }
    const [result] = await pool().query(
      `INSERT INTO course_assignments (teacher_course_id, title, instructions, max_marks, due_at, allow_late, allow_resubmit, attachment_path, attachment_name, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [offeringId, payload.title, payload.instructions, payload.maxMarks, payload.dueAt, payload.allowLate, payload.allowResubmit,
        storedKey(req.file), req.file ? req.file.originalname.slice(0, 255) : null, payload.status, req.user.id]
    );
    writeAuditLog(req, { action: "ASSIGNMENT_CREATED", entityType: "course_assignment", entityId: result.insertId, newValues: { offeringId, ...payload, file: req.file ? req.file.originalname : null } });
    if (payload.status === "Published") {
      notifyUsersBySql(pool(), OFFERING_USERS_SQL, [offeringId], {
        title: `New assignment: ${payload.title}`,
        message: `${offering.course_code} ${offering.course_name}. Due ${payload.dueAt.slice(0, 16)}.`,
        type: "Assignment",
      }).catch((err) => console.error("Assignment notification error:", err.message));
    }
    return res.status(201).json({ id: result.insertId, message: "Assignment created" });
  } catch (err) {
    removeUploaded(req);
    return fail(res, err, "Could not create the assignment");
  }
}

async function updateAssignment(req, res) {
  const assignmentId = idParam(req.params.id);
  try {
    const current = assignmentId ? await ownAssignment(req.teacher.id, assignmentId) : null;
    if (!current) {
      removeUploaded(req);
      return notFound(res, "Assignment");
    }
    const payload = assignmentPayload(req.body || {});
    if (payload.error) {
      removeUploaded(req);
      return res.status(400).json({ error: payload.error });
    }
    const [[graded]] = await pool().query("SELECT COUNT(*) AS n FROM assignment_submissions WHERE assignment_id = ? AND marks IS NOT NULL", [assignmentId]);
    if (Number(graded.n) > 0 && Number(payload.maxMarks) !== Number(current.max_marks)) {
      removeUploaded(req);
      return res.status(409).json({ error: "Maximum marks cannot change after a submission has been graded" });
    }
    const removeFile = toBool((req.body || {}).removeAttachment);
    const attachmentPath = req.file ? storedKey(req.file) : removeFile ? null : current.attachment_path;
    const attachmentName = req.file ? req.file.originalname.slice(0, 255) : removeFile ? null : current.attachment_name;
    await pool().query(
      `UPDATE course_assignments SET title = ?, instructions = ?, max_marks = ?, due_at = ?, allow_late = ?, allow_resubmit = ?,
              attachment_path = ?, attachment_name = ?, status = ? WHERE id = ?`,
      [payload.title, payload.instructions, payload.maxMarks, payload.dueAt, payload.allowLate, payload.allowResubmit, attachmentPath, attachmentName, payload.status, assignmentId]
    );
    if ((req.file || removeFile) && current.attachment_path) removeStored(current.attachment_path);
    writeAuditLog(req, {
      action: "ASSIGNMENT_UPDATED", entityType: "course_assignment", entityId: assignmentId,
      oldValues: { title: current.title, maxMarks: Number(current.max_marks), dueAt: current.due_at, status: current.status },
      newValues: payload,
    });
    return res.json({ message: "Assignment updated" });
  } catch (err) {
    removeUploaded(req);
    return fail(res, err, "Could not update the assignment");
  }
}

async function deleteAssignment(req, res) {
  const assignmentId = idParam(req.params.id);
  try {
    const current = assignmentId ? await ownAssignment(req.teacher.id, assignmentId) : null;
    if (!current) return notFound(res, "Assignment");
    await pool().query("UPDATE course_assignments SET deleted_at = NOW() WHERE id = ?", [assignmentId]);
    writeAuditLog(req, { action: "ASSIGNMENT_DELETED", entityType: "course_assignment", entityId: assignmentId, oldValues: { title: current.title } });
    return res.json({ message: "Assignment removed" });
  } catch (err) {
    return fail(res, err, "Could not remove the assignment");
  }
}

async function downloadAssignmentFile(req, res) {
  const assignmentId = idParam(req.params.id);
  try {
    const current = assignmentId ? await ownAssignment(req.teacher.id, assignmentId) : null;
    if (!current || !current.attachment_path) return notFound(res, "File");
    return sendStored(res, current.attachment_path, current.attachment_name);
  } catch (err) {
    return fail(res, err, "Could not download the file");
  }
}

// Every student of the offering with their submission, so the teacher also sees who is missing.
async function listSubmissions(req, res) {
  const assignmentId = idParam(req.params.id);
  try {
    const assignment = assignmentId ? await ownAssignment(req.teacher.id, assignmentId) : null;
    if (!assignment) return notFound(res, "Assignment");
    const [students] = await pool().query(`${OFFERING_STUDENTS_SQL} ORDER BY s.name`, [assignment.teacher_course_id]);
    const [subs] = await pool().query(
      `SELECT id, student_id, content, file_name, file_size, DATE_FORMAT(submitted_at, '%Y-%m-%d %H:%i') AS submitted_at,
              is_late, attempt, marks, feedback, DATE_FORMAT(graded_at, '%Y-%m-%d %H:%i') AS graded_at
       FROM assignment_submissions WHERE assignment_id = ?`,
      [assignmentId]
    );
    const byStudent = new Map(subs.map((row) => [row.student_id, row]));
    const rows = students.map((student) => {
      const sub = byStudent.get(student.studentId);
      return {
        studentId: student.studentId,
        name: student.name,
        submission: sub ? {
          id: sub.id,
          content: sub.content || "",
          fileName: sub.file_name,
          fileSize: sub.file_size ? Number(sub.file_size) : null,
          submittedAt: sub.submitted_at,
          late: Boolean(Number(sub.is_late)),
          attempt: Number(sub.attempt),
          marks: sub.marks === null ? null : Number(sub.marks),
          feedback: sub.feedback || "",
          gradedAt: sub.graded_at,
        } : null,
      };
    });
    return res.json({ assignment: assignmentRow(assignment), students: rows });
  } catch (err) {
    return fail(res, err, "Could not load submissions");
  }
}

async function ownSubmission(teacherId, submissionId) {
  const [rows] = await pool().query(
    `SELECT sub.*, a.max_marks, a.title, a.teacher_course_id, c.course_code
     FROM assignment_submissions sub
     INNER JOIN course_assignments a ON a.id = sub.assignment_id AND a.deleted_at IS NULL
     INNER JOIN teacher_courses tc ON tc.id = a.teacher_course_id
     INNER JOIN courses c ON c.id = tc.course_id
     WHERE sub.id = ? AND tc.teacher_id = ?`,
    [submissionId, teacherId]
  );
  return rows[0] || null;
}

async function gradeSubmission(req, res) {
  const submissionId = idParam(req.params.id);
  try {
    const sub = submissionId ? await ownSubmission(req.teacher.id, submissionId) : null;
    if (!sub) return notFound(res, "Submission");
    const { marks, feedback } = req.body || {};
    if (!validMarks(marks, sub.max_marks)) return res.status(400).json({ error: `Marks must be between 0 and ${Number(sub.max_marks)} (two decimals at most)` });
    const text = cleanText(feedback, 5000);
    if (text === null) return res.status(400).json({ error: "Feedback may be at most 5000 characters" });
    await pool().query(
      "UPDATE assignment_submissions SET marks = ?, feedback = ?, graded_at = NOW(), graded_by = ? WHERE id = ?",
      [Number(marks), text || null, req.user.id, submissionId]
    );
    writeAuditLog(req, {
      action: "SUBMISSION_GRADED", entityType: "assignment_submission", entityId: submissionId,
      oldValues: { marks: sub.marks === null ? null : Number(sub.marks) }, newValues: { marks: Number(marks), studentId: sub.student_id },
    });
    const { notifyStudent } = require("../utils/notify");
    notifyStudent(sub.student_id, {
      title: `Assignment graded: ${sub.title}`,
      message: `${sub.course_code}: ${Number(marks)} / ${Number(sub.max_marks)}${text ? ` — ${text.slice(0, 200)}` : ""}`,
      type: "Assignment",
    });
    return res.json({ message: "Grade saved" });
  } catch (err) {
    return fail(res, err, "Could not save the grade");
  }
}

async function downloadSubmissionFile(req, res) {
  const submissionId = idParam(req.params.id);
  try {
    const sub = submissionId ? await ownSubmission(req.teacher.id, submissionId) : null;
    if (!sub || !sub.file_path) return notFound(res, "File");
    return sendStored(res, sub.file_path, `${sub.student_id}-${sub.file_name || "submission"}`);
  } catch (err) {
    return fail(res, err, "Could not download the file");
  }
}

/* ---------- Course materials ---------- */

const MATERIAL_TYPES = ["Notes", "Slides", "Resource", "Video", "Other"];

function materialRow(row) {
  return {
    id: row.id,
    offeringId: row.teacher_course_id,
    title: row.title,
    description: row.description || "",
    week: row.week_no === null ? null : Number(row.week_no),
    type: row.material_type,
    fileName: row.file_name || null,
    fileSize: row.file_size ? Number(row.file_size) : null,
    hasFile: Boolean(row.file_path),
    link: row.link_url || null,
    createdAt: row.created_at,
    courseCode: row.course_code,
    courseName: row.course_name,
  };
}

async function listMaterials(req, res) {
  const offeringId = idParam(req.params.offeringId);
  try {
    if (!offeringId || !(await ownOffering(req.teacher.id, offeringId))) return notFound(res);
    const [rows] = await pool().query(
      `SELECT m.*, c.course_code, c.course_name FROM course_materials m
       INNER JOIN teacher_courses tc ON tc.id = m.teacher_course_id
       INNER JOIN courses c ON c.id = tc.course_id
       WHERE m.teacher_course_id = ? AND m.deleted_at IS NULL
       ORDER BY COALESCE(m.week_no, 999), m.created_at DESC`,
      [offeringId]
    );
    return res.json(rows.map(materialRow));
  } catch (err) {
    return fail(res, err, "Could not load course materials");
  }
}

async function createMaterial(req, res) {
  const offeringId = idParam(req.params.offeringId);
  try {
    const offering = offeringId ? await ownOffering(req.teacher.id, offeringId) : null;
    if (!offering) {
      removeUploaded(req);
      return notFound(res);
    }
    const body = req.body || {};
    const title = cleanText(body.title, 180);
    const description = cleanText(body.description, 5000);
    const type = MATERIAL_TYPES.includes(body.type) ? body.type : "Notes";
    const week = body.week === undefined || body.week === "" ? null : Number(body.week);
    const link = cleanText(body.link, 500);
    let error = null;
    if (!title) error = "Title is required (at most 180 characters)";
    else if (description === null) error = "Description may be at most 5000 characters";
    else if (week !== null && (!Number.isInteger(week) || week < 1 || week > 30)) error = "Week must be a whole number from 1 to 30";
    else if (link === null || (link && !/^https?:\/\/\S+$/i.test(link))) error = "Link must start with http:// or https://";
    else if (!req.file && !link) error = "Attach a file or give a link";
    if (error) {
      removeUploaded(req);
      return res.status(400).json({ error });
    }
    const [result] = await pool().query(
      `INSERT INTO course_materials (teacher_course_id, title, description, week_no, material_type, file_path, file_name, mime_type, file_size, link_url, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [offeringId, title, description || null, week, type, storedKey(req.file), req.file ? req.file.originalname.slice(0, 255) : null,
        req.file ? String(req.file.mimetype || "").slice(0, 100) : null, req.file ? req.file.size : null, link || null, req.user.id]
    );
    writeAuditLog(req, { action: "MATERIAL_CREATED", entityType: "course_material", entityId: result.insertId, newValues: { offeringId, title, type, week, link: link || null, file: req.file ? req.file.originalname : null } });
    notifyUsersBySql(pool(), OFFERING_USERS_SQL, [offeringId], {
      title: `New course material: ${title}`,
      message: `${offering.course_code} ${offering.course_name}${week ? `, week ${week}` : ""}.`,
      type: "Material",
    }).catch((err) => console.error("Material notification error:", err.message));
    return res.status(201).json({ id: result.insertId, message: "Material added" });
  } catch (err) {
    removeUploaded(req);
    return fail(res, err, "Could not add the material");
  }
}

async function ownMaterial(teacherId, materialId) {
  const [rows] = await pool().query(
    `SELECT m.* FROM course_materials m INNER JOIN teacher_courses tc ON tc.id = m.teacher_course_id
     WHERE m.id = ? AND m.deleted_at IS NULL AND tc.teacher_id = ?`,
    [materialId, teacherId]
  );
  return rows[0] || null;
}

async function deleteMaterial(req, res) {
  const materialId = idParam(req.params.id);
  try {
    const material = materialId ? await ownMaterial(req.teacher.id, materialId) : null;
    if (!material) return notFound(res, "Material");
    await pool().query("UPDATE course_materials SET deleted_at = NOW() WHERE id = ?", [materialId]);
    writeAuditLog(req, { action: "MATERIAL_DELETED", entityType: "course_material", entityId: materialId, oldValues: { title: material.title } });
    return res.json({ message: "Material removed" });
  } catch (err) {
    return fail(res, err, "Could not remove the material");
  }
}

async function downloadMaterialFile(req, res) {
  const materialId = idParam(req.params.id);
  try {
    const material = materialId ? await ownMaterial(req.teacher.id, materialId) : null;
    if (!material || !material.file_path) return notFound(res, "File");
    return sendStored(res, material.file_path, material.file_name);
  } catch (err) {
    return fail(res, err, "Could not download the file");
  }
}

/* ---------- Course announcements ---------- */

async function listAnnouncements(req, res) {
  const offeringId = idParam(req.params.offeringId);
  try {
    const where = ["a.deleted_at IS NULL", "tc.teacher_id = ?"];
    const params = [req.teacher.id];
    if (offeringId) {
      where.push("a.teacher_course_id = ?");
      params.push(offeringId);
    }
    const [rows] = await pool().query(
      `SELECT a.id, a.teacher_course_id AS offeringId, a.title, a.body, a.created_at AS createdAt,
              c.course_code AS courseCode, c.course_name AS courseName, sec.section_code AS sectionCode
       FROM course_announcements a
       INNER JOIN teacher_courses tc ON tc.id = a.teacher_course_id
       INNER JOIN courses c ON c.id = tc.course_id
       LEFT JOIN sections sec ON sec.id = tc.section_id
       WHERE ${where.join(" AND ")}
       ORDER BY a.created_at DESC, a.id DESC`,
      params
    );
    return res.json(rows);
  } catch (err) {
    return fail(res, err, "Could not load announcements");
  }
}

async function createAnnouncement(req, res) {
  const offeringId = idParam(req.params.offeringId);
  try {
    const offering = offeringId ? await ownOffering(req.teacher.id, offeringId) : null;
    if (!offering) return notFound(res);
    const title = cleanText((req.body || {}).title, 180);
    const body = cleanText((req.body || {}).body, 5000);
    if (!title) return res.status(400).json({ error: "Title is required (at most 180 characters)" });
    if (!body) return res.status(400).json({ error: "Message is required (at most 5000 characters)" });
    const connection = await pool().getConnection();
    let id;
    let sent = 0;
    try {
      await connection.beginTransaction();
      const [result] = await connection.query(
        "INSERT INTO course_announcements (teacher_course_id, title, body, created_by) VALUES (?, ?, ?, ?)",
        [offeringId, title, body, req.user.id]
      );
      id = result.insertId;
      sent = await notifyUsersBySql(connection, OFFERING_USERS_SQL, [offeringId], {
        title: `${offering.course_code}: ${title}`,
        message: body,
        type: "Announcement",
      });
      await connection.commit();
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
    writeAuditLog(req, { action: "COURSE_ANNOUNCEMENT_CREATED", entityType: "course_announcement", entityId: id, newValues: { offeringId, title, recipients: sent } });
    return res.status(201).json({ id, recipients: sent, message: `Announcement sent to ${sent} student${sent === 1 ? "" : "s"}` });
  } catch (err) {
    return fail(res, err, "Could not post the announcement");
  }
}

async function deleteAnnouncement(req, res) {
  const id = idParam(req.params.id);
  try {
    const [rows] = id ? await pool().query(
      `SELECT a.id, a.title FROM course_announcements a INNER JOIN teacher_courses tc ON tc.id = a.teacher_course_id
       WHERE a.id = ? AND a.deleted_at IS NULL AND tc.teacher_id = ?`,
      [id, req.teacher.id]
    ) : [[]];
    if (!rows.length) return notFound(res, "Announcement");
    await pool().query("UPDATE course_announcements SET deleted_at = NOW() WHERE id = ?", [id]);
    writeAuditLog(req, { action: "COURSE_ANNOUNCEMENT_DELETED", entityType: "course_announcement", entityId: id, oldValues: { title: rows[0].title } });
    return res.json({ message: "Announcement removed" });
  } catch (err) {
    return fail(res, err, "Could not remove the announcement");
  }
}

/* ---------- Performance ---------- */

async function minimumAttendance() {
  const [rows] = await pool().query("SELECT setting_value FROM system_settings WHERE setting_key = 'attendance.minimum_percentage' LIMIT 1");
  const value = rows.length ? Number(rows[0].setting_value) : NaN;
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : DEFAULT_MINIMUM_ATTENDANCE;
}

async function offeringPerformance(req, res) {
  const offeringId = idParam(req.params.offeringId);
  try {
    const offering = offeringId ? await ownOffering(req.teacher.id, offeringId) : null;
    if (!offering) return notFound(res);
    const minimum = await minimumAttendance();
    const [students] = await pool().query(`${OFFERING_STUDENTS_SQL} ORDER BY s.name`, [offeringId]);
    const [attendance] = await pool().query(
      `SELECT ar.student_id,
              SUM(ar.status = 'Present') AS present, SUM(ar.status = 'Late') AS late, SUM(ar.status = 'Absent') AS absent
       FROM attendance_records ar
       INNER JOIN attendance_sessions ses ON ses.id = ar.attendance_session_id AND ses.status <> 'Cancelled'
       WHERE ses.teacher_course_id = ?
       GROUP BY ar.student_id`,
      [offeringId]
    );
    const [exams] = await pool().query(
      `SELECT ec.id, e.name, e.exam_type, ec.max_marks
       FROM exam_courses ec INNER JOIN examinations e ON e.id = ec.examination_id AND e.status <> 'Cancelled'
       WHERE ec.teacher_course_id = ? OR (ec.teacher_course_id IS NULL AND ec.course_id = ?)
       ORDER BY e.start_date, e.id`,
      [offeringId, offering.course_id]
    );
    const examIds = exams.map((exam) => exam.id);
    const [marks] = examIds.length ? await pool().query(
      `SELECT exam_course_id, student_id, marks FROM exam_results WHERE exam_course_id IN (${examIds.map(() => "?").join(",")})`,
      examIds
    ) : [[]];
    const [assignmentMarks] = await pool().query(
      `SELECT sub.student_id, SUM(sub.marks) AS got, SUM(a.max_marks) AS max
       FROM assignment_submissions sub
       INNER JOIN course_assignments a ON a.id = sub.assignment_id AND a.deleted_at IS NULL
       WHERE a.teacher_course_id = ? AND sub.marks IS NOT NULL
       GROUP BY sub.student_id`,
      [offeringId]
    );

    const attendanceBy = new Map(attendance.map((row) => [row.student_id, row]));
    const assignmentBy = new Map(assignmentMarks.map((row) => [row.student_id, row]));
    const markBy = new Map(marks.map((row) => [`${row.exam_course_id}|${row.student_id}`, Number(row.marks)]));
    const examMax = new Map(exams.map((exam) => [exam.id, Number(exam.max_marks)]));

    const rows = students.map((student) => {
      const att = attendanceBy.get(student.studentId) || {};
      const counts = { present: Number(att.present || 0), late: Number(att.late || 0), absent: Number(att.absent || 0) };
      const examPct = {};
      for (const exam of exams) {
        const value = markBy.get(`${exam.id}|${student.studentId}`);
        examPct[exam.id] = value === undefined ? null : round((value / examMax.get(exam.id)) * 100);
      }
      const assignment = assignmentBy.get(student.studentId);
      const assignmentPct = assignment && Number(assignment.max) > 0 ? round((Number(assignment.got) / Number(assignment.max)) * 100) : null;
      const overall = average([...Object.values(examPct), assignmentPct]);
      return {
        studentId: student.studentId,
        name: student.name,
        attendance: { ...counts, percent: attendancePercent(counts) },
        exams: examPct,
        assignmentPercent: assignmentPct,
        overallPercent: overall,
        grade: overall === null ? null : gradeForPercentage(overall).grade,
        lowAttendance: attendancePercent(counts) !== null && attendancePercent(counts) < minimum,
      };
    });

    return res.json({
      offering: { id: offering.id, courseCode: offering.course_code, courseName: offering.course_name, sectionCode: offering.section_code },
      minimumAttendance: minimum,
      exams: exams.map((exam) => ({
        id: exam.id, name: exam.name, type: exam.exam_type, maxMarks: Number(exam.max_marks),
        average: average(rows.map((row) => row.exams[exam.id])),
        entered: rows.filter((row) => row.exams[exam.id] !== null).length,
      })),
      students: rows,
      classAverage: average(rows.map((row) => row.overallPercent)),
      attendanceAverage: average(rows.map((row) => row.attendance.percent)),
      distribution: gradeDistribution(rows.map((row) => row.overallPercent)),
    });
  } catch (err) {
    return fail(res, err, "Could not load student performance");
  }
}

async function offeringEvaluations(req, res) {
  const offeringId = idParam(req.params.offeringId);
  try {
    if (!offeringId || !(await ownOffering(req.teacher.id, offeringId))) return notFound(res);
    const [rows] = await pool().query(
      `SELECT rating_clarity, rating_preparation, rating_engagement, rating_fairness, rating_overall, comments
       FROM course_evaluations WHERE teacher_course_id = ?`,
      [offeringId]
    );
    return res.json(evaluationSummary(rows));
  } catch (err) {
    return fail(res, err, "Could not load the course evaluation");
  }
}

module.exports = {
  OFFERING_STUDENTS_SQL,
  localDateTime,
  listMyOfferings,
  listOfferingStudents,
  listAssignments,
  createAssignment,
  updateAssignment,
  deleteAssignment,
  downloadAssignmentFile,
  listSubmissions,
  gradeSubmission,
  downloadSubmissionFile,
  listMaterials,
  createMaterial,
  deleteMaterial,
  downloadMaterialFile,
  listAnnouncements,
  createAnnouncement,
  deleteAnnouncement,
  offeringPerformance,
  offeringEvaluations,
  minimumAttendance,
};
