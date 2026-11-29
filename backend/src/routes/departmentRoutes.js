const express = require("express");
const router = express.Router();

const { getAllDepartments } = require("../controllers/departmentController");
const academicStructure = require("../controllers/academicStructureController");
const {
  requireAuth,
  requirePermission,
} = require("../middleware/authMiddleware");

// All authenticated users can view departments.
router.get("/departments", requireAuth, getAllDepartments);

// Creating a department follows the Academic Structure rules (an active faculty is required),
// so both paths share one implementation.
router.post(
  "/departments",
  requireAuth,
  requirePermission("departments.manage"),
  academicStructure.departments.create
);

module.exports = router;
