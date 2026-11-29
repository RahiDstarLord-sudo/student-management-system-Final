const express = require("express");
const router = express.Router();

const { requireAuth, requireRole, requirePermission } = require("../middleware/authMiddleware");
const { listNotices, createNotice, updateNotice, publishNotice, archiveNotice, listMyNotices } = require("../controllers/noticeController");
const { listMyNotifications, markNotificationRead, markAllNotificationsRead } = require("../controllers/notificationController");

// Administrator: academic announcements (communication permission)
const manage = [requireAuth, requireRole("admin"), requirePermission("messages.manage")];
router.get("/notices", ...manage, listNotices);
router.post("/notices", ...manage, createNotice);
router.put("/notices/:id", ...manage, updateNotice);
router.post("/notices/:id/publish", ...manage, publishNotice);
router.post("/notices/:id/archive", ...manage, archiveNotice);

// Any signed-in user: announcements for their role, and their own notifications
router.get("/my/notices", requireAuth, listMyNotices);
router.get("/my/notifications", requireAuth, listMyNotifications);
router.put("/my/notifications/read-all", requireAuth, markAllNotificationsRead);
router.put("/my/notifications/:id/read", requireAuth, markNotificationRead);

module.exports = router;
