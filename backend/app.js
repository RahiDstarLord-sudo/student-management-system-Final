require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const studentRoutes = require("./src/routes/studentRoutes");
const leaveRoutes = require("./src/routes/leaveRoutes");
const courseRoutes = require("./src/routes/courseRoutes");
const attendanceRoutes = require("./src/routes/attendanceRoutes");
const resultRoutes = require("./src/routes/resultRoutes");
const feeRoutes = require("./src/routes/feeRoutes");
const teacherRoutes = require("./src/routes/teacherRoutes");
const teacherAvailabilityRoutes = require("./src/routes/teacherAvailabilityRoutes");
const timetableRoutes = require("./src/routes/timetableRoutes");
const timetableVersionRoutes = require("./src/routes/timetableVersionRoutes");
const examinationRoutes = require("./src/routes/examinationRoutes");
const examResultsWorkflowRoutes = require("./src/routes/examResultsWorkflowRoutes");
const examMarksRoutes = require("./src/routes/examMarksRoutes");
const examResultRoutes = require("./src/routes/examResultRoutes");
const messageRoutes = require("./src/routes/messageRoutes");
const passwordRoutes = require("./src/routes/passwordRoutes");
const authRoutes = require("./src/routes/authRoutes");
const departmentRoutes = require("./src/routes/departmentRoutes");
const semesterRoutes = require("./src/routes/semesterRoutes");
const academicYearRoutes = require("./src/routes/academicYearRoutes");
const studentCourseSelectionRoutes = require("./src/routes/studentCourseSelectionRoutes");
const studentTimetableRoutes = require("./src/routes/studentTimetableRoutes");
const studentExaminationRoutes = require("./src/routes/studentExaminationRoutes");
const academicStructureRoutes = require("./src/routes/academicStructureRoutes");
const noticeRoutes = require("./src/routes/noticeRoutes");
const dashboardRoutes = require("./src/routes/dashboardRoutes");


const app = express();

const isProduction = process.env.NODE_ENV === "production";

const allowedOrigins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");

app.use(
  helmet({
    contentSecurityPolicy: isProduction ? undefined : false,
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }

      const isLocalhost =
        !isProduction &&
        /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);

      if (isLocalhost || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  })
);

app.use(express.json({ limit: "100kb" }));
// Values rejected by the database (too long, out of range) answer 400 instead of 500.
require("./src/middleware/dbInputErrors").wrapPool(require("./src/config/db"));
app.use(require("./src/middleware/dbInputErrors").requestContext);

app.use("/api", studentRoutes);
app.use("/api", leaveRoutes);
app.use("/api", courseRoutes);
app.use("/api", attendanceRoutes);
app.use("/api", resultRoutes);
app.use("/api", feeRoutes);
app.use("/api/teachers", teacherRoutes);
app.use("/api/teacher-availability", teacherAvailabilityRoutes);
app.use("/api/timetable/versions", timetableVersionRoutes);
app.use("/api/timetable", timetableRoutes);
app.use("/api/examinations", examinationRoutes);
app.use("/api/exam-results", examResultsWorkflowRoutes);
app.use("/api/examinations", examMarksRoutes);
app.use("/api", examResultRoutes);
app.use("/api", messageRoutes);
app.use("/api", noticeRoutes);
app.use("/api", dashboardRoutes);
app.use("/api", passwordRoutes);
app.use("/api", authRoutes);
app.use("/api", departmentRoutes);
app.use("/api", semesterRoutes);
app.use("/api", academicYearRoutes);
app.use("/api", studentCourseSelectionRoutes);
app.use("/api", studentTimetableRoutes);
app.use("/api", studentExaminationRoutes);
app.use("/api/academic-structure", academicStructureRoutes);


// Unknown API address: a JSON 404 instead of Express's HTML page.
app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

// Handle malformed JSON and oversized request bodies.
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({ error: "Invalid JSON request body" });
  }

  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request body is too large" });
  }

  if (err.message === "Not allowed by CORS") {
    return res.status(403).json({ error: "Origin not allowed" });
  }

  console.error("Request error:", err);
  return res.status(500).json({ error: "Internal server error" });
});



module.exports = app;
