
const express = require("express");
const router = express.Router();

const {
  getTimetable,
  createTimetable,
  updateTimetable,
  deleteTimetable,
  createTimetableBulk,
} = require("../controllers/timetableController");
const { generateRoutineDraft } = require("../controllers/routineController");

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

// Automatic routine for one department, year and semester, into a new Draft.
router.post(
  "/generate",
  requireAuth,
  requirePermission("timetable.manage"),
  generateRoutineDraft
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
