
const express = require("express");
const router = express.Router();

const {
  getMessages,
  getMessageRecipients,
  replyToMessage,
  sendMessage,
  markMessageRead,
  deleteMessage,
  getMyMessages,
} = require("../controllers/messageController");

const {
  requireAuth,
  requirePermission,
} = require("../middleware/authMiddleware");

const { requireStudent } = require("../controllers/leaveController");

// Admin: message management
router.get(
  "/messages",
  requireAuth,
  requirePermission("messages.manage"),
  getMessages
);

router.post(
  "/messages",
  requireAuth,
  requirePermission("messages.manage"),
  sendMessage
);

// Admin: people who can receive an individual message (?role=student|teacher)
router.get(
  "/messages/recipients",
  requireAuth,
  requirePermission("messages.manage"),
  getMessageRecipients
);

// Any signed-in user: reply to a message they received (controller enforces recipient ownership).
router.post("/messages/:id/reply", requireAuth, replyToMessage);

// Authenticated user: mark an owned/received message as read.
// Controller enforces recipient ownership.
router.put("/messages/:id/read", requireAuth, markMessageRead);

// Admin: withdraw an unread message (controller enforces sender ownership; read messages stay).
router.delete(
  "/messages/:id",
  requireAuth,
  requirePermission("messages.manage"),
  deleteMessage
);

// Student: view own messages
router.get("/my/messages", requireAuth, requireStudent, getMyMessages);

module.exports = router;
