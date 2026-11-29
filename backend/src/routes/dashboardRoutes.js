const express = require("express");
const router = express.Router();

const { requireAuth, requireRole, requireTeacher } = require("../middleware/authMiddleware");
const { getAdminDashboard, getTeacherDashboard } = require("../controllers/dashboardController");

router.get("/dashboard/admin", requireAuth, requireRole("admin"), getAdminDashboard);
router.get("/dashboard/teacher", requireAuth, requireTeacher, getTeacherDashboard);

module.exports = router;
