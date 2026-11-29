
const express = require("express");
const router = express.Router();

const {
  getExaminations,
  createExamination,
  updateExamination,
  deleteExamination,
  getExaminationCourses,
  assignCourseToExamination,
  removeCourseFromExamination,
} = require("../controllers/examinationController");

const {
  listSchedules,
  createSchedule,
  updateSchedule,
  deleteSchedule,
  getEligibleStudents,
  saveParticipationAsAdmin,
} = require("../controllers/examScheduleController");

const {
  requireAuth,
  requireRole,
  requirePermission,
} = require("../middleware/authMiddleware");

// Examination schedule, eligible students and participation (administrator)
const manage = [requireAuth, requireRole("admin"), requirePermission("examinations.manage")];
router.get("/:id/schedules", ...manage, listSchedules);
router.post("/:id/schedules", ...manage, createSchedule);
router.put("/schedules/:scheduleId", ...manage, updateSchedule);
router.delete("/schedules/:scheduleId", ...manage, deleteSchedule);
router.get("/:id/courses/:examCourseId/students", ...manage, getEligibleStudents);
router.put("/:id/courses/:examCourseId/participation", ...manage, saveParticipationAsAdmin);

// Examination management
router.get(
  "/",
  requireAuth,
  requirePermission("examinations.manage"),
  getExaminations
);

router.get(
  "/:id/courses",
  requireAuth,
  requirePermission("examinations.manage"),
  getExaminationCourses
);

router.post(
  "/:id/courses",
  requireAuth,
  requirePermission("examinations.manage"),
  assignCourseToExamination
);

router.delete(
  "/:id/courses/:courseId",
  requireAuth,
  requirePermission("examinations.manage"),
  removeCourseFromExamination
);

router.post(
  "/",
  requireAuth,
  requirePermission("examinations.manage"),
  createExamination
);

router.put(
  "/:id",
  requireAuth,
  requirePermission("examinations.manage"),
  updateExamination
);

router.delete(
  "/:id",
  requireAuth,
  requirePermission("examinations.manage"),
  deleteExamination
);

module.exports = router;
