// Learning modules: assignments, materials, announcements, performance, course evaluation,
// admit cards, digital ID card. Teacher routes live under /teacher/, student routes under
// /student/ (see tests/routeAccess.test.js), administrator routes under /admin/.
const express = require("express");
const { requireAuth, requireTeacher, requireRole, requirePermission } = require("../middleware/authMiddleware");
const { requireStudent } = require("../controllers/leaveController");
const { uploader } = require("../utils/uploads");
const teacher = require("../controllers/teacherLearningController");
const student = require("../controllers/studentLearningController");
const rules = require("../controllers/academicRulesController");

const router = express.Router();
const asTeacher = [requireAuth, requireTeacher];
const asStudent = [requireAuth, requireStudent];
const examAdmin = [requireAuth, requireRole("admin"), requirePermission("examinations.manage")];
const settingsAdmin = [requireAuth, requireRole("admin"), requirePermission("settings.manage")];
const studentAdmin = [requireAuth, requireRole("admin"), requirePermission("students.update")];
const courseAdmin = [requireAuth, requireRole("admin"), requirePermission("courses.manage")];

/* Teacher */
router.get("/teacher/offerings", ...asTeacher, teacher.listMyOfferings);
router.get("/teacher/offerings/:offeringId/students", ...asTeacher, teacher.listOfferingStudents);
router.get("/teacher/assignments", ...asTeacher, teacher.listAssignments);
router.get("/teacher/offerings/:offeringId/assignments", ...asTeacher, teacher.listAssignments);
router.post("/teacher/offerings/:offeringId/assignments", ...asTeacher, uploader("assignments"), teacher.createAssignment);
router.put("/teacher/assignments/:id", ...asTeacher, uploader("assignments"), teacher.updateAssignment);
router.delete("/teacher/assignments/:id", ...asTeacher, teacher.deleteAssignment);
router.get("/teacher/assignments/:id/file", ...asTeacher, teacher.downloadAssignmentFile);
router.get("/teacher/assignments/:id/submissions", ...asTeacher, teacher.listSubmissions);
router.put("/teacher/submissions/:id/grade", ...asTeacher, teacher.gradeSubmission);
router.get("/teacher/submissions/:id/file", ...asTeacher, teacher.downloadSubmissionFile);
router.get("/teacher/offerings/:offeringId/materials", ...asTeacher, teacher.listMaterials);
router.post("/teacher/offerings/:offeringId/materials", ...asTeacher, uploader("materials"), teacher.createMaterial);
router.delete("/teacher/materials/:id", ...asTeacher, teacher.deleteMaterial);
router.get("/teacher/materials/:id/file", ...asTeacher, teacher.downloadMaterialFile);
router.get("/teacher/announcements", ...asTeacher, teacher.listAnnouncements);
router.post("/teacher/offerings/:offeringId/announcements", ...asTeacher, teacher.createAnnouncement);
router.delete("/teacher/announcements/:id", ...asTeacher, teacher.deleteAnnouncement);
router.get("/teacher/offerings/:offeringId/performance", ...asTeacher, teacher.offeringPerformance);
router.get("/teacher/offerings/:offeringId/evaluations", ...asTeacher, teacher.offeringEvaluations);

/* Student */
router.get("/student/courses", ...asStudent, student.listMyCourses);
router.get("/student/assignments", ...asStudent, student.listMyAssignments);
router.post("/student/assignments/:id/submission", ...asStudent, uploader("submissions"), student.submitAssignment);
router.get("/student/assignments/:id/file", ...asStudent, student.downloadMyAssignmentFile);
router.get("/student/assignments/:id/submission/file", ...asStudent, student.downloadMySubmissionFile);
router.get("/student/materials", ...asStudent, student.listMyMaterials);
router.get("/student/materials/:id/file", ...asStudent, student.downloadMyMaterialFile);
router.get("/student/announcements", ...asStudent, student.listMyAnnouncements);
router.get("/student/evaluations", ...asStudent, student.listMyEvaluations);
router.post("/student/evaluations/:offeringId", ...asStudent, student.submitEvaluation);
router.get("/student/admit-cards", ...asStudent, student.listMyAdmitCards);
router.get("/student/id-card", ...asStudent, student.getMyIdCard);
router.get("/student/photo", ...asStudent, student.getMyPhoto);
router.post("/student/photo", ...asStudent, uploader("photos", { photo: true }), student.uploadMyPhoto);
router.get("/student/registration-rules", ...asStudent, rules.myRegistrationRules);

/* Administrator */
router.get("/admin/admit-card-overrides", ...examAdmin, student.listAdmitOverrides);
router.post("/admin/admit-card-overrides", ...examAdmin, student.createAdmitOverride);
router.delete("/admin/admit-card-overrides/:id", ...examAdmin, student.deleteAdmitOverride);

router.get("/admin/academic-settings", ...settingsAdmin, rules.getAcademicSettings);
router.put("/admin/academic-settings", ...settingsAdmin, rules.updateAcademicSettings);
router.get("/admin/course-prerequisites", ...courseAdmin, rules.listPrerequisites);
router.post("/admin/course-prerequisites", ...courseAdmin, rules.addPrerequisite);
router.delete("/admin/course-prerequisites/:id", ...courseAdmin, rules.removePrerequisite);
router.get("/admin/student-semesters", ...studentAdmin, rules.listStudentSemesters);
router.put("/admin/student-semesters", ...studentAdmin, rules.setStudentSemesters);
router.get("/admin/learning-overview", ...courseAdmin, rules.learningOverview);

module.exports = router;
