const express = require("express");
const router = express.Router();

const { requireAuth, requireRole, requirePermission } = require("../middleware/authMiddleware");
const { getVersionWorkload, updateDefaultLimit, updateTeacherLimit } = require("../controllers/workloadController");

// Administrator: teacher weekly workload is part of timetable management.
const manage = [requireAuth, requireRole("admin"), requirePermission("timetable.manage")];
router.get("/timetable/workload", ...manage, getVersionWorkload);
router.put("/timetable/workload/default", ...manage, updateDefaultLimit);
router.put("/timetable/workload/teachers/:id", ...manage, updateTeacherLimit);

module.exports = router;
