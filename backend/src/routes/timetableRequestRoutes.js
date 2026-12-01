const express = require("express");
const router = express.Router();

const { requireAuth, requireRole, requirePermission } = require("../middleware/authMiddleware");
const { listRequests, approveRequest, rejectRequest } = require("../controllers/timetableRequestController");

// Administrator: teachers' requests to move a class (timetable management).
const manage = [requireAuth, requireRole("admin"), requirePermission("timetable.manage")];
router.get("/timetable/change-requests", ...manage, listRequests);
router.patch("/timetable/change-requests/:id/approve", ...manage, approveRequest);
router.patch("/timetable/change-requests/:id/reject", ...manage, rejectRequest);

module.exports = router;
