const express = require("express");
const router = express.Router();

const { requireAuth } = require("../middleware/authMiddleware");
const { requireStudent } = require("../controllers/leaveController");
const { getMyExaminations } = require("../controllers/studentExaminationController");

router.get("/student/examinations", requireAuth, requireStudent, getMyExaminations);

module.exports = router;