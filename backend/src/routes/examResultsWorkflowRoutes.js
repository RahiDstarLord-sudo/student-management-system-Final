
const express = require("express");
const router = express.Router();

const {
  requireAuth,
  requireRole,
  requirePermission,
} = require("../middleware/authMiddleware");

const {
  listApprovals,
  submitAsAdmin,
  approveResults,
  returnResults,
} = require("../controllers/resultApprovalController");

// Result approval (administrator)
router.get("/approvals", requireAuth, requireRole("admin"), requirePermission("results.manage"), listApprovals);
router.post("/approvals/:examCourseId/submit", requireAuth, requireRole("admin"), requirePermission("results.manage"), submitAsAdmin);
router.post("/approvals/:examCourseId/approve", requireAuth, requireRole("admin"), requirePermission("results.publish"), approveResults);
router.post("/approvals/:examCourseId/return", requireAuth, requireRole("admin"), requirePermission("results.publish"), returnResults);

const {
  getExamSummary,
  setExamResultsPublished,
  getStudentExamHistory,
} = require("../controllers/examResultsWorkflowController");

// Results summary
router.get(
  "/summary",
  requireAuth,
  requirePermission("results.manage"),
  getExamSummary
);

// Publish examination results
router.post(
  "/publish",
  requireAuth,
  requirePermission("results.publish"),
  setExamResultsPublished
);

// Student examination history
router.get(
  "/student/:studentId",
  requireAuth,
  requirePermission("results.manage"),
  getStudentExamHistory
);

module.exports = router;
