
const express = require("express");
const router = express.Router();

const {
  getTeachers,
  updateTeacher,
  deleteTeacher,
  getTeacherCourseAssignments,
  assignCourseToTeacher,
  updateTeacherCourseAssignment,
  deleteTeacherCourseAssignment,
  getMyTeacherProfile,
  getMyTeacherProfileForEdit,
  submitMyTeacherProfile,
  getTeacherProfileRequests,
  reviewTeacherProfileRequest,
  getMyTeacherCourses,
  getMyTeacherStudents,
  getMyTeacherTimetable,
} = require("../controllers/teacherController");

const {
  getMyExamCourses,
  getMyExamCourseStudents,
  saveMyExamMark,
} = require("../controllers/teacherMarksController");

const { getMyTeacherMessages, sendTeacherMessage } = require("../controllers/teacherMessageController");
const { saveParticipationAsTeacher } = require("../controllers/examScheduleController");
const { submitAsTeacher } = require("../controllers/resultApprovalController");
const {
  getMyTeacherLeaves,
  createTeacherLeave,
  cancelMyTeacherLeave,
} = require("../controllers/teacherLeaveController");

const {
  listMyRequests,
  createMyRequest,
  cancelMyRequest,
} = require("../controllers/timetableRequestController");

const {
  requireAuth,
  requireTeacher,
  requireRole,
  requirePermission,
} = require("../middleware/authMiddleware");

// Teacher profile self-service and administrator approval
router.get("/me/profile", requireAuth, requireTeacher, getMyTeacherProfileForEdit);
router.put("/me/profile", requireAuth, requireTeacher, submitMyTeacherProfile);
router.get("/profile-requests", requireAuth, requireRole("admin"), requirePermission("teachers.manage"), getTeacherProfileRequests);
router.patch("/profile-requests/:requestId/review", requireAuth, requireRole("admin"), requirePermission("teachers.manage"), reviewTeacherProfileRequest);

// Teacher self-service routes
router.get("/me", requireAuth, requireTeacher, getMyTeacherProfile);
router.get("/me/courses", requireAuth, requireTeacher, getMyTeacherCourses);
router.get("/me/students", requireAuth, requireTeacher, getMyTeacherStudents);
router.get("/me/timetable", requireAuth, requireTeacher, getMyTeacherTimetable);
router.get("/me/timetable-requests", requireAuth, requireTeacher, listMyRequests);
router.post("/me/timetable-requests", requireAuth, requireTeacher, createMyRequest);
router.delete("/me/timetable-requests/:id", requireAuth, requireTeacher, cancelMyRequest);
router.get("/me/messages", requireAuth, requireTeacher, getMyTeacherMessages);
router.post("/me/messages", requireAuth, requireTeacher, sendTeacherMessage);
router.get("/me/leaves", requireAuth, requireTeacher, getMyTeacherLeaves);
router.post("/me/leaves", requireAuth, requireTeacher, createTeacherLeave);
router.delete("/me/leaves/:id", requireAuth, requireTeacher, cancelMyTeacherLeave);
router.get("/me/exam-courses", requireAuth, requireTeacher, getMyExamCourses);
router.get("/me/exam-courses/:examCourseId/students", requireAuth, requireTeacher, getMyExamCourseStudents);
router.put("/me/exam-courses/:examCourseId/marks", requireAuth, requireTeacher, saveMyExamMark);
router.put("/me/exam-courses/:examCourseId/participation", requireAuth, requireTeacher, saveParticipationAsTeacher);
router.post("/me/exam-courses/:examCourseId/submit", requireAuth, requireTeacher, submitAsTeacher);

// Teacher course assignment management
router.get(
  "/course-assignments",
  requireAuth,
  requireRole("admin"),
  requirePermission("teachers.manage"),
  getTeacherCourseAssignments
);

router.post(
  "/:id/assign-course",
  requireAuth,
  requireRole("admin"),
  requirePermission("teachers.manage"),
  assignCourseToTeacher
);

router.put(
  "/course-assignments/:assignmentId",
  requireAuth,
  requireRole("admin"),
  requirePermission("teachers.manage"),
  updateTeacherCourseAssignment
);

router.delete(
  "/course-assignments/:assignmentId",
  requireAuth,
  requireRole("admin"),
  requirePermission("teachers.manage"),
  deleteTeacherCourseAssignment
);

// Teacher management
router.get(
  "/",
  requireAuth,
  requireRole("admin"),
  requirePermission("teachers.manage"),
  getTeachers
);

router.put(
  "/:id",
  requireAuth,
  requireRole("admin"),
  requirePermission("teachers.manage"),
  updateTeacher
);

router.delete(
  "/:id",
  requireAuth,
  requireRole("admin"),
  requirePermission("teachers.manage"),
  deleteTeacher
);

module.exports = router;

