
const db = require("../config/db");

function getAllDepartments(req, res) {
  db.query(
    `SELECT d.id, d.department_code, d.department_name, d.description,
            d.faculty_id, f.faculty_name, d.status, d.created_at, d.updated_at
     FROM departments d
     LEFT JOIN faculties f ON f.id = d.faculty_id
     ORDER BY d.department_code ASC`,
    (err, rows) => {
      if (err) {
        console.error("Failed to fetch departments:", err);
        return res.status(500).json({ error: "Database error" });
      }
      return res.json(rows);
    }
  );
}

module.exports = {
  getAllDepartments,
};
