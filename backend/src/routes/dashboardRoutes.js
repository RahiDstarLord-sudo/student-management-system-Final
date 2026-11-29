const express = require("express");
const router = express.Router();

const { requireAuth, requireRole } = require("../middleware/authMiddleware");
const { getAdminDashboard } = require("../controllers/dashboardController");

router.get("/dashboard/admin", requireAuth, requireRole("admin"), getAdminDashboard);

module.exports = router;
