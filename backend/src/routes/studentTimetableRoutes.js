const express = require("express");
const router = express.Router();

const { requireAuth } = require("../middleware/authMiddleware");
const { requireStudent } = require("../controllers/leaveController");
const { getMyTimetable } = require("../controllers/studentTimetableController");

router.get(
  "/student/timetable",
  requireAuth,
  requireStudent,
  getMyTimetable
);

module.exports = router;
