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
const holidayRoutes = require("./src/routes/holidayRoutes");
const workloadRoutes = require("./src/routes/workloadRoutes");
const timetableRequestRoutes = require("./src/routes/timetableRequestRoutes");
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
const learningRoutes = require("./src/routes/learningRoutes");


const app = express();

const isProduction = process.env.NODE_ENV === "production";

const allowedOrigins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");

// Behind a reverse proxy (nginx, IIS, a hosting load balancer) set TRUST_PROXY, for example 1
// (one proxy) or loopback, so req.ip is the user's address: login throttling and the registration
// limits count per user, not per proxy. Unset: the direct connection address is used.
if (process.env.TRUST_PROXY !== undefined && process.env.TRUST_PROXY !== "") {
  const value = process.env.TRUST_PROXY;
  app.set("trust proxy", /^\d+$/.test(value) ? Number(value) : value === "true" ? true : value === "false" ? false : value);
}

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
// Holiday calendar and teacher workload come before /api/timetable/:id.
app.use("/api", holidayRoutes);
app.use("/api", workloadRoutes);
app.use("/api", timetableRequestRoutes);
app.use("/api/timetable/versions", timetableVersionRoutes);
app.use("/api/timetable", timetableRoutes);
app.use("/api/examinations", examinationRoutes);
app.use("/api/exam-results", examResultsWorkflowRoutes);
app.use("/api/examinations", examMarksRoutes);
app.use("/api", examResultRoutes);
app.use("/api", messageRoutes);
app.use("/api", noticeRoutes);
app.use("/api", dashboardRoutes);
app.use("/api", learningRoutes);
app.use("/api", passwordRoutes);
app.use("/api", authRoutes);
app.use("/api", departmentRoutes);
app.use("/api", semesterRoutes);
app.use("/api", academicYearRoutes);
app.use("/api", studentCourseSelectionRoutes);
app.use("/api", studentTimetableRoutes);
app.use("/api", studentExaminationRoutes);
app.use("/api/academic-structure", academicStructureRoutes);


// Health check for a service manager or load balancer: no sign-in, no data, only whether the
// API and the database answer.
app.get("/api/health", (req, res) => {
  const db = require("./src/config/db");
  db.query("SELECT 1", (err) => {
    if (err) return res.status(503).json({ status: "unavailable", database: "unreachable" });
    res.json({ status: "ok", database: "ok" });
  });
});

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
