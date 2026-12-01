const express = require("express");
const router = express.Router();

const { requireAuth, requireRole, requirePermission } = require("../middleware/authMiddleware");
const {
  listHolidays,
  createHoliday,
  updateHoliday,
  deleteHoliday,
  listUpcomingHolidays,
} = require("../controllers/holidayController");

// Administrator: the holiday calendar is part of timetable management.
const manage = [requireAuth, requireRole("admin"), requirePermission("timetable.manage")];
router.get("/timetable/holidays", ...manage, listHolidays);
router.post("/timetable/holidays", ...manage, createHoliday);
router.put("/timetable/holidays/:id", ...manage, updateHoliday);
router.delete("/timetable/holidays/:id", ...manage, deleteHoliday);

// Any signed-in user: upcoming holidays beside their timetable.
router.get("/my/holidays", requireAuth, listUpcomingHolidays);

module.exports = router;
