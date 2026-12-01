
const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");

// Records that tie a semester to its department (columns checked against the schema). A semester that any of these use
// cannot move to another department, or courses and sections would point across departments.
const SEMESTER_REFERENCES = [
  ["sections", "semester_id"],
  ["courses", "semester_id"],
  ["student_enrollments", "semester_id"],
  ["course_selections", "semester_id"],
  ["teacher_courses", "semester_id"],
  ["examinations", "semester_id"],
  ["course_selection_requests", "semester_id"],
  ["timetable_versions", "semester_id"],
  ["fee_invoices", "semester_id"],
];

function findReference(semesterId, references, callback) {
  let index = 0;
  const next = () => {
    if (index >= references.length) return callback(null, false);
    const [table, column] = references[index++];
    db.query(`SELECT id FROM ${table} WHERE ${column} = ? LIMIT 1`, [semesterId], (err, rows) => {
      if (err) return callback(err);
      if (rows.length) return callback(null, true);
      next();
    });
  };
  next();
}

// An active semester needs an active department.
function checkDepartment(departmentId, semesterStatus, callback) {
  db.query("SELECT id, status FROM departments WHERE id = ?", [departmentId], (err, rows) => {
    if (err) return callback(err);
    if (!rows.length) return callback(null, "Referenced department does not exist");
    if (semesterStatus === "Active" && rows[0].status !== "Active") {
      return callback(null, "Select an active department for an active semester");
    }
    return callback(null, null);
  });
}

function getAllSemesters(req, res) {
  const { department_id } = req.query;

  let sql = `
    SELECT s.id, s.department_id, d.department_code, d.department_name,
           s.semester_number, s.semester_name, s.description, s.status,
           s.created_at, s.updated_at
    FROM semesters s
    LEFT JOIN departments d ON d.id = s.department_id
  `;
  const params = [];

  if (department_id !== undefined && department_id !== "") {
    const departmentId = Number(department_id);
    if (!Number.isSafeInteger(departmentId) || departmentId <= 0) {
      return res.status(400).json({ error: "department_id must be a positive integer" });
    }
    sql += " WHERE s.department_id = ?";
    params.push(departmentId);
  }

  sql += " ORDER BY s.department_id ASC, s.semester_number ASC";

  db.query(sql, params, (err, rows) => {
    if (err) {
      console.error("Failed to fetch semesters:", err);
      return res.status(500).json({ error: "Database error" });
    }
    return res.json(rows);
  });
}

function createSemester(req, res) {
  const { department_id, semester_number, semester_name, description, status } = req.body;

  const deptId = Number(department_id);
  const semNum = Number(semester_number);

  if (!deptId || !Number.isInteger(semNum) || semNum < 1 || semNum > 8) {
    return res.status(400).json({
      error: "Valid department_id and semester_number (1 to 8) are required",
    });
  }

  const finalName = semester_name && String(semester_name).trim()
    ? String(semester_name).trim()
    : `Semester ${semNum}`;
  const normalizedStatus = status === "Inactive" ? "Inactive" : "Active";
  const normalizedDescription = description ? String(description).trim() : null;

  checkDepartment(deptId, normalizedStatus, (departmentErr, departmentMessage) => {
  if (departmentErr) {
    console.error("Failed to check semester department:", departmentErr);
    return res.status(500).json({ error: "Could not create semester" });
  }
  if (departmentMessage) return res.status(400).json({ error: departmentMessage });

  db.query(
    `INSERT INTO semesters (department_id, semester_number, semester_name, description, status)
     VALUES (?, ?, ?, ?, ?)`,
    [deptId, semNum, finalName, normalizedDescription, normalizedStatus],
    (err, result) => {
      if (err) {
        console.error("Failed to create semester:", err);
        if (err.code === "ER_DUP_ENTRY") {
          return res.status(409).json({ error: "This department already has that semester number" });
        }
        if (err.code === "ER_NO_REFERENCED_ROW_2") {
          return res.status(400).json({ error: "Referenced department does not exist" });
        }
        return res.status(500).json({ error: "Could not create semester" });
      }

      writeAuditLog(req, {
        action: "SEMESTER_CREATED",
        entityType: "semester",
        entityId: result.insertId,
        newValues: {
          department_id: deptId,
          semester_number: semNum,
          semester_name: finalName,
          description: normalizedDescription,
          status: normalizedStatus,
        },
      });

      return res.status(201).json({
        success: true,
        id: result.insertId,
        department_id: deptId,
        semester_number: semNum,
        semester_name: finalName,
        status: normalizedStatus,
      });
    }
  );
  });
}


function updateSemester(req, res) {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Valid semester id is required" });
  }

  db.query(
    "SELECT id, department_id, semester_number, semester_name, description, status FROM semesters WHERE id = ?",
    [id],
    (findErr, rows) => {
      if (findErr) {
        console.error("Failed to find semester:", findErr);
        return res.status(500).json({ error: "Could not load semester" });
      }

      if (!rows.length) return res.status(404).json({ error: "Semester not found" });

      const current = rows[0];
      const body = req.body || {};
      const deptId = body.department_id === undefined ? Number(current.department_id) : Number(body.department_id);
      const semNum = body.semester_number === undefined ? Number(current.semester_number) : Number(body.semester_number);
      const finalName = body.semester_name === undefined
        ? current.semester_name
        : (String(body.semester_name).trim() || `Semester ${semNum}`);
      const normalizedDescription = body.description === undefined
        ? current.description
        : (String(body.description || "").trim() || null);
      const normalizedStatus = body.status === undefined ? current.status : body.status;

      if (!Number.isInteger(deptId) || deptId <= 0 ||
          !Number.isInteger(semNum) || semNum < 1 || semNum > 8 ||
          !finalName || !["Active", "Inactive"].includes(normalizedStatus)) {
        return res.status(400).json({ error: "Valid department, semester number (1-8), name and status are required" });
      }

      const update = () => {
        db.query(
          `UPDATE semesters
           SET department_id = ?, semester_number = ?, semester_name = ?, description = ?, status = ?
           WHERE id = ?`,
          [deptId, semNum, finalName, normalizedDescription, normalizedStatus, id],
          (updateErr) => {
            if (updateErr) {
              console.error("Failed to update semester:", updateErr);
              if (updateErr.code === "ER_DUP_ENTRY") {
                return res.status(409).json({ error: "This department already has that semester number" });
              }
              if (updateErr.code === "ER_NO_REFERENCED_ROW_2") {
                return res.status(400).json({ error: "Referenced department does not exist" });
              }
              return res.status(500).json({ error: "Could not update semester" });
            }

            writeAuditLog(req, {
              action: "SEMESTER_UPDATED",
              entityType: "semester",
              entityId: id,
              oldValues: current,
              newValues: {
                department_id: deptId,
                semester_number: semNum,
                semester_name: finalName,
                description: normalizedDescription,
                status: normalizedStatus,
              },
            });

            return res.json({
              success: true,
              id,
              department_id: deptId,
              semester_number: semNum,
              semester_name: finalName,
              description: normalizedDescription,
              status: normalizedStatus,
            });
          }
        );
      };

      const checkDeactivation = () => {
      if (current.status !== "Inactive" && normalizedStatus === "Inactive") {
        const dependencies = [
          ["sections", "semester_id"],
          ["student_enrollments", "semester_id"],
          ["course_selections", "semester_id"],
          ["teacher_courses", "semester_id"],
          ["examinations", "semester_id"],
          // timetable_entries has no semester_id; entries belong to a timetable version, checked above.
          ["timetable_versions", "semester_id"],
        ];

        let index = 0;
        const checkNext = () => {
          if (index >= dependencies.length) return update();

          const [table, column] = dependencies[index++];
          db.query(
            `SELECT id FROM ${table} WHERE ${column} = ? LIMIT 1`,
            [id],
            (dependencyErr, found) => {
              if (dependencyErr) {
                console.error("Semester dependency check failed:", dependencyErr);
                return res.status(500).json({ error: "Could not verify semester dependencies; no changes were made" });
              }

              if (found.length) {
                return res.status(409).json({
                  error: "This semester is referenced by existing academic records and cannot be deactivated. Preserve the semester to protect historical data.",
                });
              }

              checkNext();
            }
          );
        };

        return checkNext();
      }

      return update();
      };

      return checkDepartment(deptId, normalizedStatus, (departmentErr, departmentMessage) => {
        if (departmentErr) {
          console.error("Failed to check semester department:", departmentErr);
          return res.status(500).json({ error: "Could not verify the semester department; no changes were made" });
        }
        if (departmentMessage) return res.status(400).json({ error: departmentMessage });
        if (deptId === Number(current.department_id)) return checkDeactivation();

        return findReference(id, SEMESTER_REFERENCES, (referenceErr, used) => {
          if (referenceErr) {
            console.error("Semester reference check failed:", referenceErr);
            return res.status(500).json({ error: "Could not verify semester dependencies; no changes were made" });
          }
          if (used) {
            return res.status(409).json({
              error: "This semester is already used by courses, sections or other academic records, so it cannot move to another department.",
            });
          }
          return checkDeactivation();
        });
      });
    }
  );
}

module.exports = {
  getAllSemesters,
  createSemester,
  updateSemester,
};
