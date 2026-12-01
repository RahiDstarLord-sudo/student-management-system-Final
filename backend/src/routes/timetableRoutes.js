
const express = require("express");
const router = express.Router();

const {
  getTimetable,
  createTimetable,
  updateTimetable,
  deleteTimetable,
  createTimetableBulk,
} = require("../controllers/timetableController");

const {
  requireAuth,
  requirePermission,
} = require("../middleware/authMiddleware");

// Timetable management
router.get(
  "/",
  requireAuth,
  requirePermission("timetable.manage"),
  getTimetable
);

router.post(
  "/",
  requireAuth,
  requirePermission("timetable.manage"),
  createTimetable
);

// One class on several days of a Draft, all or nothing.
router.post(
  "/bulk",
  requireAuth,
  requirePermission("timetable.manage"),
  createTimetableBulk
);

router.put(
  "/:id",
  requireAuth,
  requirePermission("timetable.manage"),
  updateTimetable
);

router.delete(
  "/:id",
  requireAuth,
  requirePermission("timetable.manage"),
  deleteTimetable
);

module.exports = router;
