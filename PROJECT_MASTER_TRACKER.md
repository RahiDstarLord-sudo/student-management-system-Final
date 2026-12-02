# GREENFIELD COLLEGE — PROJECT MASTER TRACKER

Last updated: 2026-11-30
Status: ACTIVE DEVELOPMENT — main after 6888355 + Phase 2 completion (Block AP); unreviewed redesign kept on local branch wip/premium-redesign (b1b6863), not merged
Source of truth: Current source code + observed test output + verified database state.

## 1. Project Overview

| Item | Current information |
|---|---|
| Project | Greenfield College Student Management System |
| Path | Windows user Documents/Greenfield-Fresh (only active project) |
| Frontend | React 19, Vite 7 |
| Backend | Node.js, Express 5 |
| Database | MySQL/MariaDB (MariaDB 10.11 reported historically) |
| DB driver | mysql2 |
| Authentication | JWT + database sessions |
| Authorization | Role and permission middleware |
| Frontend entry | frontend/src/main.jsx |
| Frontend API config | frontend/src/services/apiConfig.js |
| Backend app | backend/app.js |
| Backend startup | npm start (backend/server.js; no startup DDL since Block BF). backend/safe-api-server.js still works for local use (127.0.0.1:5000). |
| Routes | backend/src/routes |
| Controllers | backend/src/controllers |
| Migrations | backend/database/migrations |
| Development OS | Windows / PowerShell |
| Git branch | main |
| Last confirmed HEAD | 6888355 before the Phase 2 completion commit (main, origin/main) |
| Remote | origin/main (github.com/RahiDstarLord-sudo/student-management-system-Final) |

Architecture: React SPA -> Express REST API -> MySQL/MariaDB.
The backend app is separated from server startup so integration tests can import the app without starting the production listener.

## 2. Status Definitions

- NOT STARTED
- IN PROGRESS
- IMPLEMENTED — NOT TESTED
- TESTING
- VERIFIED COMPLETE
- BLOCKED
- NEEDS REPAIR
- DEFERRED

A feature is VERIFIED COMPLETE only after its applicable implementation, integration, security and test criteria have evidence.

## 3. Feature Status Register

Status fields are conservative. Presence of source code alone is not proof of working functionality.

| ID | Module / Feature | Backend | Frontend | Database | Integration | Tests | Overall Status |
|---|---|---|---|---|---|---|---|
| FND-01 | Express app/server separation | Implemented | N/A | N/A | npm start runs backend/server.js: settings checked first, no startup DDL (Block BF), HOST/PORT, graceful stop; started and stopped in the sandbox | productionReadiness.test.js | VERIFIED IN SANDBOX |
| FND-02 | Frontend production build | N/A | Implemented | N/A | Build passed | Build evidence | VERIFIED COMPLETE |
| FND-04 | Migration checksum verification (line endings, pinned drift) | backend/scripts/migrate.js, migrationChecksum.js | N/A | schema_migrations (read only) | npm run db:migrate:status on live DB: 20/20 recorded, 0 pending (2026-11-29) | migrationChecksum.test.js, 9 tests | VERIFIED COMPLETE (migrate run on the user's PC for 033 and 034, Blocks BI and BK) |
| FND-03 | API base URL configuration | N/A | Implemented (VITE_API_BASE, default http://localhost:5000/api) | N/A | Sandbox build and browser with VITE_API_BASE pointing at another port (Block BP) | Not tested | VERIFIED IN SANDBOX |
| AUTH-01 | Login | Implemented | Implemented | Existing users/sessions | Sandbox (Block BE): throttle per identifier and address (10 failures, 15 minutes), suspended and unapproved accounts refused, same response time for unknown and known accounts (about 360 ms each) | securityHardening.test.js + auth tests | VERIFIED IN SANDBOX |
| AUTH-02 | Logout/session invalidation | Implemented | Implemented | user_sessions migration | Sandbox (Block BE): logout revokes the session (the next call answers 401); password change revokes the other sessions | Auth tests + sandbox | VERIFIED IN SANDBOX |
| AUTH-03 | JWT/session validation | Implemented | N/A | Existing session table | Middleware tested | PASS | VERIFIED COMPLETE (middleware scope only) |
| AUTH-04 | Password change | Implemented | Implemented | Existing users | Temporary password must be changed before anything else; 8 to 128 characters; must differ; other sessions revoked; audited | Auth gate tests + code review (Block BE) | VERIFIED IN SANDBOX |
| AUTH-05 | Role and permission enforcement | Implemented | Role-based UI exists | Roles/permissions migrations | Sandbox (Block BE): all 174 routes called as anonymous, student and teacher; anonymous reaches only login and the public registration routes; student and teacher reach only their own self-service routes and the course, department and semester lists | Middleware tests + sandbox route matrix | VERIFIED IN SANDBOX |
| ACAD-01 | Academic structure CRUD | Verified in sandbox; a program, batch or section in use keeps its parent | Browser-verified in sandbox (Chrome, Asia/Dhaka) | Migration 002/018 | Sandbox HTTP 67/67 incl. three roles; browser 11/12 | academicStructureRules (9), departmentCreate, integrityCheck | VERIFIED IN SANDBOX; LIVE DATA FIXED |
| ACAD-02 | Department management | One create path; active faculty required | Faculty select offers active faculties only (browser) | Existing schema | Sandbox HTTP + browser | departmentCreate.test.js | VERIFIED IN SANDBOX; LIVE DATA FIXED |
| ACAD-03 | Semester management | Duplicate number 409; active semester needs an active department; a semester in use cannot change department; deactivation fixed | Present in app | Existing schema | Sandbox HTTP | academicStructureRules.test.js | VERIFIED IN SANDBOX |
| ACAD-04 | Academic year management | Dates returned as YYYY-MM-DD; calendar dates validated; update and deactivation fixed | Edit keeps dates in an Asia/Dhaka browser | Existing schema | Sandbox HTTP + browser | academicStructureRules.test.js | VERIFIED IN SANDBOX |
| ACAD-05 | Academic year / semester permissions | Implemented | N/A | Migration 019 | Sandbox HTTP: teacher and student refused (403) on every manage route, allowed on semester and department lists; no token 401 | academicStructureRules + sandbox probe | VERIFIED IN SANDBOX |
| STUD-01 | Student registration options | Verified in sandbox; academic year dates as YYYY-MM-DD | Implemented | Existing academic data | Sandbox HTTP (Block AQ) | registrationOptionsAndTeacherYear.test.js | VERIFIED IN SANDBOX |
| STUD-02 | Registration verification | Verified in sandbox (right, wrong, revoked, wrong type, lower-case input, per-IP limit) | Browser-verified in sandbox | Activation codes | Sandbox HTTP + browser (Block AQ) | Invalid input covered | VERIFIED IN SANDBOX |
| STUD-03 | Registration submission | Verified in sandbox | Browser-verified in sandbox, also at 390px | Student/user/profile tables | Sandbox HTTP + browser (Block AQ) | Invalid input covered | VERIFIED IN SANDBOX |
| STUD-04 | Registration approval/rejection | Verified in sandbox; teacher approval checks the academic year | Review dialog fills the semester of the chosen course | Existing schema | Sandbox HTTP 64/64 + browser 10/10 (Block AQ) | Approval transaction tests, registrationOptionsAndTeacherYear.test.js | VERIFIED IN SANDBOX |
| STUD-05 | Student CRUD/profile | Implemented | Admin/student portal | Existing schema | Sandbox HTTP: list, update (invalid email refused), own profile, student cannot edit, delete sets Inactive (Block BP) | Auth gate tested | VERIFIED IN SANDBOX |
| STUD-06 | Student course selection | Verified in sandbox; each request is recorded in the audit log | Browser-verified in sandbox at 390px; approved courses stay ticked while a request is pending; checkboxes named for screen readers | Migration 020 | Sandbox HTTP 43/43 + browser 11/11 (Block AS) | courseSelectionRequests, courseSelectionDuplicates tests | VERIFIED IN SANDBOX |
| STUD-07 | Student section allocation | Verified in sandbox (matching section, other semester 400, full section 409, clear, missing body 400, teacher 403) | Browser-verified in sandbox (Academic Structure > Sections) | student_enrollments.section_id | Sandbox HTTP + browser (Block AS) | Input validation tests | VERIFIED IN SANDBOX |
| STUD-08 | Admin course selection requests | Verified in sandbox; approval rechecks that the student is active and each course is still offered | CourseRequestsPage browser-verified in sandbox | Migration 020 | Sandbox HTTP + browser (Block AS) | courseSelectionRequests.test.js (12) | VERIFIED IN SANDBOX |
| TEACH-01 | Teacher profile/portal | Implemented; profile change requests audited; date of birth must be a real past date | Implemented | Teacher profile migrations | Sandbox HTTP (Block AT) | teacherManagement, teacherProfileAndAvailability tests | VERIFIED IN SANDBOX |
| TEACH-02 | Teacher profile approval | Implemented | Approved from Teacher Profile Approvals in the browser (sandbox) | Existing schema | Sandbox HTTP + browser (Block AT) | Sandbox HTTP | VERIFIED IN SANDBOX |
| TEACH-03 | Teacher course assignment | Implemented (section_id from Academic Structure) | Section select per semester | Migration 017 | Sandbox HTTP (Block AT: other-semester section, wrong semester, free text, inactive year, duplicate, remove, reactivate) | teacherAssignmentSection.test.js | VERIFIED IN SANDBOX |
| TEACH-04 | Teacher availability CRUD | Implemented (clock times, real calendar dates, YYYY-MM-DD dates in the list) | Page uses the numeric teacher key: create, edit and names work (browser, sandbox) | Migration 018 | Sandbox HTTP + browser (Block AT) | teacherProfileAndAvailability.test.js | VERIFIED IN SANDBOX |
| COURSE-01 | Course CRUD | Semester must belong to the course department (create and update) | Present in app | Existing schema | Sandbox HTTP: create, zero credits and duplicate code refused, update, teacher refused, delete unused, in-use course kept (Block BP) | courseContext.test.js | VERIFIED IN SANDBOX |
| ATT-01 | Attendance CRUD/session workflow | Implemented (section roster, timetable day, 7-day teacher window, one session per class and day) | Teacher portal (390px), student tab, admin reports and correction (browser, sandbox) | Migration 006 | Sandbox HTTP 27/27 + browser 6/6 (Block AV) | teacherAttendanceRules, attendanceCorrection tests | VERIFIED IN SANDBOX |
| EXAM-01 | Examination CRUD | Implemented (academic year and semester, dates in the year, safe delete) | Admin page; student Exams tab (browser, sandbox) | Migration 007 | Sandbox HTTP 27/27 + browser 5/5 (Block AV) | examinationScope.test.js | VERIFIED IN SANDBOX |
| EXAM-02 | Exam course/component setup | Implemented (course of the exam's semester, pass marks not above maximum, schedule inside the exam dates, participation from the first exam day) | Admin page exists | Migration 007, 029 | Sandbox HTTP (Block AV) | examinationScope, examScheduleParticipation tests | VERIFIED IN SANDBOX |
| EXAM-03 | Marks entry | Implemented (eligible students only, no marks for Absent/Exempted, locked after submission and publication; assigned teacher only) | Teacher marks panel (browser, sandbox) | Existing schema | Sandbox HTTP 49/49 (Block AW) | resultsRules.test.js | VERIFIED IN SANDBOX |
| EXAM-04 | Result calculation/publication | Course mark = Quiz 10% + Midterm 30% + Final 50% + Practical 10%; missing Quiz or Practical scales the other weights; a Supplementary replaces the Final (decided 2026-12-01, Block BH); one result per course; GPA only with Midterm and Final | Student Results: one row per course with its weights, Final pending shown outside GPA | Migrations 014, 030 | Sandbox HTTP 49/49 + browser (Block AW); unit (Block BH) | publishedResults.test.js (15), resultApproval.test.js | VERIFIED IN SANDBOX |
| FEE-01 | Fee/invoice management | Implemented (categories, invoices, two-decimal amounts, no future payments, receipts, semester fees, waivers/discounts/refunds, report; admin only) | Fees & Payments, Fee Reports, student Fees tab | Migrations 008, 022, 031 | Sandbox HTTP 70/70 + browser (Block AY) | feeRules.test.js, feeInvoiceCancel.test.js, feeTotals.test.js | VERIFIED IN SANDBOX |
| LEAVE-01 | Student and teacher leave workflow | Implemented | Student portal, teacher portal, admin Leave Requests | Migrations 024, 032 | Overlap check, review note, reviewer and time, cancel keeps history, decision notification; admin page fixed in Block AZ (it went blank when a request existed) | Unit + sandbox HTTP 70/70 (Block AZ) + browser | VERIFIED IN SANDBOX |
| DASH-01 | Administrator dashboard | Implemented | Admin Dashboard page | No schema change (GET /api/dashboard/admin) | Students, teachers, courses, enrollment by semester, attendance today and 30 days, fees, academic performance, pending approvals | Unit + sandbox HTTP 29/29 (Block BA: every figure recomputed with independent SQL; finance reconciles) | VERIFIED IN SANDBOX |
| DASH-02 | Teacher dashboard | Implemented | Teacher Portal overview | No schema change (GET /api/dashboard/teacher) | Assigned courses and sections, today's published classes (server date since Block BA), pending attendance tasks, unsubmitted/returned/submitted exam tasks, own notifications | Unit + sandbox HTTP (Block BA) + browser | VERIFIED IN SANDBOX |
| DASH-03 | Student dashboard | Implemented | Student Portal dashboard | No schema change; reuses existing student-owned APIs | Current semester, approved course selections, allocated section, upcoming published classes, current-month attendance, student results/CGPA, outstanding fees, upcoming examinations and personal notifications | Data-helper unit tests (fee totals since Block AY) + browser (Blocks AX, AY) | VERIFIED IN SANDBOX |
| UIX-01 | Phase 13 UI/UX foundations | Implemented | Lazy-loaded role portals and admin pages; StudentPortal encoding (Block AR); one type system on all 21 admin pages (Block BD) | No schema change | Inter for text and Bricolage Grotesque for headings everywhere; no text below 12px on admin pages except avatar initials; no capitals eyebrows; admin pages reload in place (Block BB) | adminPageStyling.test.js, adminPageReload.test.js, frontendEncoding.test.js + backend suite + production build + browser audit | VERIFIED IN SANDBOX |
| UIX-02 | Shared UI foundations | Implemented | Global focus visibility, control inheritance, media sizing and reduced-motion support | No schema change | Browser review of 21 admin pages, teacher portal and 12 student tabs at 390px and 1440px: no side scroll, no text under 11px except avatar initials (Block BP) | Backend test suite + Vite production build | VERIFIED IN SANDBOX |
| UIX-03 | Campus Forest visual theme | Implemented (Block AX): forest sidebar, mist background, leaf actions, marigold for pending items, Bricolage Grotesque headings and Inter body text, split login page, sentence-case table headers, one heading per page | Admin, teacher and student portals at 1440px and 390px (sandbox, Chrome) | No schema change | src/styles/ems-theme.css scoped to body.gf-ems (remove the line in src/main.jsx to switch it off); self-hosted fonts from @fontsource-variable | Backend suite 250/250 + production build + screenshots | VERIFIED IN SANDBOX |
| NOTIF-01 | Notifications and academic announcements | Implemented | Admin bell, Announcements page, student Notices tab, teacher Notices section | Existing notices and notifications tables (no migration) | Draft, publish to an audience (active accounts only), archive; per-user notifications with read state | Unit + sandbox HTTP 70/70 (Block AZ) + browser | VERIFIED IN SANDBOX |
| MSG-01 | Message/communication workflow | Implemented | Admin Messages, teacher Messages panel, student Notices tab | Migration 009 (no new migration) | Broadcast (active accounts only since Block AZ) or one person (admin), own section students (teacher), reply to sender, sent history, read messages kept | Unit + sandbox HTTP 70/70 (Block AZ) + browser | VERIFIED IN SANDBOX |
| TIME-01 | Timetable CRUD | Implemented | Admin builder exists | Migration 018 | Sandbox HTTP 34/34 + browser 6/6 (Block AU) | timetableRules, timetableDraftsAndDates tests | VERIFIED IN SANDBOX |
| TIME-02 | Transactional writes | Implemented in controller | N/A | Existing schema | Sandbox HTTP: five simultaneous saves of one slot, exactly one stored (Block BP) | Not reverified | VERIFIED IN SANDBOX |
| TIME-03 | Teacher conflict prevention | Implemented (also across published timetables) | Conflict UI exists | Existing schema | Sandbox HTTP | timetableRules.test.js | IMPLEMENTED — SANDBOX VERIFIED |
| TIME-04 | Room conflict prevention | Implemented (also across published timetables) | Conflict UI exists | Existing schema | Sandbox HTTP | timetableRules.test.js | IMPLEMENTED — SANDBOX VERIFIED |
| TIME-05 | Section conflict prevention | Implemented | Conflict UI exists | Existing schema | Sandbox HTTP: same section and time, other teacher 409 (Block AU) | timetableRules.test.js | VERIFIED IN SANDBOX |
| TIME-06 | Date-range conflict prevention | Implemented (calendar dates inside the academic year) | Date fields in the entry form | Existing schema | Sandbox HTTP | timetableDraftsAndDates.test.js | IMPLEMENTED — SANDBOX VERIFIED |
| TIME-07 | Draft version creation | Implemented (new scope, or copy of a version) | New timetable and New Draft | Migration 018 | Sandbox HTTP | timetableDraftsAndDates.test.js | IMPLEMENTED — SANDBOX VERIFIED |
| TIME-08 | Version-scoped entries | Implemented | Admin UI exists | Migration 018 | Sandbox HTTP: entry year and semester must match the version; copied draft holds the entries (Block AU) | timetableDraftsAndDates.test.js | VERIFIED IN SANDBOX |
| TIME-09 | Draft editing protection | Implemented | UI exists | Existing schema | Sandbox HTTP: a published entry cannot be edited or deleted (Block AU) | Sandbox HTTP | VERIFIED IN SANDBOX |
| TIME-10 | Publish validation | Implemented (course and teacher assignment, other published timetables) | Conflict UI exists | Existing schema | Sandbox HTTP | timetableRules.test.js | IMPLEMENTED — SANDBOX VERIFIED |
| TIME-11 | Archive workflow | Implemented | Admin UI exists | Existing schema | Sandbox HTTP: archived classes leave the student timetable; a new draft can be published (Block AU) | Sandbox HTTP | VERIFIED IN SANDBOX |
| TIME-12 | Teacher availability integration | Implemented | Availability page exists | Migration 018 | Sandbox HTTP: an entry in an unavailable slot 409 (Block AU) | Sandbox HTTP | VERIFIED IN SANDBOX |
| TIME-13 | Availability validation Create | Implemented historically | N/A | Existing schema | Sandbox HTTP: create in an unavailable slot 409 (Block BP) | Not reverified | VERIFIED IN SANDBOX |
| TIME-14 | Availability validation Update | Implemented historically | N/A | Existing schema | Sandbox HTTP: update into an unavailable slot 409 (Block BP) | Not reverified | VERIFIED IN SANDBOX |
| TIME-15 | Availability validation Publish | Implemented historically | Conflict UI exists | Existing schema | Sandbox HTTP: publish refused with teacher_unavailable (Block BP) | Not reverified | VERIFIED IN SANDBOX |
| TIME-16 | Academic Structure integration | Implemented | Academic structure page | Migration 018 | Sandbox HTTP: rooms and sections read from Academic Structure (Block BP) | Not reverified | VERIFIED IN SANDBOX |
| TIME-17 | Room selection | Implemented | Admin UI exists | Migration 018 | Sandbox HTTP (Block BP) | Not reverified | VERIFIED IN SANDBOX |
| TIME-18 | Section selection | Implemented | Admin UI exists | Migration 018 | Sandbox HTTP (Block BP) | Not reverified | VERIFIED IN SANDBOX |
| TIME-19 | Section academic validation | Implemented historically | UI exists | Existing schema | Sandbox HTTP: a section of another year refused (Block BP) | Not reverified | VERIFIED IN SANDBOX |
| TIME-20 | Room/section conflict validation | Implemented historically | UI exists | Existing schema | Sandbox HTTP: room and section double booking refused (Block BP) | Not reverified | VERIFIED IN SANDBOX |
| TIME-21 | Publish conflict rejection | Implemented | Conflict UI exists | Existing schema | Sandbox HTTP: publish refused with the conflict list (Block BP) | Not reverified | VERIFIED IN SANDBOX |
| TIME-22 | Section capacity validation | Implemented in controller | Capacity displayed | Migration 018 | Sandbox HTTP: section over capacity refused (Block BP) | Create/Update + Publish tested | VERIFIED IN SANDBOX |
| TIME-23 | Room capacity validation | Implemented in controller | Capacity displayed | Migration 018 | Sandbox HTTP: room too small refused (Block BP) | Create/Update + Publish tested | VERIFIED IN SANDBOX |
| TIME-24 | Lab-room compatibility | Implemented in controller | Room type selection | Migration 018 | Sandbox HTTP: lab in a classroom refused (Block BP) | Create/Update + Publish tested | VERIFIED IN SANDBOX |
| TIME-25 | Academic calendar/holiday validation | academic_holidays (college-wide, first and last day, type); admin CRUD /api/timetable/holidays; /api/my/holidays for every role; attendance refused and exam paper refused on a holiday; teacher dashboard shows the holiday and no classes; student upcoming classes skip holidays | Timetable > Holiday calendar; teacher and student portals list upcoming holidays | Migration 033 | Sandbox HTTP + browser (Block BI) | timetableCalendarWorkload.test.js, teacherDashboard.test.js | VERIFIED IN SANDBOX |
| TIME-26 | Teacher workload limits | Weekly hours per teacher: own limit (teachers.max_weekly_hours) or college default (system_settings timetable.teacher_max_weekly_hours, 20); counts the version and other published timetables, only in the weeks a class runs; checked on entry create/update and on publish | Timetable > Teacher workload (load, limit, Set limit, college default) | Migration 033 | Sandbox HTTP + browser (Block BI) | timetableCalendarWorkload.test.js | VERIFIED IN SANDBOX |
| TIME-27 | Admin timetable dashboard | Implemented | Admin timetable UI | Existing schema | Browser (sandbox): versions and published classes shown (Block AU) | Browser | VERIFIED IN SANDBOX |
| TIME-28 | Weekly timetable builder | Partial evidence | Admin timetable UI | Existing schema | Sandbox HTTP + browser: list and grid builder (Blocks BN, BP) | Not tested | VERIFIED IN SANDBOX |
| TIME-29 | Recurring schedules | Weekly classes repeat by design; one class can be added on several days at once: POST /api/timetable/bulk (Draft only), every day checked like a single entry in one transaction under the timetable lock, all or nothing, the failing day named; audited per class | Add schedule > Also on (day chips) | Existing schema | Sandbox HTTP + browser (Block BM) | timetableBulk.test.js | VERIFIED IN SANDBOX |
| TIME-30 | Drag-and-drop | Weekly grid (Saturday first, hour rows, overlapping classes side by side); in a Draft a class is dragged to another day or time in 15-minute steps and saved through PUT /api/timetable/:id, so every Edit check runs; a refusal leaves it in place with the reason; published and legacy grids read-only; List/Grid choice remembered per browser | Timetable > Weekly schedule > Grid | N/A | Browser drag in the sandbox (Block BN) | timetableGrid.test.js | VERIFIED IN SANDBOX |
| TIME-31 | Copy/bulk scheduling | Copy a semester's timetable into a Draft of another academic year: day, time, course, room, session kept; dates dropped; sections matched by code; teacher kept only with an assignment in the new year; inactive room cleared; report returned | New timetable > Copy classes from | Existing schema | Sandbox HTTP + browser (Block BI) | timetableCalendarWorkload.test.js | VERIFIED IN SANDBOX |
| TIME-32 | Auto timetable generation | POST /api/timetable/generate builds a routine for one department, year and semester into a new Draft (rules decided by the user 2026-12-02: Sunday-Thursday, one-hour slots 08:00-15:00, lunch 13:00-14:00, theory once per credit on different days, lab 3 hours in a laboratory); every section; respects other published timetables of the year, availability, weekly limits, room size; each placed class re-checked with the manual-entry rules; what cannot be placed is listed with the reason | Timetable > Auto routine; result opens in Grid | Existing schema | Sandbox HTTP + browser (Block BO) | routineGenerator.test.js | VERIFIED IN SANDBOX |
| TIME-33 | PDF export | Browser print dialog, Save as PDF (no new dependency) | Print / PDF on admin, teacher and student timetables | N/A | Browser (Block BI) | Browser | VERIFIED IN SANDBOX |
| TIME-34 | Excel export | src/xlsxExport.js writes a real .xlsx in the browser (no library): sheet Classes (day, times, hours, course, section, teacher, room, session, semester, year, dates; empty columns left out), Holidays, and for the administrator Teacher workload; bold frozen header | Excel button beside Print / PDF on admin Timetable, teacher My timetable and student Class routine | N/A | Browser downloads opened with openpyxl and LibreOffice (Block BL) | xlsxExport.test.js | VERIFIED IN SANDBOX |
| TIME-35 | Print view | src/timetablePrint.js: A4 landscape weekly grid, days Saturday first, holidays listed | Print / PDF on admin, teacher and student timetables | N/A | Browser (Block BI) | Browser | VERIFIED IN SANDBOX |
| TIME-36 | Teacher timetable | Implemented | Teacher portal | Existing schema | Sandbox HTTP + browser: own classes only (Block AU) | Sandbox | VERIFIED IN SANDBOX |
| TIME-37 | Teacher reschedule requests | A teacher asks to move one class of a published timetable of the current year (day and time, with a reason); checked when sent; one waiting request per class; teacher can withdraw; administrator approves (class moves for every week after the entry checks, under the timetable lock) or rejects with a reason; teacher, the class's students and administrators are notified; audited | Teacher portal My timetable: Request change, My class change requests; admin Timetable > Change requests | Migration 034 (extends the unused 018 table) | Sandbox HTTP + browser (Block BK) | timetableChangeRequests.test.js | VERIFIED IN SANDBOX |
| TIME-38 | Student timetable | Implemented (department-scoped) | StudentPortal, fits 390px | Existing schema | Sandbox HTTP + browser: published classes of selected courses only; drafts and archived versions hidden (Block AU) | SQL shape test + sandbox | VERIFIED IN SANDBOX |
| TIME-39 | Enrollment-based filtering | Implemented in student timetable query (course selection + active enrollment + section) | N/A | Existing schema | Sandbox HTTP: a course not selected is not shown (Block AU) | Sandbox | VERIFIED IN SANDBOX |
| TIME-40 | Timetable notifications | Publish notifies the version's teachers and the students who see it ("Timetable published", or "Timetable updated" when it replaces a published version); a holiday added, changed (name, type or dates) or removed is announced to every active teacher and student, unless it is already over; never blocks the change | Notifications in the teacher and student portals; counts in the admin notice | Existing schema (notifications) | Sandbox HTTP + browser (Block BJ) | timetableNotifications.test.js | VERIFIED IN SANDBOX |
| TIME-41 | Admin/Teacher/Student authorization | Middleware exists | Role UI exists | Roles/permissions | Sandbox HTTP: teacher and student 403 on timetable and versions, teacher 403 on the student timetable (Block AU) | Sandbox | VERIFIED IN SANDBOX |
| QA-01 | Backend auth middleware tests | Implemented | N/A | DB mocked | Tested | 19/19 PASS (2026-11-27) | VERIFIED COMPLETE (middleware scope only) |
| QA-02 | HTTP app integration tests | Implemented | N/A | No live DB workflow | Tested | 8/8 PASS | VERIFIED COMPLETE (tested cases only) |
| QA-03 | Frontend production build | N/A | Tested | N/A | N/A | PASS | VERIFIED COMPLETE |
| QA-04 | Full module CRUD integration | Partial | Partial | Not verified | Sandbox HTTP suites over every module (Blocks AU-BP), last run 34/34 module walk (Block BP) | Not complete | VERIFIED IN SANDBOX |
| QA-05 | Full role isolation | Middleware exists | UI exists | Existing permissions | Route matrix (Block BE) plus object-level checks in Phases 3 to 12 (receipts, leaves, messages, notifications, exam courses) | Sandbox | VERIFIED IN SANDBOX |

## 4. Existing Work Register

Confirmed current source files and architecture:
- src/App.jsx
- src/AdminModules.jsx
- src/AcademicStructurePage.jsx
- src/StudentPortal.jsx
- src/TeacherPortal.jsx
- src/StudentRegistrationPage.jsx
- src/RegistrationManagementPage.jsx
- src/CourseRequestsPage.jsx
- src/TeacherAvailabilityPage.jsx
- src/TeacherCourseAssignmentsPage.jsx
- src/TeacherProfileApprovalsPage.jsx
- src/services/apiConfig.js
- backend/app.js
- backend/server.js
- backend/src/routes/*
- backend/src/controllers/*
- backend/src/middleware/authMiddleware.js
- backend/src/config/db.js
- backend/database/migrations/001 through 020
- backend/scripts/migrate.js, backend/scripts/migrationChecksum.js
- backend/src/controllers/studentTimetableController.js, studentSectionAllocationController.js, studentCourseSelectionController.js
- backend/tests/authMiddleware.test.js
- backend/tests/app.integration.test.js

Confirmed route families include authentication, students, teachers, courses, departments, semesters, academic years, student course selection, attendance, fees, results, examinations, exam results, leave, messages, password changes, timetable, timetable versions, academic structure and teacher availability.

Frontend production build: passed 2026-11-27 on an older commit; NOT re-run on 84ee539 (re-run npm run build locally).
Observed 2026-11-29: root .env.example (VITE_API_BASE only, tracked) was found deleted in the working tree and not staged; restore it with git restore .env.example.
Backend syntax check: 86 JavaScript files, 0 errors (2026-11-29, analysis sandbox).
Backend automated tests: 69/69 passed on the user's machine (2026-11-29, mocked DB). Earlier sandbox run: 60/60 before the migration checksum tests were added.
Live migration status (npm run db:migrate:status, 2026-11-29): 20 files, 20 recorded, 0 pending, all checksums OK.

## 5. Incomplete Work Register

Resolved 2026-12-01 (Block AP): the live academic data fix was applied after APPLY; npm run db:check:academic reports 0 rows. Status note 2026-11-30 (Block AO): the list below was written at 98cc2ee and is partly outdated. Migration 028 (users.role limited to admin, student, teacher) is done (work log Q). The live academic data fix (backend/scripts/academicDataFix.js: 16 departments without an active faculty, 2 courses in another department's semester, 5 TEST-label records) is recorded as prepared, not applied; its current live state must be re-checked read-only (npm run db:check:academic) and any fix approved before P2/P3 work, per section 9.

Refreshed 2026-11-29 against the master development plan (phases 1-15), at commit 98cc2ee plus the Phase 2 change.

P0 - data integrity and roles
- Live academic data not yet checked: run npm run db:check:academic (read-only) and review every FOUND line.
- users.role ENUM still allows 'superadmin' although the plan has exactly three roles and migration 023 removed the role row. Planned: migration 028 narrows the ENUM once the check confirms no such user.
- Test-label records (A-TEST, CSE-LAB-TEST reported earlier) may still exist in the live database; the check lists them. Remove only with explicit approval.

P1 - end-to-end workflows with live data (plan section 7)
- Phase 2 Academic Structure: API verified in the sandbox (see work log P); dependent dropdowns in the browser not verified.
- Phases 3-12: modules exist (see section 3) but admission, enrollment, class (timetable to attendance), examination-to-result and fee-to-receipt workflows have not been exercised end to end with real data. No timetable entries and no section assignments exist in the live database.

P2 - structure and hygiene
- Two server entry points: backend/server.js (npm start; startup DDL retired in Block BF after confirming backend/schema creates all 14 of those tables) and backend/safe-api-server.js (local); both load backend/app.js.
- Backend root holds dev-only scripts that write or delete rows (capacity-*.js, create-capacity-test-data.js, publish-capacity-*.js, seed.js). Never run on the live database; moving them under backend/scripts/dev-only needs approval.
- Public registration limits (decided 2026-12-01, Block BH): verify and submit each allow 5 attempts per registration ID and 100 per address in 15 minutes, so students on one campus network do not block each other; behind a reverse proxy set TRUST_PROXY (Block BF).
- Several active academic years (Block AS observation, not changed): student course selection always uses the active year with the latest start date, while registration approval lets the admin choose any active year. With two active years a student approved into the other one sees no approved courses on Course Selection. Live has one active year; decide whether only one year may be active.
- Result rules (decided 2026-12-01, Block BH): Quiz 10%, Midterm 30%, Final 50%, Practical 10%; a missing Quiz or Practical scales the others; a Supplementary replaces the Final; Midterm and Final (or Supplementary) are required for GPA. Decided 2026-12-02 (Block BP, Claude's default, to confirm): a part marked Exempted is not scored and the other parts carry its weight (an Exempted Final keeps the course out of GPA); several Quizzes are averaged; the 5-point grade scale in backend/src/utils/gradeScale.js is unchanged. Assumed by Claude, not confirmed by the user: the exact weights and the scaling rule (the user chose new weights but left the numbers to Claude).
- Fee policy (decided 2026-12-01, Block BH): a waiver or discount may lower the charge to zero, also on a paid invoice; money paid above the charge is a credit, shown on the invoice; a refund returns at most the credit and never reopens a balance (a payment reversal is not supported). Decided 2026-12-02 (Block BP, Claude's default, to confirm): a new invoice is raised only for an active student and cannot be due in the past.
- Large frontend files (App.jsx about 3,600 lines, StudentPortal.jsx about 2,100 lines); no refactor without a specific reason.

P3 - plan items: none left. Responsive review done in Block BP; all timetable plan items done (Block BO: automatic routine). Done in Block BN: drag-and-drop grid. Done in Block BM: one class on several days. Done in Block BL: Excel export. Done in Block BK: teacher reschedule requests. Done in Block BJ: timetable notifications. Done in Block BI: holiday calendar, teacher workload limit, copy a semester timetable into another year, print/PDF.
- Automatic routine (Block BO): rules chosen by the user (Sunday-Thursday, one-hour slots 08:00-15:00 with lunch 13:00-14:00, classes by credit, new Draft). Claude's reading, to confirm: a course under 2 credits or with "Lab" in its name is a lab of 3 hours once a week (so a 1-credit theory course is treated as a lab); a theory course meets round(credits) times, at most 5; classes are placed earliest first, so mornings fill before afternoons. The rules are in backend/src/utils/routineGenerator.js (ROUTINE_RULES).
- Timetable assumptions (Block BI, Claude's choice, to confirm): college default 20 teaching hours a week; holidays are college-wide (not per department); attendance already taken inside a new holiday is kept and only reported; printed routine starts on Saturday.

## 6. Duplicate and Cleanup Register

No duplicate source files confirmed in this recovery pass.
Historical cleanup removed prior backups/duplicates; do not repeat cleanup without fresh evidence.
Backend root contains temporary test helpers that write or delete DB rows (capacity-*.js, create-capacity-test-data.js, publish-capacity-*.js, scripts/*conflict_test.js). Do not run them against the live database. Do not remove any of them without explicit instruction.
backend/seed.js overwrites the password hash of admin@greenfield.edu and inserts a demo student on ON DUPLICATE KEY. Do not run it on the live database.
Do not remove any file based on age or naming alone.

## 7. Database Change Register

Migration directory: backend/database/migrations.
Current source inventory: 001–034, sequential, 34 SQL files (034 added in Block BK: seven nullable columns on timetable_change_requests; 033 added in Block BI: academic_holidays, teachers.max_weekly_hours, one system_settings row; additive); 001–031 applied on the live database (2026-11-29), 032 applied with the Phase 11 leave block after approval. Next new migration must be 035. Migration 028 (applied 2026-11-29): users.role ENUM narrowed to admin, student, teacher after a precheck found no other role.
Migration 025: drops the duplicate attendance unique key. 026 and 027: sixteen missing foreign keys after read-only orphan scans.
Migration 021: INSERT IGNORE of 11 module permissions (attendance, courses, departments, exam_marks, examinations, fees, leaves, messages, results.manage/publish, timetable) for the admin role.
Migration 022: fee_invoices gains status (Active/Cancelled), cancelled_at, cancel_reason (ADD COLUMN IF NOT EXISTS). Existing invoices become Active.
Migration 024: CREATE TABLE IF NOT EXISTS leave_requests, student_id nullable, teacher_id column and index (teacher leave requests). Additive, no rows changed.
Migration 023: CREATE TABLE IF NOT EXISTS exam_result_publications; deletes the superadmin role row only when no user holds it (no-op on live DB).
Migration 019: adds permissions academic_years.manage and semesters.manage to the admin role (INSERT IGNORE).
Migration 020: creates course_selection_requests and course_selection_request_items (IF NOT EXISTS).
Live status verified read-only on 2026-11-29: 20 files, 20 recorded, 0 pending (npm run db:migrate:status).
Applied by the user on the live DB on 2026-11-29: 021, 022, 023, 024. Status after 024: 24 files, 24 recorded, 0 pending.
Migration checksum drift (resolved in code, database untouched):
- 013 and 014 are recorded under swapped legacy names; content matches the current files. The existing alias logic in migrate.js handles this.
- 016 and 020 were recorded from LF files; the Windows working tree uses CRLF. Accepted as line-endings-only.
- 009, 017, 018 and 019 were applied from the earlier project folder. Their recorded checksums match the earlier folder's files (019's exact executed text is not recoverable), and the SQL is identical to the current files after ignoring BOM, line endings and trailing whitespace (verified read-only 2026-11-29).
- Resolution: backend/scripts/migrationChecksum.js accepts these four only while both the stored checksum and the current file's whitespace-insensitive checksum match pinned values. No schema_migrations row and no applied migration file was edited.
No migrations are approved or to be executed by this tracker.

Schema drift (found 2026-11-29; startup DDL retired in Block BF, backend/schema creates these tables on a fresh install): backend/server.js ran CREATE TABLE IF NOT EXISTS at startup for 14 tables that are not created by any migration: attendance_records, courses, examinations, fee_invoices, fee_payments, leave_requests, messages, results, teacher_courses, teacher_profile_requests, teachers, timetable_entries (plus attendance_sessions and teacher_profiles, which migrations also create). A new database cannot be rebuilt from migrations alone. The live database is the source of truth. safe-api-server.js does not run this startup DDL. Any fix needs a new reviewed migration after read-only comparison with the live schema; nothing is to be changed automatically.

## 8. Test Evidence Register

| Test ID | Date | Scope | Input / Scenario | Expected | Actual | Result | Cleanup |
|---|---|---|---|---|---|---|---|
| TEST-AUTH-001 | 2026-11-27 | Auth middleware | 19 authentication/role/permission scenarios | Correct allow/deny and safe DB errors | 19 passed | PASS | Mocked DB; no live records |
| TEST-HTTP-001 | 2026-11-27 | HTTP integration | Security headers, malformed JSON, oversized body, CORS, 404, protected routes, registration validation, timetable/academic structure auth | Correct HTTP status and protection | 8 passed | PASS | No live DB workflow |
| TEST-BUILD-001 | 2026-11-27 | Frontend build | npm run build | Production bundle builds | Exit code 0 | PASS | Generated dist output |
| TEST-SYNTAX-001 | 2026-11-27 | Backend syntax | node --check over 77 JS files | No syntax errors | 0 errors | PASS | No data changes |
| TEST-TIME-CAP-001 | 2026-11-27 | Timetable Create/Update resource validation | Section capacity, room capacity, lab-room requirement and valid lab room | Reject invalid cases and accept valid lab room | 5 passed | PASS | Fake DB connection; no live records |
| TEST-TIME-PUB-001 | 2026-11-27 | Timetable Publish resource validation | Section capacity, room capacity, lab-room compatibility | Return 409 and rollback; no commit | 3 passed | PASS | Fake DB connection; no live records |
| TEST-API-MAP-001 | 2026-11-29 | Frontend/API integration (static) | Compared frontend request paths with backend route files | Every request maps to a route | No missing endpoint found; runtime not exercised | PASS (static only) | Read-only inspection |
| TEST-STU-TT-001 | 2026-11-29 | Student timetable and section allocation | SQL scopes to student's department; allocation rejects missing body, missing section_id and bad enrollment id | 400 / scoped query | 5 passed (sandbox, mocked DB) | PASS | No live records |
| TEST-ALL-001 | 2026-11-29 | Full backend suite | npm test | All pass | 69/69 (user's local machine) | PASS | Mocked DB; no live records |
| TEST-MIG-001 | 2026-11-29 | Migration checksum verification | 9 unit tests: exact, LF/CRLF, BOM, SQL change rejected, pinned entries accepted only for current files | As described | 9 passed | PASS | Mocked; no DB |
| TEST-DB-LIVE-001 | 2026-11-29 | Live DB, read-only | Read-only scripts (READ ONLY session; SELECT/SHOW only) and npm run db:migrate:status | Schema, roles, permissions and migration history consistent | 20/20 migrations recorded, 36/36 expected tables, roles admin/student/teacher only, admin holds all checked permissions, no active student without department, no year/semester with two published versions | PASS | No writes performed |

Historical timetable conflict tests are reported in the previous handoff, but their exact current test output is not available in this recovery session. Do not count them as current verified evidence. Current capacity/lab controller-level evidence is recorded in TEST-TIME-CAP-001 and TEST-TIME-PUB-001.

## 9. Prioritized Roadmap

### P0 — Critical
1. Preserve and understand uncommitted backend app extraction and test files.
2. Reconcile frontend API base environment variables and Vite proxy.
3. Verify live DB migration status and schema read-only.
4. Verify capacity/lab validation and timetable publish safety.
5. Verify auth and role isolation across actual module APIs.
6. Fix any confirmed data-integrity or security defects.

### P1 — Core functionality
1. Complete module-by-module CRUD and validation checks.
2. Verify student registration/approval end-to-end.
3. Verify teacher profile and course assignment workflows.
4. Verify attendance, fees, results and examination workflows.
5. Verify leave, messages and academic structure workflows.
6. Verify timetable lifecycle and role-specific timetable access.

### P2 — User-facing functionality
1. Identify and implement missing student/teacher timetable experiences.
2. Identify missing reporting and dashboard workflows.
3. Identify export/print requirements and existing implementations.

### P3 — Enhancements
1. Recurring schedules.
2. Drag-and-drop and bulk scheduling.
3. Automatic timetable generation.
4. Additional notifications and UI polish.

Do not begin P2/P3 while P0 issues remain unresolved.

## 10. Timetable Acceptance Checklist

The following items are tracked individually in TIME-01 through TIME-41.
The next agreed capacity task is not considered complete merely because source code exists.

Capacity validation acceptance:
- Section must exist and be active.
- Enrollment count must be computed correctly.
- Section capacity must reject oversized enrollment.
- Room must exist and be active.
- Room capacity must reject insufficient capacity.
- Lab sessions must require a laboratory room.
- Non-lab sessions must follow supported room compatibility rules.
- Create and Update must enforce the rules.
- Publish must reject a version containing resource conflicts.
- Failed validation must not leave partial timetable writes.
- Existing published Version 1 must remain unchanged.
- Test records must be isolated and cleaned safely.

## 11. Execution Control

CURRENT TASK:
None. Block BP closed the master plan: every feature row is verified in the sandbox. Block BO applied on the user's PC 2026-12-02 (fff4c74).

LAST VERIFIED RESULT:
- Block BP: backend suite 327/327, production build passed; sandbox HTTP 73/73 and 34/34 (module walk); browser review of 68 page views at 390px and 1440px, all without side scroll.
- Block BO: backend suite 320/320, production build passed; sandbox HTTP 73/73 and 14/14 (automatic routine, including a clean publish of the generated Draft); built from the browser.
- Block BN: backend suite 315/315, production build passed; drag in the browser: a move saved, a clash refused with nothing changed, published grid not draggable, no side scroll at 390px.
- Block BM: backend suite 313/313, production build passed; sandbox HTTP 73/73, 27/27 and 10/10 (bulk add); multi-day add checked in the browser.
- Block BL: backend suite 310/310, production build passed; Excel files downloaded in the browser from the admin, teacher and student pages and opened with openpyxl and LibreOffice.
- Block BK: backend suite 308/308 (also with a reachable database: no rows written), production build passed; sandbox HTTP 73/73 (BI, BJ) and 27/27 (BK); request, approval and teacher view checked in the browser at 1440px and 390px.
- Block BJ: backend suite 304/304, production build passed; sandbox HTTP 73/73; student notifications page checked in the browser.
- Block BI: backend suite 300/300 (also with a reachable database: no rows written), production build passed; sandbox HTTP 63/63 on MariaDB 10.11 with migration 033; browser screenshots of admin, teacher and student pages at 1440px and 390px (no side scroll).
- Block BH: backend suite 288/288 (database unreachable), production build passed; sandbox fee policy 9/9 and Phase 10 70/70 (updated for the policy); per-ID registration limits checked live.
- wip/premium-redesign (b1b6863) is still local and not merged.

NEXT ACTION:
Confirm the defaults Claude chose (section 5: result weights, Exempted parts, Quiz average, fee invoice rules, workload default 20 hours, holiday and routine assumptions), then deploy on the chosen server following docs/PRODUCTION.md.

REQUIRED APPROVALS:
- Working rule (2026-11-29): every data or schema change is first run as a dry run and shown; it is applied only after the user approves it.
- Each migration is explained before it runs; it runs only through npm run db:migrate after a read-only precheck.
- Explicit approval before deleting or changing existing records.

Only one implementation task may be active at a time.
Update this file after every task using observed evidence.

## Live Database Verification — 2026-11-27 (historical, pre-019/020)

### Migration reconciliation
- Migration status: VERIFIED — READ ONLY.
- Total migration files: 18.
- Recorded: 18.
- Pending: 0.
- Migration 018: EXECUTED; checksum verified.
- Legacy records 013 and 014 resolved using exact SHA-256 matching, including LF/CRLF normalization for the user-sessions baseline.
- No migration SQL executed and no migration history rows modified.

### Live database schema
- sections.capacity: PRESENT.
- rooms.capacity: PRESENT.
- rooms.room_type: PRESENT.
- student_enrollments.section_id: PRESENT.
- timetable_entries.session_type: PRESENT.
- timetable_versions and timetable_entries: PRESENT.

### Live database records
- Published Version 1: ID 1, status published, title "CSE 2026-2027 Draft".
- Version 1 timetable entries: 0.
- Version 2: ID 4, status draft.
- Total timetable entries: 0.
- Sections: 1; rooms: 2; enrollments: 2.
- Section A-TEST: capacity 2; attached enrollments 0.
- Classroom CSE-ROOM-TEST: capacity 2.
- Laboratory CSE-LAB-TEST: capacity 2.
- Both active student enrollments have section_id NULL (UNASSIGNED).
- Existing resources have TEST labels; do not treat them as production-ready without review.

### Capacity and lab validation evidence
- Create/update isolated fake-DB tests: 5/5 PASS.
- Publish isolated fake-DB tests: 3/3 PASS.
- Combined controller-level tests: 8/8 PASS.
- Live schema verified, but real timetable/resource integration is NOT VERIFIED because no timetable entries exist and active enrollments are unassigned.
- Published Version 1 record exists, but it has no timetable entries. Preservation of actual published timetable content cannot be confirmed.

### Safety
- No migration executed.
- No database records changed.
- No timetable version modified.
- No cleanup or deletion performed.

### Current task disposition
- Section capacity, room capacity and lab-room compatibility: IMPLEMENTED — ISOLATED TESTS PASS; LIVE DATA VERIFICATION BLOCKED.
- Blocker: No populated timetable and no section-assigned active enrollments.
- Next action: Review the next timetable module's existing implementation and tracker roadmap before selecting one implementation task. Do not seed, assign, delete or modify real data without explicit approval.

## Live Database Verification — 2026-11-29 (read-only)

Database greenfield_college, MariaDB 10.11.16. Only SELECT/SHOW queries ran, in a READ ONLY session. Counts only; no personal data recorded here.

- Migrations: 20 files, 20 recorded, 0 pending; see section 7 for checksum findings.
- Tables: all 36 checked tables present (including those created only by server.js startup DDL); 55 tables in total.
- Roles: admin, student, teacher only. Users: admin 1, student 3, teacher 5. No superadmin role or user.
- Permissions: admin holds all ten checked permissions, including academic_years.manage and semesters.manage (migration 019 effect present).
- Students: Active 3, Inactive 6, Pending 4; registration approved 3, pending 4, rejected 6. Active students without department: 0.
- Teachers: 5, all Active and approved. teacher_courses: 7.
- Academic data: departments 17, courses 83, academic years 1, semesters 38, sections 1, rooms 2.
- Enrollments: 2 total, 2 active, 2 active without section. course_selections: 6 (all Selected). course_selection_requests: none.
- Timetable: version 1 published (department 1, year 1, semester 1), 0 entries; version 4 draft, 0 entries. No year/semester has more than one published version. No timetable entry without a version.

## Work Log — 2026-12-02 (Block BQ: portal redesign and learning modules)

- Student and teacher portals moved into a shared shell (src/portal: PortalShell, ui kit, SVG charts, light/dark theme, hash routing). Existing tabs and panels kept and restyled; teacher portal split from one long page into sidebar views.
- New: assignments and submissions, course materials, course announcements, student performance, anonymous course evaluation, admit card eligibility (fees due by exam start, attendance minimum 75%, admin override API), digital ID card with QR, student photo, transcript PDF, teacher password page.
- Migration 035 (additive: 7 tables, 2 system_settings rows). Routes in backend/src/routes/learningRoutes.js (/teacher/, /student/, /admin/). Uploads via multer to UPLOAD_DIR, served only through checked download routes.
- backend/scripts/demoSeed.js: demo data for an empty database only (refuses when any user exists).
- Evidence (sandbox, MariaDB 10.11): backend suite 338/338 (11 new tests in learningModules.test.js); production build passed; HTTP walk of every new endpoint incl. wrong-teacher 404, wrong file type, graded resubmission refused, duplicate evaluation 409; browser flow (teacher creates assignment and shares material, student submits and evaluates); all 32 portal pages at 390px without side scroll; light and dark screenshots.
- Block BR (same day): admin portal moved into the shared shell (dark mode included); new admin pages Learning Overview, Academic Rules, Admit Card Overrides, Help Center; migration 036 (course_prerequisites, registration.max_credits = 21, settings.manage seeded for admin); credit limit and prerequisites enforced on request and on approval (backend/src/utils/registrationRules.js); scripts/resetPassword.js. Evidence: backend suite 341/341; build passed; admin browser walk of 26 pages with no page error; admin UI flows (override, settings, prerequisite, help) and API checks (prerequisite refused, credit limit refused, loop and self-prerequisite refused).
- Block BS (same day, user's rules): semester progression (only the first semester not completed is open, later ones locked with courses hidden; registrations already in progress kept), automatic sections on approval (first section with a free seat, else the next code opens with registration.section_capacity = 40 seats, migration 037; admins notified to assign teachers and timetable), seats shown to the student; seats per section editable in Academic Rules. Evidence: backend suite 346/346; build passed; sandbox HTTP: Section A full -> approval opened Section B and placed the student; Semester 1 course not passed -> Semester 2 refused (403) and hidden.
- Block BT (same day, user's request): the administrator sets each student's current semester (migration 038, students.current_semester_id; admin page Student Semesters with bulk set per department; API /admin/student-semesters, students.update). When set, only that semester is open to the student; Automatic keeps the results-based rule. Evidence: backend suite 347/347; build passed; sandbox HTTP: set to Semester 1 -> Semester 2 locked and refused (403), other department's semester refused, bulk set, back to Automatic; admin page change in the browser.
- Block BU (same day, user's request): project clean-up and layout. Frontend moved to frontend/ (src, public, index.html, package.json, vite.config.js, .env.example, .oxlintrc.json); root now holds frontend/, backend/, docs/PRODUCTION.md, README and this tracker. Removed: 18 one-off capacity/publish/structure test helpers and backend/seed.js, backend/safe-api-server.js (second server entry), schema-audit-report.txt, both INSTALL-INSTRUCTIONS.txt (outdated; README replaces them), backend/scripts one-off 018/publish/timetable conflict helpers, unused frontend files (TeacherPortalContrast.css, TeacherProfile.css, assets/hero.png, public/icons.svg), outdated docs (CHANGELOG, DEVELOPMENT_NOTES, FRONTEND_REDESIGN, PROJECT_CLEANUP_REPORT). Every removed file was checked for references first; git history keeps them. Tests that read frontend sources now read frontend/src. Evidence: backend suite 347/347; frontend build from frontend/ passed.
- Claude's choices, to confirm: a section is per semester cohort (the data model has no per-course sections), so Section B covers every course of the semester; a semester with no courses counts as completed.
- Claude's choices, to confirm: grade scale left at the institution's 5-point scale (the prompt's 4.00 scale was not applied); admit card counts invoices due on or before the exam's first day; evaluation results hidden below 3 answers; a prerequisite counts as passed with any grade other than F.

<!-- TRACKER-UPDATE-2026-11-29-B -->
## Work Log — 2026-11-29 (migrations 021–023)

| Commit | Change | Evidence |
|---|---|---|
| 43529c5 | Migration 021 permission seed, permissionSeedCoverage.test.js, dashboard shows active students, active approved teachers, pending approvals, pending leaves, outstanding fees | 71/71 tests, build passed |
| 725ba3a | Migration 022, fee invoices are cancelled instead of deleted; invoices with payments cannot be cancelled (409); cancelled invoices accept no payments and have due 0; audit FEE_INVOICE_CANCELLED | 74/74 tests |
| 6bb7c86 | GET /api/student/examinations scoped to the student's selected courses and active enrollment; Student Exams tab uses it | 77/77 tests |
| d8e927c | Teacher exam marks: /api/teachers/me/exam-courses, students, marks (PUT). Only assigned courses, only enrolled students, max marks enforced, locked after publication. Migration 023 | 85/85 tests, build passed |

Known issue resolved: patch_marks.js was run twice and duplicated imports, routes and the TeacherMarksPanel mount in teacherRoutes.js and TeacherPortal.jsx (app.integration.test.js failed with a duplicate declaration). Fixed with git restore to HEAD d8e927c. Patch scripts must not be re-run.

Open items:
- Student Exams and Teacher Exam marks need a live check after an examination with a course exists (none exists in the live DB yet).
- Result approval/grading rules (Phase 9) are not implemented; inspect existing institutional rules before building.
- Academic Structure routes use requireRole("admin") without a permission key (decision pending).
- Teacher availability page exists but is not in the sidebar (decision pending).
- 12 tables are still created only by server.js DDL; exam_result_publications is now covered by migration 023.
- Teacher-side attendance, leave and message workflows not yet re-verified.
- Nothing pushed to origin/main yet.

<!-- TRACKER-UPDATE-2026-11-29-C -->
## Work Log — 2026-11-29 (teacher workflows, decisions)

| Commit | Change | Evidence |
|---|---|---|
| ee78d73 | Admin message to "staff" is delivered to teacher accounts (the system has no staff role); GET /api/teachers/me/messages and a Messages section in the Teacher Portal; admin audience label "All teachers" | 89/89 tests, build passed |
| 3844f06 | Teacher leave requests: migration 024, /api/teachers/me/leaves (list, create, cancel own pending), Leave section in the Teacher Portal, admin Leave Requests page shows teacher requests | 94/94 tests, build passed, migration 024 applied (24/24) |

Verified by code review (not exercised live): teacher attendance is scoped to the teacher's own active assignment and enrolled active students, saved in a transaction.

Decisions:
- Academic Structure routes stay admin-only (router.use requireAuth + requireRole admin). The system has exactly three roles and no other role manages academic structure, so no permission key is added.
- The users.role enum still contains superadmin (migration 011 verification checks it). The superadmin roles row is removed by migration 023 only when no user holds it.

Remaining before the project can be called complete (no production-readiness claim yet):
- Live end-to-end check of exam flow: create an examination with a course, teacher enters marks, student sees the exam.
- Phase 9 results: result approval and grading rules (inspect institutional rules first).
- Phase 6/7 live check: timetable entries and section allocation do not exist in the live DB.
- Teacher availability page: added to the admin sidebar (decision below).
- Phase 13/14: UI consistency pass and security review.
- Tables still created only by server.js DDL: see section 7.

<!-- TRACKER-UPDATE-2026-11-29-D -->
## Work Log — 2026-11-29 (results integration, sidebar, security scan)

| Commit | Change | Evidence |
|---|---|---|
| f4ae2bb | GET /api/my/results now also returns results of published, non-cancelled examinations (exam_results joined with exam_result_publications), graded with the existing institutional grade scale; no duplicate course+semester. Closes the marks > publish > student visibility gap | 98/98 tests, build passed |
| next | Teacher Availability added to the admin sidebar (route is admin + teachers.manage guarded) | build passed |

Decisions:
- Teacher Availability stays: the Master Plan lists it in the Admin portal and timetable validation depends on it.
- Grading uses the scale already in the code (80 A+ 5.0, 70 A 4.0, 60 A- 3.5, 50 B 3.0, 40 C 2.0, 33 D 1.0, below F). The same scale is duplicated in resultController, examResultController, examResultsWorkflowController and utils/publishedExamResults; now consolidated into backend/src/utils/gradeScale.js (see work log E).

Security scan (read-only, code review, not a penetration test): bcrypt with 12 rounds for password changes, JWT_SECRET required at startup, login throttling over 15 minutes using login_logs, helmet and CORS configured, no string-interpolated SQL found in controllers. Not yet reviewed: frontend route protection, input validation of every controller, audit log coverage.

<!-- TRACKER-UPDATE-2026-11-29-E -->
## Work Log — 2026-11-29 (grade scale consolidation)

The institutional grade scale existed as four copies (resultController, examResultController, examResultsWorkflowController, utils/publishedExamResults). It now lives only in backend/src/utils/gradeScale.js and the four files import it. Values and behaviour are unchanged. backend/tests/gradeScale.test.js checks the scale boundaries and fails if a controller or util declares its own GRADE_SCALE again.

<!-- TRACKER-UPDATE-2026-11-29-F -->
## Work Log — 2026-11-29 (Phase 14: authorization and session handling)

Route authorization audit (behavioural, run against every router with no permissions granted): a student or teacher reaches only self-service routes (/my/*, /me/*, /student/*, /teacher/*, login, logout, change-password, message read) and shared read-only reference lists (courses, departments, semesters). No admin route is reachable without a role or permission guard. Public routes are only login and the three registration routes (rate limited). backend/tests/routeAccess.test.js now enforces this and fails if a new route is added without a guard.

Session handling: the frontend handled an expired token (401) in some places and not in others (most Student Portal calls had no handling). src/services/sessionGuard.js, installed in main.jsx, now ends the session for every authenticated API call that returns 401: it clears the stored login and returns to the sign-in screen. Login and logout calls are excluded.

Still not reviewed in Phase 14: per-controller input validation and audit log coverage for every write action, responsive layout check, deployment configuration.

<!-- TRACKER-UPDATE-2026-11-29-G -->
## Work Log — 2026-11-29 (Phase 14: audit log coverage)

Audit coverage review of all write routes (POST, PUT, PATCH, DELETE): 66 of 80 already wrote audit entries. Six business actions did not and now do: admin attendance save (ATTENDANCE_SAVED), teacher attendance save (TEACHER_ATTENDANCE_SAVED), examination update (EXAMINATION_UPDATED), course selection approve and reject (COURSE_SELECTION_APPROVED, COURSE_SELECTION_REJECTED), student section allocation (STUDENT_SECTION_ASSIGNED, STUDENT_SECTION_CLEARED). Attendance entries store the date, student count and status counts, not every student. backend/tests/auditCoverage.test.js fails if one of these handlers stops writing an audit entry.

Deliberately not audited: login and logout (recorded in login_logs and sessions), registration verify (no data written), student course selection submission and teacher profile change submission (self-service requests; their review is audited). Registration approve and reject are audited through an injected logger.

Still not reviewed in Phase 14: per-controller input validation, responsive layout check, deployment configuration.

<!-- TRACKER-UPDATE-2026-11-29-H -->
## Work Log — 2026-11-29 (Phase 14 validation review, Phase 15 deployment documentation)

Input validation review (code review plus a scan of every write handler): no critical gap found. Handlers delegate to validators (whitelists for status and type values, integer and date checks, assigned-scope checks). Object or array values in a JSON body do not become SQL: mysql2 turns an object into the text [object Object] and an array into a syntax error. Minor and not changed: free-text fields have no explicit length cap in most handlers, so an over-long value returns a database error (500) instead of a 400.

Defect fixed: scripts/migrate.js used DB_PORT but backend/src/config/db.js did not, so the running application could not connect to a MySQL server on a non-default port. db.js now passes DB_PORT (default 3306); backend/tests/dbConfig.test.js covers it.

Documentation: backend/.env.example now lists DB_PORT, PORT, NODE_ENV and FRONTEND_URL. README has a Migrations and deployment section (migration commands, environment variables, frontend build variable, release checks, known limitation).

Open for production readiness: a baseline schema is not in the migration files (users, students and the tables created by backend/server.js are absent), so a new database cannot be built from migrations alone. Capturing it needs a schema-only dump of the live database (read-only, no data). Browser verification of exam, result, timetable, leave and message flows with live data, and a responsive layout check, are not done. Production readiness is not claimed.

<!-- TRACKER-UPDATE-2026-11-29-I -->
## Work Log — 2026-11-29 (Phase 15: baseline schema captured)

backend/schema/baseline_schema.sql holds the full live schema (55 tables, 82 foreign keys, migrations 001-024 applied), generated read-only with SHOW CREATE TABLE, ordered so every table is created after the tables it references, with live AUTO_INCREMENT counters removed and no data. Checked on a fresh MariaDB 10.11 with foreign key checks on: it builds all 55 tables, a second run changes nothing, and the resulting schema is identical to the live one. backend/tests/baselineSchema.test.js fails if the order breaks, a table is duplicated, or anything other than CREATE TABLE is added.

Not yet wired into the migration runner: placed as 025 it would run after 001-024, which already fail on an empty database, so it cannot simply be the next numbered migration. The fresh-install path (load the baseline, then record 001-024 as baseline in schema_migrations) depends on how scripts/migrate.js computes checksums and is the next step.

Schema observations, not changed: attendance_records has two identical unique keys (unique_attendance_session_student, unique_student_session); leave_requests, messages, course_selection_requests, teacher_profile_requests, exam_results.student_id, users.student_id and timetable_entries.course_id/teacher_id have no foreign keys.

<!-- TRACKER-UPDATE-2026-11-29-J -->
## Work Log — 2026-11-29 (Phase 15: fresh install from the baseline)

A new database can now be built without the migration files' history: `node scripts/migrate.js fresh-install` (from backend) refuses any database that already has tables, loads backend/schema/baseline_schema.sql (55 tables), baseline_triggers.sql (the teacher_courses normalize triggers from migration 017, which SHOW CREATE TABLE does not include; DEFINER removed so they work on another server) and baseline_reference_data.sql (roles, permissions, role_permissions only), then records migrations 001-024 in schema_migrations as baseline with the runner's own checksum. Later migrations run with the normal migrate command. The generator stopped if the database had views, routines or events, or if a migration seeds any other table; neither was the case.

Checked in the sandbox with the real migrate.js on MariaDB 10.11, with LF and with CRLF files: fresh-install builds 55 tables, 2 triggers and the reference rows; status shows 24 recorded, 0 pending; migrate says up to date; a second fresh-install is refused; a new 025 migration applies normally afterwards; the insert trigger fills normalized_section. backend/tests/freshInstall.test.js keeps the trigger and reference files portable and BASELINE_COVERS in step with the baseline header.

Not covered: fresh-install does not create the first admin account, and it has not been run against a real empty database on this machine. When a migration after 024 is added, the baseline stays valid (it records only 001-024); regenerate it only if a later fresh install should skip those too.

<!-- TRACKER-UPDATE-2026-11-29-K -->
## Work Log — 2026-11-29 (Phase 15: first admin account)

backend/scripts/createAdmin.js creates the first admin account on a new installation: `node scripts/createAdmin.js <email>`. It refuses before asking for a password if any admin or superadmin user exists, or if the email is taken. It picks the admin-type role with the most permissions in the roles table, asks for the password twice at a hidden prompt (at least 10 characters with upper case, lower case and a digit), stores a bcrypt hash (cost 12, using the backend's bcrypt or bcryptjs), and writes an ADMIN_BOOTSTRAPPED audit entry in the same transaction. Checked in the sandbox after fresh-install: account created and hash verified, second run refused, weak or mismatched or empty password and bad email write nothing, password not echoed in a terminal. On the live database it refuses because an admin exists (no change). backend/tests/createAdmin.test.js covers role choice and password rules.

Not verified: whether the login code needs anything beyond the users row for an admin (for example a staff profile); signing in with a fresh-install admin has not been tried.

<!-- TRACKER-UPDATE-2026-11-29-L -->
## Work Log — 2026-11-29 (migrations 025 and 026: attendance key, missing foreign keys)

025: attendance_records had two identical unique keys on (attendance_session_id, student_id). backend/server.js checks for unique_student_session at startup and re-adds it when missing, so that key stays and the duplicate unique_attendance_session_student is dropped (DROP INDEX IF EXISTS). Duplicate attendance rows are still rejected.

026: twelve foreign keys added after a read-only scan of the live database found no orphan rows: messages.sender_id and recipient_id -> users (cascade), course_selection_requests.student_id -> students (cascade), academic_year_id and semester_id (restrict), reviewed_by -> users (set null), course_selection_request_items.course_id -> courses (restrict), teacher_profile_requests.reviewed_by -> users (set null), exam_results.student_id -> students (cascade), users.student_id -> students (set null, so deleting a student is never blocked by the user's notifications), leave_requests.student_id -> students (cascade), timetable_entries.course_id -> courses (restrict). All use FOREIGN KEY IF NOT EXISTS, so a re-run is harmless. The same orphan and duplicate-key checks ran again just before migrating.

Checked in the sandbox on MariaDB 10.11: both migrations apply twice without error; fresh-install then migrate gives 26 recorded and 94 foreign keys; deleting a student sets users.student_id to NULL and removes leave rows without being blocked; deleting a user removes messages addressed to it; a message from a non-existent sender is rejected; broadcast messages with a NULL recipient still work. backend/tests/migrations025_026.test.js keeps 025 on the key server.js does not manage and 026 to re-runnable ADD CONSTRAINT statements only.

Deferred: leave_requests.teacher_id, teacher_profile_requests.teacher_id, timetable_entries.teacher_id and exam_results.entered_by. The data has no orphans, but whether the code stores teachers.id or users.id there is not yet confirmed.

<!-- TRACKER-UPDATE-2026-11-29-M -->
## Work Log — 2026-11-29 (migration 025 was not in git)

Defect fixed: commit b30ddb5 left out backend/database/migrations/025_drop_duplicate_attendance_unique_key.sql because the .gitignore rule *duplicate* (line 62) matched its name. A fresh clone therefore had 026 without 025, and the migration runner stops on that sequence gap. .gitignore now ends with !backend/database/migrations/*.sql, so no rule can hide a migration file again; other files matching *duplicate* stay ignored. backend/tests/migrationsTracked.test.js fails if any migration file on disk is not tracked by git.

Foreign keys still deferred: leave_requests.teacher_id, teacher_profile_requests.teacher_id, timetable_entries.teacher_id and exam_results.entered_by. A precheck stopped migration 027 because req.teacher is set in authMiddleware.js without reading the teachers table (it likely comes from the login token), so the source of these ids is being confirmed first.

<!-- TRACKER-UPDATE-2026-11-29-N -->
## Work Log — 2026-11-29 (migration 027: last four foreign keys)

027 adds the four foreign keys deferred from 026, after confirming from the code where each id comes from: the login token's teacherId is teachers.id (authController), requireTeacher sets req.teacher.id from it (authMiddleware), and the teacher leave, profile request and timetable code store that id; every marks controller stores req.user.id. exam_results.entered_by -> users (set null), leave_requests.teacher_id -> teachers (cascade), teacher_profile_requests.teacher_id -> teachers (cascade), timetable_entries.teacher_id -> teachers (restrict, like teacher_courses). A precheck verified those six code facts and found no orphan rows before migrating. Checked in the sandbox: applies twice without error, fresh-install then migrate gives 98 foreign keys, deleting a teacher removes their leave rows and profile requests, a timetable entry with an unknown teacher is rejected. backend/tests/migration027.test.js pins the four constraints.

The schema review from the baseline capture is complete: duplicate key removed (025) and all sixteen missing foreign keys added (026, 027).

<!-- TRACKER-UPDATE-2026-11-29-O -->
## Work Log — 2026-11-29 (over-long input answers 400, not 500)

The validation review found that free-text fields have no length cap, so an over-long value made MariaDB reject the write and the controller answered 500. backend/src/middleware/dbInputErrors.js fixes this in one place without changing any controller: the pool from config/db.js is wrapped (callback queries, promise queries and transaction connections, both styles), and when MariaDB rejects a value as too long, out of range or of the wrong type, the error is remembered for that request. If the controller then answers with a 5xx status, the answer becomes 400 with a message naming the column (for example: The value for reason is too long.). Any other database error still answers 500. Installed right after app.use(express.json(...)) in the server file.

Checked in the sandbox with Express and mysql2 against MariaDB 10.11 in strict mode: a 70,000-character leave reason (nested callback query), a 300-character message subject (promise transaction), a too-long room code and a negative unsigned capacity (callback connection) all answer 400; normal requests answer 200; a SQL syntax error still answers 500; four parallel requests do not affect each other. backend/tests/dbInputErrors.test.js covers the same cases without a database and checks the server installs it.

Not changed: forms still have no client-side length limits, and values longer than the JSON body limit are rejected by Express before reaching this code.

<!-- TRACKER-UPDATE-2026-11-29-P -->
## Work Log — 2026-11-29 (Phase 2: Academic Structure verified, one department create path)

Sandbox integration run: backend/app.js against MariaDB 10.11 built by fresh-install from the live baseline (real roles and 23 permissions) plus 025-027, admin created with createAdmin.js. 39/39 HTTP checks passed: faculty, department, academic year, semester, program, batch, section and room creation; duplicate code 409; missing or unknown faculty 400; section with a semester of another department 400 (create and update); zero duration and negative capacity 400; invalid room type 400; deactivating a faculty or program that still has active children 409 (PATCH and PUT); bottom-up deactivation and reactivation; repeated deactivation is idempotent; lists for all six resources; no token 401; over-long name 400; audit entries written for every write.

Defect fixed: POST /api/departments (older path, not used by the frontend) created departments without a faculty, breaking Faculty -> Department. It now uses the Academic Structure create (active faculty required, same duplicate and audit handling) behind the same departments.manage permission, and the duplicate createDepartment implementation is removed. Verified over HTTP: no faculty 400, unknown faculty 400, active faculty 201, duplicate 409. backend/tests/departmentCreate.test.js.

Defect fixed: the admin header and profile menu showed the role as "Administrator" with literal quote marks (src/App.jsx).

Plan alignment: backend/scripts/createAdmin.js now only uses the admin role (exactly three roles).

Decision: Academic Structure routes keep requireRole("admin"). There is no academic structure permission key, the plan has one administrative role, and that role holds every permission, so a permission check would not change who can act.

New: backend/scripts/academicIntegrityCheck.js (npm run db:check:academic), a read-only check of the live hierarchy (departments without an active faculty, semesters/programs/batches/sections under inactive parents, sections or enrollments or teacher assignments pointing at another department's or semester's records, courses whose semester is in another department, active students without a department, users with a role outside the three, records whose code contains TEST). It runs in a READ ONLY transaction; backend/tests/integrityCheck.test.js enforces that.

<!-- TRACKER-UPDATE-2026-11-29-Q -->
## Work Log — 2026-11-29 (live integrity results, migration 028, Phase 3 admission verified, course semester rule)

Live npm run db:check:academic (read-only, after ed91821): 16 active departments without an active faculty (created before faculties existed or through the old department path), 2 courses whose semester belongs to another department (ENG-101, EEE-201), 5 test-label records (program BSCS-CSE-TEST, batch CSE-2026-TEST, section A-TEST, rooms CSE-LAB-TEST and CSE-ROOM-TEST). All other checks passed, including no user outside the three roles. No data changed; fixes need a decision per record.

Migration 028: users.role ENUM('admin','student','teacher'). Precheck: no user holds another role. Sandbox: applies after fresh-install, and inserting a superadmin user is then rejected.

Defect fixed (root cause of the 2 live course rows): POST and PUT /api/courses accepted a semester of another department. backend/src/controllers/courseController.js now checks that the semester belongs to the course's department and that a semester is not set without a department. Sandbox HTTP: other department 400, no department 400, matching 201/200. backend/tests/courseContext.test.js.

Phase 3 student and teacher admission, sandbox HTTP against backend/app.js: admin issues IDs (401 without login); public options; verify with wrong code and revoked ID rejected; submit rejects short password, course of another department and a reused code; login refused before approval (403); approval rejects a semester that does not match the course and a second approval (409); approval creates the enrollment and course selection; the student logs in, reads /me and the own timetable, cannot read admin lists (403); section allocation accepts a valid section and rejects a missing one; rejection suspends the account; teacher registration, approval with course assignment, login and own profile; teacher cannot issue IDs (403). Registration submit is rate limited to 5 attempts per 15 minutes per IP (observed 429).

<!-- TRACKER-UPDATE-2026-11-29-R -->
## Work Log — 2026-11-29 (Phase 2 completion: data fix prepared, dependent dropdowns)

Plan alignment note: Phase 3 admission was tested (work log Q) before Phase 2 was finished, and migration 028 was explained and applied in the same step. From here Phase 2 is finished first, and data or schema changes are dry-run, then applied after approval.

Live detail report (read-only): the only faculty is FAC-ENG-TEST "Faculty of Engineering (TEST)"; the 16 departments without a faculty include TE and TEXT, both named Textile Engineering (TE unused); ENG-101 (English) sits in CSE semester 1 and EEE-201 in CSE semester 2, both selected by students and EEE-201 used by an examination; the five TEST-label records have no enrollments, assignments or timetable entries.

Prepared, not applied: backend/scripts/academicDataFix.js (npm run db:fix:academic). Dry run by default (changes made in a transaction, printed, rolled back); --apply commits. Proposed: rename FAC-ENG-TEST to FENG Faculty of Engineering; add FBUS Faculty of Business, FAH Faculty of Arts and Humanities, FSCI Faculty of Science; assign the 16 departments (engineering and computing to FENG, BBA to FBUS, ENG to FAH, MATH and PHY to FSCI); set the unused duplicate TE Inactive; give ENG-101 and EEE-201 the department of the semester they are offered in (CSE), as registration approval requires; set the five TEST records Inactive (not deleted). Every step checks the current value first and stops with no change if a record differs; every change writes an audit entry. Sandbox, on data shaped like the live report: dry run leaves the database unchanged, apply leaves 0 integrity findings, a second apply changes nothing, and a changed record stops the run with nothing kept. backend/tests/academicDataFix.test.js.

npm run db:check:academic now reports only active TEST-label records, so deactivated test records are kept as history without being reported.

Defect fixed (Phase 2 dependent data): the Academic Structure form selects listed inactive records, and the Section form listed every department's semesters, each labelled only Semester N. src/academicStructureOptions.mjs now offers active records (plus the value a record already holds), limits the Section form's semesters to the department of the selected batch's program, and labels semesters with their department code (for example CSE - Semester 1). backend/tests/academicStructureOptions.test.js; frontend build passes.

<!-- TRACKER-UPDATE-2026-11-29-S -->
## Work Log — 2026-11-29 (Phase 4: course selection and enrollment)

Sandbox HTTP against backend/app.js (fresh-install database, admin, CSE and EEE departments, two CSE semesters, courses per semester, student registered and approved): the student sees only the own department's active semesters with their courses; requests with another department's course, another semester's course, another department's semester or no course are 400; a second pending request for the same semester is 409; students cannot open the admin list (403); approval creates the course selections and the active enrollment, and a second review is 409 (approve) or 404 (reject); unknown request 404.

Defect fixed: a request could include courses the student had already selected this academic year (registration approval selects the registration course, and the portal re-sends the ticked courses), so the same course was requested and approved again. Already selected courses are now left out of the request; a request with only already selected courses is 409. The portal flow is unchanged.

Defect fixed: rejecting a request kept no reason, so the student only saw a generic message. The admin page now asks for an optional reason (at most 500 characters, validated by the API), it is stored in course_selection_requests.remarks and the audit entry, and the student portal shows it under the rejection notice.

backend/tests/courseSelectionDuplicates.test.js. Not established by the plan's data yet: course capacity and prerequisite rules (no capacity or prerequisite columns exist for courses).

<!-- TRACKER-UPDATE-2026-11-29-T -->
## Work Log — 2026-11-29 (Phase 5: teacher course and section assignment)

Defect fixed: teacher course assignments stored the section as free text and never set teacher_courses.section_id, so an assignment was not linked to an Academic Structure section and any text was accepted. The plan requires teachers to be assigned to valid courses and sections.

backend/src/controllers/teacherController.js: POST /api/teachers/:id/assign-course and PUT /api/teachers/course-assignments/:assignmentId take section_id. The section must exist, be Active and belong to the assignment's semester (a semester is required first); its code is stored in teacher_courses.section for existing reports. Free text without section_id is 400. An update that keeps a section re-checks it against a new semester. Older free-text sections are kept until an administrator chooses a section; section_id null clears the section. Reactivating an inactive duplicate also sets section_id. The list returns section_id; audit entries include it.

src/TeacherCourseAssignmentsPage.jsx: the Section field is a select of the semester's active sections (code and name), reset when the semester changes; an older free-text section shows as "Keep ... (not linked)".

Sandbox HTTP against backend/app.js (fresh-install database): free text 400, another semester's section 400, unknown section 400, section without semester 400, inactive section 400, valid section 201 with section_id stored, duplicate 409, move to another semester keeping the old section 400, status-only update keeps the section, a legacy free-text row keeps its text, teacher cannot assign (403), teacher reads own courses (200). backend/tests/teacherAssignmentSection.test.js; frontend build passes.

.gitignore: backend/tests/*.test.js is always tracked (the *duplicate* rule had hidden courseSelectionDuplicates.test.js from f3a3ef3); backend/tests/migrationsTracked.test.js now also checks the test files.

<!-- TRACKER-UPDATE-2026-11-29-U -->
## Work Log — 2026-11-29 (Phase 5: teacher status, profile approval, availability)

Defect fixed: the Teachers page Delete button opened a dialog that called an undefined deleteTeacher function, so the admin page failed. The backend delete first removed all course assignments and then the teacher, outside a transaction; a teacher with timetable entries or an approved profile then failed with 500 after the assignments were already gone. DELETE /api/teachers/:id now runs in one transaction and refuses (409) a teacher with a login account or any course assignment, timetable entry, availability, leave, profile request, approved profile, document or qualification, naming what is kept. The dialog offers Set Inactive (sign-in stops, history stays) and Delete permanently (only for a record with nothing attached).

Defect fixed: editing a teacher's email changed teachers.email but not the login account, and login matches the two, so the teacher could no longer sign in. The update now runs in a transaction, refuses an email used by another account (409) and updates users.email with it.

Defect fixed: the Department field was free text and did not update teachers.department_id. It is now a select of active departments; the API takes departmentId and stores the department name and id. The teacher ID (issued at registration) cannot be changed (400). Only an approved teacher can be set Active (400). Fields left out keep their value, so a status-only change works. The teacher list shows only active assignments, each course once, and returns department_id.

Defect fixed: the teacher portal is built to show the latest profile decision and the admin note, but the API returned only a pending request, so a rejection note never reached the teacher. GET /api/teachers/me/profile now returns the latest request.

Defect fixed: availability accepted times such as 25:00 or 09:75. Times must now be real clock times (00:00 to 23:59).

Defect fixed: two sign-ins of one account within the same second produced the same token and a duplicate session hash (500). Each token now carries a random jti.

Sandbox HTTP against backend/app.js (fresh-install database), 31 checks: teacher ID change 400, free-text or unknown department 400, email of another account 409, pending teacher set Active 400, department and email change stored on both records and the teacher signs in with the new email, status-only Inactive stops requests and sign-in (403) and Active restores them, delete with a login account 409, delete of an empty record 200 then 404, profile submit 201 and second pending 409, reject with note 200 and the teacher sees Rejected with the note, review again 404, resubmit and approve updates the teacher's name and phone, availability create, overlap 409, 25:00 and 09:75 400, teacher cannot manage availability 403, availability for an inactive teacher 400. backend/tests/teacherManagement.test.js; frontend build passes.

<!-- TRACKER-UPDATE-2026-11-29-V -->
## Work Log — 2026-11-29 (Phase 6: timetable course, teacher and cross-timetable rules)

Sandbox HTTP on the code before this change (fresh-install database, CSE and EEE, two CSE semesters, sections, rooms, two approved teachers): an entry of a draft accepted another department's course, another semester's course and a teacher with no assignment for the course or section; conflicts were checked only inside one version, so a teacher or room already used at the same time by another published timetable (another semester or department) was accepted at entry time and at publish; publish did not re-check assignments; and the teacher's own timetable listed draft and archived entries.

Fixed (new backend/src/utils/timetableRules.js, used by backend/src/controllers/timetableController.js and timetableVersionController.js): an entry of a version must use a course of the version's department and semester, a section of the version's semester, year and department, and a teacher with an active, approved teacher record and an active assignment for that course in the version's year and semester (matching the section when the assignment names one); a teacher needs a course. The matching assignment is stored in timetable_entries.teacher_course_id. Create and update also refuse (409) a teacher or room overlapping a class of another published timetable on the same day and overlapping dates; the published version of the same department, year and semester is not compared because publishing replaces it. Publish re-checks every entry for both rules and lists the entries that fail. Legacy entries without a version keep the earlier rules.

backend/src/controllers/teacherController.js: GET /api/teachers/me/timetable lists only published (or unversioned) entries in effect today, with section and session type.

src/AdminModules.jsx (Timetable): the course list shows the version's courses, the teacher list the teachers assigned to the chosen course (and section), and the section list the version semester's active sections.

Sandbox HTTP after the change, 29 checks: version with another department's semester 400; other department's course, other semester's course, unassigned teacher, other section, section of another semester, teacher without course 400; valid entry stores teacher_course_id; same-version teacher and section overlaps 409; publish; adding to a published version 409; another semester's draft using the same teacher or room at the same time 409 (create and update); publish after the assignment was withdrawn 409 (course_assignment); publish with a room overlap against a published timetable 409 (published_room); a new draft of the same semester may reuse the slot and publishing it archives the old version; the teacher timetable omits the draft. backend/tests/timetableRules.test.js; frontend build passes.

<!-- TRACKER-UPDATE-2026-11-29-W -->
## Work Log — 2026-11-29 (Phase 6: drafts, effective dates, student timetable)

Sandbox HTTP on the code before this change (server in Asia/Dhaka): the Timetable page could create a draft only from an already selected version, so a department, year and semester without any version could only use the legacy timetable; a new draft started empty, so changing a published timetable meant entering every class again; a version could be created for an inactive department or semester; entry dates such as 2026-02-31 or dates outside the academic year were accepted; and the entry list returned dates as UTC timestamps (2026-03-01 became 2026-02-28T18:00:00.000Z), so editing a dated entry failed with 400 and the form showed the wrong day. The entry form had no date fields.

Fixed: POST /api/timetable/versions accepts copy_from_version_id (a version of the same department, year and semester; 400 otherwise) and copies its entries into the new draft in the same transaction (copied_entries in the response, audit entry); versions are created only for an active department and semester. Entry dates must be real calendar dates and, for a versioned entry, fall within the version's academic year. The entry list returns effective_from and effective_until as YYYY-MM-DD. src/AdminModules.jsx: New timetable (choose department, academic year, semester) creates the first draft of a scope; New Draft copies the selected version; the entry form has Effective from and Effective until.

Student timetable rechecked (backend/src/controllers/studentTimetableController.js, unchanged): a student in section A sees the published classes of section A and those without a section, not section B, and not classes outside their dates or in draft or archived versions.

Sandbox HTTP after the change (server in Asia/Dhaka), 20 checks: inactive department 400; first draft 201; 2026-02-31, a date after or before the academic year 400; entries with sections and dates; dates returned as 2026-03-01 and 2026-06-30 and the edit with them 200; publish; copy from another semester's version 400; copy of the published version copies 3 entries with sections, teachers, assignment links and dates; edit and publish the copy (the previous version is archived); approved student allocated to section A sees only the Monday section A class. backend/tests/timetableDraftsAndDates.test.js; frontend build passes.

<!-- TRACKER-UPDATE-2026-11-29-X -->
## Work Log — 2026-11-29 (Phase 7: teacher class attendance and student attendance view)

Sandbox HTTP on the code before this change (two sections of CSE-101, one teacher per section, a published timetable with the section A class on Monday): the section A teacher's class list included the section B student and could mark them; attendance was accepted for a future date, for a day without a class in the timetable, and for any past date with no limit; and an administrator's general mark on the same day added a second row for the student in the class list (the next save then failed as a duplicate student) and was shown as the class status. The student attendance view gave one status per date without the course, so several classes on one day overwrote each other.

Fixed in backend/src/controllers/attendanceController.js: the class list and the save use one roster (students who selected the course in the assignment's year and semester, with an active enrollment, in the assignment's section when it names one). Saves refuse future dates (400) and dates older than 7 days (403, an administrator corrects those); when the course has classes in a published timetable on that date, the weekday must be one of them (400). A save holds a lock for the class and day, so parallel saves keep one session (sandbox: 5 parallel saves, 1 session). Changed marks are listed in the audit entry (from and to). The class list shows only this class's marks. GET /api/my/attendance returns each record with its course. src/StudentPortal.jsx: a day shows its lowest status and each class is listed with its course; src/TeacherPortal.jsx: the date picker stops at today.

Still to do in Phase 7: administrator correction of older class attendance with a reason, and the attendance report page (GET /api/attendance/report exists but no page uses it).

Sandbox HTTP after the change: section A roster has only the section A student, marking a section B student 403, another teacher's assignment 403, future date 400, Tuesday 400, older than 7 days 403, 5 parallel saves 200 with 1 session, a correction reports 1 change and the audit entry lists Present to Late, the class list stays one row after a general mark, the student sees the class record with CSE-101. backend/tests/teacherAttendanceRules.test.js; frontend build passes.

<!-- TRACKER-UPDATE-2026-11-29-Y -->
## Work Log — 2026-11-29 (Phase 7: administrator correction and attendance reports)

Before this change an administrator could not see or correct class attendance sessions (the Attendance page edits only general daily attendance), and GET /api/attendance/report had no page. Teachers can correct their own classes for 7 days only (work log X), so older sessions had no correction path.

New (backend/src/controllers/attendanceController.js, backend/src/routes/attendanceRoutes.js, administrator role and attendance.manage): GET /api/attendance/sessions?from&to[&teacherCourseId] lists class sessions with course, section, teacher and Present/Late/Absent counts; GET /api/attendance/sessions/:sessionId returns the class roster with each student's mark; PUT /api/attendance/sessions/:sessionId/records corrects marks with a required reason (5 to 500 characters), only for students of the class (roster or already marked), in one transaction, and writes ATTENDANCE_CORRECTED with the reason and each change (from, to). New page src/AttendanceReportsPage.jsx (menu Attendance Reports): totals per class for a date range, the sessions of a class or of all classes, and a correction dialog with the reason. backend/tests/auditCoverage.test.js now also covers correctAttendanceSession.

Sandbox HTTP: teacher marks a class within 7 days and is refused 8 days back (403); the administrator lists sessions (all, and for one class), the teacher cannot (403); the 8-day-old session opens with its roster; correction without a reason 400, for a student of another section 400, by the teacher 403; the correction Absent to Present is saved (1 change) and the audit entry holds the reason and the change; unknown session 404; the report shows CSE-101 section A at 100.0%; the student sees the corrected mark. backend/tests/attendanceCorrection.test.js; frontend build passes.

Phase 7 status: attendance sessions, section rosters, Present/Late/Absent, teacher entry for own classes, correction permissions (teacher 7 days, administrator with reason), history, student view per class, reports and one session per class and day are in place. The database still has no unique key on attendance_sessions (teacher_course_id, attendance_date); the application lock prevents new duplicates. A unique key needs a read-only duplicate check on the live database first (migration 029, after approval).

<!-- TRACKER-UPDATE-2026-11-29-Z -->
## Work Log — 2026-11-29 (Phase 8: examination scope, courses, teacher and student access)

Sandbox HTTP on the code before this change (server in Asia/Dhaka): an examination was created with only a free-text academic year, so academic_year_id and semester_id stayed empty and nothing tied it to a semester; the list returned dates as UTC timestamps (2026-12-10 became 2026-12-09T18:00:00.000Z), so the Edit form showed and saved the previous day; creating also wrote a second, false EXAMINATION_UPDATED audit entry; deleting an examination with courses failed with 500; any course of any semester could be added, also to a cancelled or completed examination; on the page, Remove for an assigned course sent an undefined id and did nothing, and a newly added course showed no code or name. Teachers saw every examination of a course they teach in any year, listed every student who had selected the course in any year and section, and could enter marks for them; students saw examinations of other academic years for their course.

Fixed: backend/src/controllers/examinationController.js — create and update require academic_year_id and an active semester (the year name is stored in academic_year), real dates inside the academic year; the list returns dates as YYYY-MM-DD with semester and department; moving an examination to another semester is refused while it holds courses of the old one (409); delete is refused while courses exist (409, set Cancelled instead); a course must belong to the examination's semester and the examination must not be Cancelled or Completed; the false audit entry is gone. backend/src/controllers/teacherMarksController.js — exam courses only when the teacher's assignment year and semester match the examination's; the student list and mark entry only for students of the examination's year and semester in the teacher's sections. backend/src/controllers/studentExaminationController.js — only examinations of the student's academic year. src/AdminModules.jsx (Examinations) — academic year and semester selects, semester column, courses of the examination's semester only, Remove fixed, dates kept as YYYY-MM-DD.

Sandbox HTTP after the change (Asia/Dhaka), 18 checks: missing year and semester 400, date outside the year 400, 02-30 400, create 201 with dates 2026-12-10/2026-12-20 and CSE Semester 1, list dates unchanged, semester 2 course 400, CSE-101 201 with code and name, moving to semester 2 409, edit with the received dates 200, delete with courses 409, cancelled examination 409, empty examination deleted, the section A teacher sees only this year's examination and only the section A student, marking the section B student 409, marking own student 200, the student sees only this year's examination, removing a course 200. backend/tests/examinationScope.test.js; frontend build passes.

Still to do in Phase 8: examination schedule (date, time, room and section per examination course), eligibility list and participation records. These need new tables (migration 029, additive); the migration will be prepared, dry-run in the sandbox and applied only after approval.

<!-- TRACKER-UPDATE-2026-11-29-AA -->
## Work Log — 2026-11-29 (Phase 8: examination schedule, eligibility, participation; migration 029)

Migration 029 (backend/database/migrations/029_exam_schedules_and_participation.sql), additive: new tables exam_schedules (examination course, optional section, date, start and end time, optional room, notes, creator) and exam_participations (examination course, student, Present/Absent/Exempted, remarks, recorder; one row per student and course). No existing table or row changes. Sandbox: applies after fresh-install, a second migrate run has nothing to do. The block applies it on the live database only after the administrator types APPLY at the prompt.

New backend/src/controllers/examScheduleController.js (administrator role and examinations.manage): GET/POST /api/examinations/:id/schedules, PUT/DELETE /api/examinations/schedules/:scheduleId. A schedule needs a real date inside the examination period, a start before the end, an examination that is not Cancelled or Completed, a section of the examination's semester, and an active room that seats the eligible students of that section (or course); a course is scheduled either for all its students or per section; the same room or the same section cannot hold two examinations at overlapping times. GET /api/examinations/:id/courses/:examCourseId/students lists eligible students (selected the course in the examination's year and semester, active enrollment and student record) with their section and participation. Participation (PUT /api/examinations/:id/courses/:examCourseId/participation, and for teachers PUT /api/teachers/me/exam-courses/:examCourseId/participation limited to their own sections) is recorded from the first examination day, refused after results are published or for a cancelled examination, only for eligible students, and audited with each change.

backend/src/controllers/teacherMarksController.js: the teacher's student list shows participation, and marks are refused (409) for a student recorded Absent or Exempted. backend/src/controllers/studentExaminationController.js: each examination shows the date, time and room of the student's section (or of the whole course) and the participation; the admit card already had Time and Room columns that were always empty. New src/ExamSchedulePanel.jsx inside the examination's course manager (schedule list and form, eligible students with participation); src/TeacherMarksPanel.jsx has a Sat the exam column.

Sandbox HTTP (migration 029 applied), 22 checks: date outside the period 400, end before start 400, a 1-seat room for 2 students 400, whole-course schedule 201, a section schedule while the whole course is scheduled 409, section A 201, section B in the same room at an overlapping time 409, section B in another room 201, section A twice 409, moving section A 200, teacher cannot schedule 403, eligible list with sections, teacher recording a section B student 403, teacher records Absent 200, marks for the absent student 409, administrator records Present 200, marks then 200, participation before the examination starts 409, the student sees 14:00–16:00 in EX-2 and Present. backend/tests/examScheduleParticipation.test.js; backend/tests/studentExaminations.test.js now expects the time, room and participation fields; frontend build passes.

Phase 8 status: creation, type, course and semester association, schedule, room and section, eligibility, participation and access control are in place.

<!-- TRACKER-UPDATE-2026-11-29-AB -->
## Work Log — 2026-11-29 (Phase 9: marks rules, publication completeness, student grades)

Institutional rules found in the code and kept unchanged: backend/src/utils/gradeScale.js (A+ 80, A 70, A- 60, B 50, C 40, D 33, F below 33 percent; points 5.0, 4.0, 3.5, 3.0, 2.0, 1.0, 0.0), a course's grade from its percentage (marks / maximum marks), Pass or Fail against the course's pass marks, and GPA as the credit-weighted average of grade points (the administrator results summary). No rule was added.

Sandbox HTTP on the code before this change: the administrator could save marks for a student who never took the course, for a student recorded Absent, and after publication (also through the second, unused route POST /api/exam-courses/:id/results); results were published while an eligible student had neither marks nor a recorded absence; earlier results (results table) came back as courseCode and courseName while the student portal reads course_code and course_name, so their course code and name were empty and an earlier result was never recognised as a duplicate of a published one; the student history returned UTC timestamps (2026-11-25 as 2026-11-24T18:00:00.000Z) and included cancelled examinations. The student portal graded the raw marks with its own copy of the scale, so 40 of 50 (80 percent, A+ 5.0 on the server) showed as C and counted 2.0 in the GPA and CGPA.

Fixed: backend/src/controllers/examMarksController.js and examResultController.js — marks only for eligible students (the eligibility of work log AA), not for Absent or Exempted, refused for a cancelled examination and after publication (unpublish first, audited); the unused roster route lists eligible students instead of matching students.course text. backend/src/controllers/examResultsWorkflowController.js — publishing needs marks or a recorded Absent or Exempted participation for every eligible student and names the courses still missing; history without cancelled examinations, dates as YYYY-MM-DD. backend/src/controllers/resultController.js — earlier results use course_code and course_name. src/StudentPortal.jsx — grades and GPA/CGPA from the grade and point the server returns; the portal's own scale is removed. src/App.jsx (Results) — the student list for marks entry is the eligible list of the examination course, without Absent or Exempted students.

Sandbox HTTP after the change, 13 checks: marks for a student of another course 409, marks 40/50 200, publication with one student missing 400 (CSE-101, 1 missing), Absent recorded, marks for the absent student 409, publication 200, marks after publication 409 on both routes, roster lists the eligible students with participation, the student sees OLD-101 with its name and CSE-101 at 80 percent A+ 5.0, the history date is 2026-11-25. backend/tests/resultsRules.test.js; frontend build passes.

Open decision (institutional rule, not invented): when a course has several published examinations in one semester (for example Midterm and Final), each counts as a separate graded course in the GPA today. Combining them needs the institution's weighting.

<!-- TRACKER-UPDATE-2026-11-29-AC -->
## Work Log — 2026-11-29 (Phase 9: result approval; migration 030)

Before this change results went from marks entry straight to publication; there was no approval step.

Migration 030 (backend/database/migrations/030_exam_result_approvals.sql), additive: new table exam_result_approvals (one row per examination course: Submitted, Approved or Returned, submitter and time, reviewer and time, review note). A course without a row is Draft. No existing table or row changes. Sandbox: applies after 029, a second run has nothing to do. The block applies it on the live database only after APPLY is typed.

New backend/src/controllers/resultApprovalController.js. A teacher of the course (POST /api/teachers/me/exam-courses/:examCourseId/submit) or the administrator (POST /api/exam-results/approvals/:examCourseId/submit, results.manage) submits a course when every eligible student has marks or a recorded Absent or Exempted participation. The administrator approves submitted results (POST .../approve, results.publish) or returns submitted or approved results with a note of 5 to 500 characters (POST .../return, results.publish); nothing changes after publication. GET /api/exam-results/approvals?examinationId lists each course with its status, note and eligible, marked and missing counts. While a course is Submitted or Approved, marks (teacher, administrator and the second marks route) and participation are refused (409). Publication needs every course Approved and names the courses still Draft, Submitted or Returned. Each step writes an audit entry (EXAM_RESULTS_SUBMITTED, _APPROVED, _RETURNED); backend/tests/auditCoverage.test.js covers them.

New src/ResultApprovalsPanel.jsx on the Results page (Submit, Approve, Return with a note). src/TeacherMarksPanel.jsx shows the status and the return note and has Submit results for approval; marks are locked while submitted or approved.

Sandbox HTTP (migrations 029 and 030 applied), 21 checks: submission with a student missing 400; publication before approval 400; submission 200, again 409; marks by the teacher and the administrator and participation while submitted 409; publication while submitted 400 (CSE-101 Submitted); the teacher cannot approve 403; return without a note 400, with a note 200 and the teacher sees Returned and the note; the teacher corrects marks; approving a returned course 409; resubmission and approval 200, approving again 409; the list shows CSE-101 Approved 2 eligible, 2 marked, 0 missing; publication 200; return after publication 409; the student sees 45/50 A+ 5.0; the audit trail is submitted, returned, submitted, approved, published. backend/tests/resultApproval.test.js; frontend build passes.

Phase 9 status: marks entry, components table (exam_components exists, not used by any screen), grading rules and grade calculation from the existing institutional scale, GPA and CGPA as the credit-weighted average of points, approval, publication, student result portal with semester GPA, CGPA and a printable transcript, result history and the administrator marksheet are in place. Open: the institutional rule for combining several examinations of one course in a semester (work log AB).

<!-- TRACKER-UPDATE-2026-11-29-AD -->
## Work Log — 2026-11-29 (Phase 10: fee categories, payment rules, receipts, financial report)

Sandbox HTTP on the code before this change: an invoice of 100.555 was accepted; a payment of 0.001 was accepted and stored as a payment of 0.00; a payment dated tomorrow was accepted and stored, so a payment that had not happened yet could be recorded; the balance check compared floating-point amounts with a 0.001 tolerance. The fee_types table existed but had no API or screen, so invoices could not be categorised. The page offered Delete for every invoice and warned that payment history would be deleted, while the server only cancels invoices without payments. There were no receipts and no financial report.

Fixed in backend/src/controllers/feeController.js and backend/src/routes/feeRoutes.js: invoice and payment amounts must be positive with at most two decimals (up to 99,999,999.99); payments cannot be dated after today; the balance is compared in whole paisa. Fee categories: GET/POST /api/fee-types, PUT /api/fee-types/:id (code, name, description, Active or Inactive; duplicates 409; audited). An invoice may name an active category (feeTypeId). The invoice list adds the category, an overdue flag (balance due and the due date passed) and a receipt number for each payment (RCPT- and the payment id). Receipts: GET /api/fees/payments/:paymentId/receipt (administrator) and GET /api/my/fees/payments/:paymentId/receipt (the student's own payments only), built from the recorded payment with the amount paid to date and the balance after it. Financial report: GET /api/fees/report?from&to — collections by payment date in the period, invoices due in the period, today's outstanding and overdue balances of active invoices, by category, computed in paisa. New routes use the administrator role and fees.manage.

src/App.jsx (Fees & Payments): category select, category and Overdue under each invoice, Receipt per payment, Cancel (with a reason) only for an active invoice without payments, payment date limited to today, local dates. New src/FeeReportsPage.jsx (menu Fee Reports): report and category management. New src/feeReceipt.js prints a receipt; src/StudentPortal.jsx has a receipt button per payment.

Sandbox HTTP after the change, 24 checks: bad category code 400, two categories 201, duplicate 409, deactivation 200, student cannot manage categories 403, amount 100.555 400, inactive category 400, invoices 201, payment 0.001 400, payment dated tomorrow 400, 5000.10 and 9999.90 bring 15000 to exactly 0, a further 0.01 is refused 400, a bank transfer with reference 201, the list shows Paid/Partial with receipt numbers, the receipt shows 15000 paid and 0 balance, the student opens their own receipt and another student gets 404, the report shows 16000 collected, 15000 invoiced, 1500.50 outstanding by category, cancelling an invoice with payments 409 and an unpaid one 200 with its reason, every step audited. backend/tests/feeRules.test.js; frontend build passes.

Still to do in Phase 10: semester fees (an invoice linked to an academic year and semester, and one fee assigned to the students of a semester) and authorized adjustments (waiver, discount, refund with a reason and the approving administrator). Both need new columns or a new table (migration 031, after approval).

<!-- TRACKER-UPDATE-2026-11-29-AE -->
## Work Log — 2026-11-29 (Phase 10: semester fees and authorized adjustments; migration 031)

Before this change an invoice could not be tied to an academic year or semester, a fee had to be created student by student, and there was no way to waive, discount or refund an amount: the only correction was cancelling an invoice without payments.

Migration 031 (backend/database/migrations/031_semester_fees_and_adjustments.sql), additive: fee_invoices gets nullable academic_year_id and semester_id with keys and foreign keys (existing invoices keep NULL); new table fee_adjustments (invoice, Waiver/Discount/Refund, amount, reason, date, authorizing administrator). No row is changed; payments are never edited or deleted. Sandbox: applies after 030, a second run has nothing to do. The block applies it on the live database only after APPLY is typed.

backend/src/controllers/feeController.js: POST /api/fees/semester creates one invoice for every student with an active enrollment (and active student record) in the academic year and semester, with an optional active category, in one transaction; a student who already has an active invoice with the same title for that semester is skipped, so a second run creates nothing. POST /api/fees/:id/adjustments (administrator, fees.manage) records a Waiver or Discount up to the balance due, or a Refund up to the amount paid, with a reason of 5 to 500 characters, in a transaction that locks the invoice; cancelled invoices cannot be adjusted. Balances everywhere are amount minus waivers and discounts minus (payments minus refunds), in paisa: the invoice list (with the year, semester and adjustment history), payment limits, receipts (adjustments recorded before the payment) and the report, whose collections are net of refunds and which shows waivers and refunds in the period. A single invoice may give both academic year and semester (or neither). Both new actions are audited; backend/tests/auditCoverage.test.js covers them, and backend/tests/feeRules.test.js checks the new balance rule.

New src/FeeAdjustments.jsx: the Semester fee form and the Adjust dialog on Fees & Payments (adjustment history under each invoice, waived amount and semester shown); Fee Reports shows waivers and refunds.

Sandbox HTTP (migration 031 applied), 15 checks: semester fee with three decimals 400; semester fee creates 2 invoices for the 2 enrolled students and a second run creates 0 and skips 2; adjustment without a reason 400; a waiver above the balance 400; a refund with nothing paid 400; waiver 2000 on 12000 201; a payment of 10000.01 400 and 10000 201; a discount on the settled invoice 400; a refund above the paid amount 400; refund 500 201; the student cannot adjust 403; the student sees 12000, 2000 waived, 10000 paid, 500 refunded, 500 due, Partial; the payment receipt shows a balance of 0 after it; the report shows 9500 collected net, 500 refunded, 2000 waived, 24000 invoiced, 12500 outstanding; a single invoice with only a semester 400 and with year and semester 201.

Phase 10 status: fee categories, semester fees, student fee assignments, payment records and status, outstanding balances, payment history, receipts, authorized adjustments and the financial report are in place. No payment is ever created except by an administrator recording a dated payment that is not in the future.

<!-- TRACKER-UPDATE-2026-11-29-AF -->
## Work Log — 2026-11-29 (Phase 11: leave approval workflow; migration 032)

Before this change a cancelled leave request was deleted (no history), a request could overlap another pending or approved request of the same person, and a decision stored only the new status: no reviewer, time or note, and the requester was not told.

Migration 032 (backend/database/migrations/032_leave_review_and_cancel.sql), additive: leave_requests gets nullable reviewed_by (foreign key to users, ON DELETE SET NULL), reviewed_at, review_note (500) and cancelled_at, with keys on reviewed_by and status. No row is changed.

backend/src/controllers/leaveController.js and teacherLeaveController.js: a new request that overlaps a Pending or Approved request of the same student or teacher returns 409 naming the dates; cancelling a pending request sets status Cancelled and cancelled_at instead of deleting it (audit LEAVE_REQUEST_CANCELLED / TEACHER_LEAVE_REQUEST_CANCELLED with the new status); approve or reject records reviewed_by, reviewed_at and review_note (at most 500 characters; rejecting needs a reason of at least 5 characters) and sends the requester an in-app notification (type Leave) through the new backend/src/utils/notify.js (student account by users.student_id, teacher account by teachers.user_id; a notification failure is logged and never blocks the decision). Lists return reviewNote, reviewedAt, reviewedBy (admin list) and cancelledAt.

UI: admin Leave Requests has a note field per pending request, a Cancelled filter and a Review column (note, reviewer, time); the student portal keeps cancelled requests in the list and shows the review note; the teacher Leave panel shows a Review note column.

Tests: new backend/tests/leaveWorkflow.test.js (overlap for students and teachers, cancel keeps history, rejection reason, reviewer and notification, migration 032 additive); teacherLeave.test.js expects the insert after the overlap check. Backend suite: 191 tests pass.

Sandbox HTTP (migration 032 applied on a 031 database, then a second run executed nothing), 21 checks: overlap 409 for student and teacher; cancel keeps the row as Cancelled with a time and frees the dates; reject without a reason 400; reject with a reason stores note and reviewer; deciding twice 404; approved teacher request cannot be cancelled (404); a student cannot decide (403); two notifications written (student rejection with the note, teacher approval).

Next in Phase 11: the notifications feed (API and the bell/panels in all three portals), academic announcements on the notices table, and individual messaging with role-based visibility.

<!-- TRACKER-UPDATE-2026-11-29-AG -->
## Work Log — 2026-11-29 (Phase 11: notifications feed and academic announcements; no migration)

Before this change the notices and notifications tables existed but no code used them: the admin bell said "No notification feed is connected yet", there was no way to publish an announcement, and leave decisions written to notifications in block AF could not be seen.

Backend (no schema change): new backend/src/controllers/notificationController.js with GET /api/my/notifications (latest 50 and the unread count), PUT /api/my/notifications/:id/read and PUT /api/my/notifications/read-all, each limited to the signed-in user. New backend/src/controllers/noticeController.js and backend/src/routes/noticeRoutes.js: the administrator (admin role and messages.manage) lists, creates (always a Draft), edits, publishes and archives announcements at /api/notices; audience is All, Students or Teachers (the table's Staff value is not offered: there is no staff role); an optional expiry date must not be in the past and keeps the notice visible through that day; publishing runs in one transaction, sets published_at and writes one notification per active user of the audience; a published notice keeps its audience; an archived notice cannot be edited; nothing is deleted. Every change is audited (NOTICE_CREATED, NOTICE_UPDATED, NOTICE_PUBLISHED with the recipient count, NOTICE_ARCHIVED). GET /api/my/notices returns published, unexpired notices for the reader's role. backend/src/utils/notify.js gets notifyUsersBySql. Publishing exam results (first publication only) now notifies every student with a result in the examination; a failure there is logged and never blocks publishing.

UI: new src/NotificationCenter.jsx (+ .css) with the notification list, the announcement list and the unread-count hook. The admin bell shows the feed and a dot only when something is unread; new admin page Announcements (src/AnnouncementsPage.jsx); the student Notices tab shows announcements and notifications above messages; the teacher portal has a Notices section.

Tests: new backend/tests/noticesAndNotifications.test.js; auditCoverage covers the four notice handlers; routeAccess allows /my/notices and /my/notifications for every signed-in role. Backend suite: 202 tests pass.

Sandbox HTTP, 20 checks: audience Staff and a past expiry 400; a student and a teacher cannot manage notices (403); a draft is invisible until published; publishing reached 3, 2 and 1 recipients for everyone, students and teachers; publishing twice 409; changing a published audience 409; editing archived 409; students see only All and Students notices, teachers only All and Teachers; a user cannot mark another user's notification (404); mark one and mark all update the unread count; no token 401. With the Phase 9 approval flow, publishing results notified both students once.

Next in Phase 11: individual messaging with role-based visibility (administrator to one student or teacher, teacher to the students of their own classes) and sent history.

<!-- TRACKER-UPDATE-2026-11-29-AH -->
## Work Log — 2026-11-29 (Phase 11: individual messaging with role-based visibility; no migration)

Before this change the administrator could only send a message to all students or all teachers, teachers and students could not write to anyone, nobody could reply, the student and teacher inboxes showed no sent history, and a sent message was deleted from the table even after it was read.

backend/src/controllers/messageController.js: the administrator writes to all students, all teachers, one student or one teacher (POST /api/messages with recipient_role student or teacher and recipient_user_id; the account must be an active account of that role, otherwise 404); GET /api/messages/recipients?role=student|teacher lists active accounts (messages.manage). POST /api/messages/:id/reply lets any signed-in user answer a message they received; the reply ("Re: subject") goes to its sender and only to its sender, so a student can answer an administrator or teacher who wrote to them but cannot start a conversation. Every send and reply is audited (MESSAGE_SENT, MESSAGE_REPLIED) and gives each recipient a notification (type Message). A sender can withdraw a message only while it is unread (409 afterwards); read messages stay in the history. The admin, teacher and student lists include sent messages (is_sent, recipient email).

backend/src/controllers/teacherMessageController.js: POST /api/teachers/me/messages writes to one student of the teacher's own classes or to all of them ("all"); only students with an active account in the teacher's roster can be reached (404 otherwise). The roster query (MY_STUDENTS_SQL in teacherController.js) is now shared and section-aware like the attendance roster: an assignment with a section reaches only the students allocated to that section, so My students no longer lists students of another teacher's section of the same course.

UI: admin Messages offers One student / One teacher with a recipient list, Reply on received messages, and Withdraw only for unread sent messages; the teacher Messages panel has a compose form for own students, Received and Sent views and Reply; the student Notices tab lists own replies as sent and has Reply on received messages.

Tests: new backend/tests/messaging.test.js; teacherMessages.test.js expects the inbox to include sent messages; routeAccess allows /messages/:id/reply for every signed-in role; auditCoverage covers deliver and deleteMessage. Backend suite: 209 tests pass.

Sandbox HTTP (two sections, two teachers), 17 checks: recipients with a bad role 400 and for a teacher 403; an individual message without a person 400 and to a teacher's account as a student 404; a teacher cannot reach a student of another section (404) and "all" reached only the own section; students cannot use the teacher or admin send (403); another student cannot reply to someone else's message (404); empty reply 400; replies reached the teacher and the administrator; a read message cannot be withdrawn (409), an unread one can. Known limit: a notification already written for a withdrawn message stays in the recipient's feed.

Phase 11 status: leave approval workflow (AF), notifications and announcements (AG) and messaging (AH) are in place. Next: Phase 12 (dashboards and reporting, UI/UX including the StudentPortal mojibake and the bundle size warning).

<!-- TRACKER-UPDATE-2026-11-29-AI -->
## Work Log — 2026-11-29 (Phase 12: administrator dashboard from one server summary)

Before this change the admin dashboard downloaded six full lists (teachers, courses, today's attendance, pending registrations, all leave requests, all invoices) and counted in the browser; outstanding fees ignored waivers, discounts and refunds; there were no enrollment, academic performance, course request, profile request, result approval or timetable draft figures; two panels showed placeholder text ("Additional enrolment trends will appear when historical reporting data is connected", "Academic session: Managed in Settings").

New backend/src/controllers/dashboardController.js and backend/src/routes/dashboardRoutes.js: GET /api/dashboard/admin (admin role) returns, counted in the database at request time: students (records, active approved, awaiting approval), teachers (records, active approved, awaiting approval), courses and active teaching assignments of the current academic year (an Active year containing today, else the latest Active year), active enrollments by department and semester with the number without a section, attendance today and over the last 30 days (present, late, absent, present-or-late rate), fees (invoiced, collected net of refunds, waived or discounted, outstanding and overdue with invoice counts, collected this month) using the same balance rule as the fee pages (feeController now exports toCents, balanceCents, localToday, REDUCED_SQL, REFUNDED_SQL), academic performance from published, not cancelled examinations (pass rate by marks against the course pass mark, average percentage, grade distribution on the institutional scale, the five latest examinations), and pending items (registrations, course requests, leave requests, teacher profile changes, results submitted for approval, timetable drafts).

UI: new src/AdminDashboard.jsx replaces the client-side counting in src/App.jsx (the dashboardMetrics state and its effect are removed) and the static Academic Session card; each pending item opens its page.

Tests: new backend/tests/dashboard.test.js (computed figures and the admin-only route). Backend suite: 211 tests pass.

Sandbox HTTP on three data sets (Phase 9 approval flow, Phase 10 fees, Phase 7 attendance): every figure matched the data the script created (for example invoiced 24100, collected 9500 after a 500 refund, waived 2000, outstanding 12600; one published examination, pass rate 100%, average 75%; 30-day attendance 50% of 2 records); a student 403, no token 401.

Phase 12 dashboards complete. Next: Phase 13 - global UI/UX consistency.

<!-- TRACKER-UPDATE-2026-11-29-AJ -->
## Work Log — 2026-11-29 (Phase 12: teacher dashboard)

Before: the teacher overview counted assigned courses, students, timetable entries and attendance for whichever course was selected in the browser. It did not identify today's published classes, unmarked attendance sessions, examination result tasks or the teacher's own notification summary.

Backend: added GET /api/dashboard/teacher behind requireAuth and requireTeacher. The endpoint reads only the authenticated teacher's active course assignments, today's effective published timetable entries, attendance sessions for those assignments, non-cancelled unpublished examination courses in Draft/Returned/Submitted result states, and the signed-in user's five latest notifications plus unread count. No schema change; no state-changing action.

UI: TeacherPortal now uses the server summary for assigned course/section counts, today's classes, attendance tasks, examination tasks and unread notifications. It shows today's class attendance state, outstanding exam result states and recent personal notifications. Existing course, student, timetable, attendance, marks, notices, messaging and leave workflows remain in place.

Tests: new teacherDashboard.test.js covers teacher-scoped query shapes, distinct course/section/task counts, empty data and query failure; routeAccess.test.js allows the teacher's self-service dashboard route and continues to deny it to students. Backend suite: 215 tests (215 passed, 0 skipped).

Sandbox HTTP: 31/31 Express HTTP checks passed with database queries stubbed, covering authentication, role isolation, teacher scoping, published/effective timetable filters, attendance states, exam workflow states and personal notifications. This is not a live-database test: no MariaDB server/client is available in this build environment. JSX syntax parsing passed; a full Vite build could not run because the uploaded node_modules contains Windows-only Rollup/esbuild binaries. The delivered PowerShell block runs the full build on the user's Windows machine before commit.

Next: Phase 12, block AK — student dashboard.



<!-- TRACKER-UPDATE-2026-11-29-AK -->
## Work Log — 2026-11-29 (Phase 12: student dashboard)

Before: the student dashboard showed a month attendance percentage, CGPA, a course count based on the general course catalogue, today's classes and the latest result. It did not show the active selected semester, section allocation, approved course selections, upcoming weekly classes, upcoming exam schedule, fee balance or personal notification summary.

Implementation: kept the existing student-owned APIs and did not add a new route or migration. The dashboard now loads course-selection data, the student's published examination schedule, own fee invoices, own notifications, own monthly attendance records and own results. Course counts are derived from selected course IDs; semester selection is matched to the published timetable where available; section is read from the student's timetable; attendance uses recorded Present/Late rows; fee totals use the server-calculated invoice balances and exclude cancelled invoices; CGPA continues to use server-provided points. Upcoming classes are calculated from the student's published/effective timetable and upcoming examinations from the existing student examination endpoint.

UI: added academic year/semester/section, enrolled course list, next classes, upcoming examinations, latest results, active-invoice total/paid/outstanding fees and recent personal notifications. API failures are shown as unavailable rather than as zero or fabricated data. Existing portal tabs and workflows remain intact.

Tests: studentDashboard.test.js covers selected-course de-duplication, semester selection, next-class ordering, attendance calculation, upcoming exam filtering and server-calculated fee totals. Backend suite: 221 tests, 221 passed, 0 failed, 0 skipped. JSX and helper-module syntax parsing passed. Existing route guards continue to enforce student ownership on the reused APIs.

Build: the sandbox cannot run Vite because the uploaded dependency tree contains Windows-only Rollup binaries; the PowerShell block runs npm run build on the user's Windows machine before commit. Database: no schema change and no migration. No live database data was modified.

Next: Phase 13 - global UI/UX consistency, including StudentPortal mojibake fixes and React lazy code-splitting for the oversized bundle.


<!-- TRACKER-UPDATE-2026-11-29-AL -->
## Work Log — 2026-11-29 (Phase 13, Block AL: UI encoding and route-level code splitting; no migration)

Fixed the known mojibake sequences in src/StudentPortal.jsx (em dash, ellipsis, arrows and middle dot) without changing dashboard logic or institutional data. Updated src/App.jsx to load student and teacher portals, registration, dashboard and large administrator feature pages with React.lazy and Suspense. This defers page bundles until the corresponding role/page is opened instead of shipping the full application in the initial JavaScript chunk. Existing routes, authorization and API calls are unchanged.

Verification: backend tests and Vite production build run by the guarded PowerShell block. The Vite chunk-size warning must be reviewed from the actual Windows build output; if a remaining chunk is above 500 kB, the next Phase 13 block will split the remaining shared module rather than raising the warning limit. No database migration or live database operation.


<!-- TRACKER-UPDATE-2026-11-29-AM -->
## Work Log — 2026-11-29 (Phase 13, Block AM: shared UI foundations; no migration)

- Added src/ui-foundations.css as a shared global stylesheet.
- Added consistent inherited typography and responsive sizing for common controls and media.
- Added visible keyboard focus indicators and disabled-control cursor behaviour.
- Added reduced-motion support for users who prefer less animation.
- Imported the stylesheet from src/App.jsx without changing the existing lazy-loaded routes.
- No database migration, schema change or live database operation.
- Verification: backend test suite and Vite production build executed by the guarded PowerShell block.
- Runtime visual review remains pending; CSS implementation and build success do not constitute browser-level visual verification.


<!-- TRACKER-UPDATE-2026-11-29-AN -->
## Phase 13 — Block AN: Responsive and Mobile UI Fixes
- Added small-screen Student Portal grid and content overflow safeguards.
- Improved mobile card headings, list wrapping and narrow-screen spacing.
- Corrected the shared reduced-motion CSS scroll-behavior property.
- Preserved existing Admin and Teacher responsive layouts.
- No database migration or live database operation.
- Validation: backend tests and frontend production build executed before commit.

<!-- TRACKER-UPDATE-2026-11-30-AO -->
## Work Log — 2026-11-30 (Phase 13, Block AO: re-anchor and preservation of uncommitted redesign; no code change, no migration)

Found after d43110c: 9 modified, uncommitted frontend files (8 CSS files and the inline style block of src/TeacherPortal.jsx), 1,472 insertions and 14 deletions, written 2026-11-29 23:38 to 2026-11-30 00:10 in several passes by a script or tool (identical timestamps, mixed CRLF/LF). Content: a visual redesign (sections PREMIUM WORKSPACE REDESIGN, FINAL PREMIUM VISUAL SYSTEM, shared indigo theme). No backend, migration or data change. Not part of any tracker block and not approved.

Preserved, not reviewed: committed on local branch wip/premium-redesign (b1b6863; not pushed, not merged). main returned to d43110c with a clean working tree. Nothing was discarded.

Issues in that branch to fix before any merge: (1) src/styles/greenfield.css changes .sidebar to .app .sidebar; the higher specificity overrides every .sidebar breakpoint rule, so the sidebar stays 264px at tablet widths. (2) outline: 0 on focus rules in src/TeacherPortal.jsx, src/TeacherProfile.css and src/TeacherProfileApprovals.css overrides the Block AM :focus-visible ring; the box-shadow replacement is not shown in forced-colors mode. (3) The last greenfield.css edit (00:10:16) is newer than the last dist build (00:09:59), so the final state was never built. (4) Mixed line endings in src/StudentPortal.css. CSS syntax parse of the 8 CSS files: no errors. Browser review: not done.

Tracker corrections: header commit, section 5 status note, section 11 execution control (it still described Phase 2). Block AN commit: d43110c.

Observed, not changed: Phase 14 work (route authorization audit, session guard, audit coverage, input validation review) and Phase 15 work (deployment documentation, baseline schema, fresh-install, createAdmin) are recorded in work logs F to K. Still open there: deployment configuration review, browser verification of live flows, the responsive layout check, and the GPA rule for Midterm and Final (institutional decision).

Next: see section 11.

<!-- TRACKER-UPDATE-PHASE2-AP -->
## Work Log — 2026-12-01 (Phase 2 completion, Block AP: academic structure rules, academic year dates; no migration)

Sandbox: MariaDB 10.11 built with npm run db:migrate fresh-install plus migrations 025-032 (same 32 migrations as live), real API, Chrome headless with the Asia/Dhaka time zone. No live record was used.

Defects found and fixed (backend only):
- Academic years: dates were returned as JavaScript Dates, serialised in UTC. In Asia/Dhaka the page showed the previous day and every save from the edit form stored start and end one day earlier. Any update that left the dates out failed with "end_date must be on or after start_date". Dates are now returned as YYYY-MM-DD (DATE_FORMAT, as other modules already do) and must be real calendar dates.
- Academic year and semester deactivation queried columns that do not exist (timetable_entries.academic_year_id, timetable_entries.semester_id), so deactivating an unused year or semester failed. Timetable entries are covered through timetable_versions.
- Semesters: a duplicate semester number answered 500 (now 409); an active semester could be created in an inactive department (now 400); a semester used by courses, sections, enrollments, selections, assignments, examinations, timetables or fee invoices could move to another department (now 409); a malformed department filter answered 500 (now 400).
- Programs with batches, batches with sections, and sections with enrollments, teacher assignments or timetable entries could change parent, leaving records across departments (now 409).

Evidence: sandbox HTTP 67/67 after the fix (49/67 before), covering admin, teacher, student and no token. Browser 11/12: academic year dates shown and saved unchanged, section semesters limited to the batch's department, readable refusal when moving a program in use, inactive faculties not offered. The one browser failure is 59-64px horizontal overflow at 390px from the shared admin header (.topbar-right), on every admin page: Phase 13 responsive check. backend/tests/academicStructureRules.test.js: 9 tests, all fail on the previous code and pass now.

Live database: live academic data fix applied after APPLY (0 integrity rows). Faculties FENG, FBUS, FAH, FSCI; 16 departments assigned; TE set Inactive; ENG-101 and EEE-201 given the CSE department of their semesters; five TEST records set Inactive (not deleted); every change has an audit_logs entry. The faculty grouping was confirmed by the user with APPLY and can be changed later in Academic Structure.

Live academic year dates were printed read-only for review: dates that start on the last day of a month or end one day early may have been shifted by earlier saves from the edit form. Correct them in Academic Structure > Academic Years if so.

Next: Phase 3 Student Admission and Registration.

<!-- TRACKER-UPDATE-PHASE3-AQ -->
## Work Log — 2026-12-01 (Phase 3 completion, Block AQ: student and teacher admission; no migration)

Sandbox as in Block AP (MariaDB 10.11, real API, Chrome, Asia/Dhaka). No live record was used.

End to end: admin issues student and teacher IDs (401 without login, 403 for teacher and student); public verify (right code, lower-case input, wrong code, revoked ID, student ID used as teacher, missing fields); submit (short password, bad email, existing account email 409, course of another department, reused code); login refused before approval; approval (wrong semester for the course 400, missing year 400, unknown ID 404, second approval 409, reject after approval 409); the approved student signs in, reads /me with the year derived from the semester and is refused admin lists; teacher submit and approval with a course assignment; rejection blocks sign-in and reuse; one client is limited after 5 verify attempts.

Defects found and fixed:
- Teacher approval with an unknown or inactive academic year answered 500 from a foreign key error; it now answers 400 and rolls back.
- GET /api/registration/options returned academic year dates as JavaScript Dates (shifted to the previous day in UTC); now YYYY-MM-DD, as in Block AP.
- Registration review dialog: the semester did not follow the chosen course, so approving needed the admin to find the one semester the API accepts, and any other choice failed with 400. The semester now follows the course (also when the dialog opens with the requested course), and a single active academic year is preselected.

Evidence: sandbox HTTP 64/64 (62/64 before the fixes). Browser 10/10 (7/10 with the previous dialog): admin generates an ID, the student registers on the public page at 390px, the admin approves from the dialog, the student reaches the portal. backend/tests/registrationOptionsAndTeacherYear.test.js: 3 tests; the two defect tests fail on the previous code.

Observed, not changed: the per-IP limits on public registration (see section 5); StudentPortal.jsx mis-encoded navigation icons and Taka sign (Block AR).

Next: Block AR, then Phase 4 Course Selection and Enrollment.

<!-- TRACKER-UPDATE-PHASE13-AR -->
## Work Log — 2026-12-01 (Phase 13, Block AR: StudentPortal encoding; no migration)

Found in the Block AQ browser check: the student portal navigation showed mis-encoded icons (for example the Dashboard icon as three Latin characters) and every fee amount showed the Taka sign as three characters. Block AL had corrected the labels but not these 13 strings in src/StudentPortal.jsx. They are now the intended characters (box icons, pencil, envelope, the Taka sign U+09F3); nothing else changed.

Evidence: Chrome (sandbox) shows the icons and the Taka sign with no mis-encoded text on the page. backend/tests/frontendEncoding.test.js scans every frontend .js, .jsx and .mjs file for such sequences and checks the Taka sign; both tests fail on the previous file. One comment in src/StudentPortal.css has the same problem and is not rendered; left unchanged.

Next: Phase 4 Course Selection and Enrollment.

<!-- TRACKER-UPDATE-PHASE4-AS -->
## Work Log — 2026-12-01 (Phase 4 completion, Block AS: course selection and enrollment; no migration)

Sandbox as in Block AP. Students were admitted through the Phase 3 flow, then: student view (only the own department, the active year, courses already selected shown), submit (empty, other department course, course of another semester, other department semester, only already selected courses 409, already selected courses left out of a new request, second pending request 409), admin list, approve (bad id 400, unknown 404, twice 409), reject (reason over 500 characters 400, reason shown to the student, approved request 404), section allocation (missing body 400, section of another semester 400, full section 409, other section, clear), deactivating a section with students 409, and access for admin, teacher, student and no token.

Defects found and fixed:
- A student's course selection request was not written to the audit log; it now is (COURSE_SELECTION_REQUESTED, with the courses).
- Approving a request did not check the student again: a student deactivated after asking was still given course selections and an active enrollment. Approval now refuses (409) when the student is no longer active and approved, or when a requested course is no longer offered in that semester for the student's department, and nothing is written.
- Student Course Selection: after submitting, the courses already approved showed unticked (Selected subjects: 1), as if dropped; they now stay ticked next to the requested ones. The checkboxes now carry the course code and name for screen readers.
- Test safety: with the audit entry added, courseSelectionDuplicates.test.js would have reached the real database through the audit logger; it now records audit writes in memory. The whole suite passes with the database unreachable, so npm test does not touch the live database.

Evidence: sandbox HTTP 43/43 (40/43 before). Browser 11/11 (10/11 with the previous portal): the student requests a course at 390px, the admin approves on Course Requests, the student sees it approved, the admin allocates a section. Two new approval tests fail on the previous code.

Observed, not changed: several active academic years (see section 5).

Next: Phase 5 Teacher course and section assignment, profile approval and availability.

<!-- TRACKER-UPDATE-PHASE5-AT -->
## Work Log — 2026-12-01 (Phase 5 completion, Block AT: teacher assignment, profile approval, availability; no migration)

Sandbox as in Block AP, with a teacher admitted through the Phase 3 flow. Checked: access for admin, teacher, student; course assignment (section of another semester, semester not matching the course, free-text section, inactive year, duplicate 409, the teacher sees the course, remove and reactivate); profile change request (invalid dates, second pending 409, admin list, invalid decision 400, approve, second review refused, teacher sees Approved); availability (end before start, bad day, impossible date, overlap 409, same slot in other dates, edit, delete).

Defects found and fixed:
- Teacher Availability page: the teacher select and the teacher names used teachers.teacher_id, which is the teacher's code (for example GCT-2026-AB12), while availability stores teachers.id. For every registered teacher, creating availability from the page failed with "A valid teacher is required", editing could not be saved (the select was empty and the form would not submit), and the list showed "Teacher #9" instead of the name. The page now uses teachers.id and shows names also for inactive teachers.
- Availability dates were listed as JavaScript Dates: in Asia/Dhaka the page showed the previous day and an edit saved it. The list now returns YYYY-MM-DD. Dates such as 2026-02-30 were accepted (Date.parse rolls them into March); now refused.
- Teacher profile change: a date of birth such as 1990-02-30 or one in the future was accepted; now refused. Submitting a change was not written to the audit log; now TEACHER_PROFILE_SUBMITTED (field names only, no personal values).

Evidence: sandbox HTTP 40/40. Browser 9/9 (3/7 with the previous page and backend): dates shown and kept in an Asia/Dhaka browser, availability created and edited from the page, teacher names shown, profile change approved from Teacher Profile Approvals. backend/tests/teacherProfileAndAvailability.test.js: 5 tests, all fail on the previous code.

Next: Phase 6 Timetable.

<!-- TRACKER-UPDATE-PHASE6-AU -->
## Work Log — 2026-12-01 (Phase 6, Block AU: timetable lifecycle; no migration)

Sandbox as in Block AP, with two teachers and a student admitted through Phase 3, course assignments with a section, and the student allocated to the section. Checked end to end: version of another department's semester 400; draft created; entries refused when the year text does not match the version, the teacher is not assigned to the course, the effective date is outside the year, the teacher or the section is already busy, a lab is placed in a classroom, or the teacher is unavailable; lab in a laboratory accepted; draft classes hidden from the student; publish; the student sees only the published class of the selected course; each teacher sees only the own classes; a published entry cannot be edited or deleted; a new draft copies the entries; archive hides the classes; the new draft is published; changes are audited; teacher and student refused on admin routes.

Defect found and fixed: GET /api/timetable/versions returned academic year dates as JavaScript Dates (shifted to the previous day in UTC); now YYYY-MM-DD, as elsewhere. The timetable page does not use these dates as limits, so nothing was saved wrongly.

Evidence: sandbox HTTP 34/34. Browser 6/6: admin timetable page shows the version and class, the student Timetable tab shows the class at 390px, the teacher portal shows the class. backend/tests/timetableVersionDates.test.js.

Still open in Phase 6 (not started, section 5): academic calendar and holidays, teacher workload limits, recurring and bulk scheduling, drag-and-drop, automatic generation, PDF, Excel and print, reschedule requests, timetable notifications.

Next: Phase 7 Attendance.

<!-- TRACKER-UPDATE-PHASE7-8-AV -->
## Work Log — 2026-12-01 (Phases 7 and 8, Block AV: attendance and examinations verified; no code change, no migration)

Sandbox as in Block AP, with a published timetable on the current weekday, two teachers, and a student admitted, allocated to the section and given the course.

Attendance (27/27 HTTP, 6/6 browser): roster from the section; another teacher cannot read or save the class; bad status, future date, older than 7 days (403), a day without a class, a student outside the class and another teacher's class are refused; save and re-save within 7 days keep one session per class and day; the student sees the own month; admin session list, bad range 400, correction needs a reason of 5 to 500 characters and only students of the class; corrections are audited; the report counts per class; the student sees the corrected status. Browser: the teacher marks attendance at 390px, the student Attendance tab, the admin report.

Examinations (27/27 HTTP, 5/5 browser): teacher and student refused on admin routes; dates outside the academic year, impossible dates and end before start refused; dates listed as YYYY-MM-DD; another department's course and pass marks above maximum refused; duplicate exam course 409; schedule outside the exam dates or ending before it starts refused; eligible students listed; participation only from the first exam day, with valid statuses and students of the course; the student sees the schedule; only the assigned teacher sees the exam course and its students; changes are audited. Browser: admin Examinations page and course dialog, student Exams tab at 390px.

No defect found in these modules. Observation: the student Exams tab lists each paper by course and date without the examination name (for example Midterm); fixed in Block BG.

Next: Phase 9 Marks and results.

<!-- TRACKER-UPDATE-PHASE9-AW -->
## Work Log — 2026-12-01 (Phase 9 completion, Block AW: course mark rule, marks and results; no migration)

Decision (user, 2026-12-01): the course mark is Midterm % x 0.40 + Final % x 0.60, and a course enters GPA/CGPA only when its Final is published.

Sandbox end to end (49/49 HTTP): teacher and student refused on approvals and admin results; no result before publication; marks above maximum, negative, for a student outside the course, or by another teacher refused; entry, submission, lock after submission; admin approval list, return needs a reason, correction and resubmission, approval, publication; the student sees the result with a grade; marks locked after publication; the workflow is audited.

Defect found and fixed: when a course had both a published Midterm and a published Final, each was listed as a separate course. A 3-credit course counted as 2 courses and 6 credits, and GPA was the plain average of the two. backend/src/utils/publishedExamResults.js now returns one row per course and semester: Midterm and Final combined with the decided weights (grade from the combined percentage; Pass when it reaches the equally weighted pass percentage), Final pending when only the Midterm is published, Midterm result missing when only the Final is published (both outside GPA). A student recorded Absent in a published examination scores 0 for it. Quiz, Practical and Supplementary are listed outside GPA. Student Results and the student dashboard count credit only for rows in GPA, list the examination under each course, show -- for points and GPA when nothing counts, and count completed courses from rows in GPA.

Evidence: Midterm 72 and Final 30 give 46.80 (C, 2.00) for one course of 3 credits (before: 2 courses, 6 credits); a Midterm-only course shows Final pending with CGPA --. backend/tests/publishedResults.test.js rewritten for the rule (11 tests); resultsRules.test.js follows the new GPA weighting. Admin dashboard per-examination averages are unchanged. No stored marks or results were changed.

Open (section 5): rules for Quiz, Practical, Supplementary, Exempted and a Final without a Midterm.

Next: Phase 10 Fees.

<!-- TRACKER-UPDATE-UI-AX -->
## Work Log — 2026-12-01 (UI Block AX: Campus Forest visual theme; no backend change, no migration)

Request (user, 2026-12-01): polish the frontend to a world-class, eye-catching EMS look before Phase 10. Direction chosen by the user: Campus Forest.

Changes: new src/styles/ems-theme.css, every rule scoped to body.gf-ems, which src/main.jsx adds. Palette: forest #0F3B2E (sidebar, login panel, dashboard hero), mist #EEF3F0 (page background), leaf #1F7A55 (primary actions, active states), marigold #E9A23B (pending, waiting and selected navigation marker), brick #C2412D (danger and errors). Fonts: Bricolage Grotesque for headings and numbers, Inter for text, both self-hosted through @fontsource-variable 5.3.0 (no external font requests). Login page gets a split layout with a short statement of what the portal is for. Table headers changed from capitals to sentence case (App.jsx, AdminDashboard.jsx, AnnouncementsPage.jsx, ResultApprovalsPanel.jsx, StudentPortal.jsx). Repeated page eyebrows and descriptions hidden so each page has one heading. Pending approvals on the dashboard highlight items that are waiting. Inline blue buttons in Fee reports, Attendance reports and the teacher profile form changed to the theme colours. Mobile (390px): no horizontal overflow on any portal.

No backend, API, database or data change. Removing the gf-ems line in src/main.jsx restores the previous look.

Next: Phase 10 Fees.

<!-- TRACKER-UPDATE-PHASE10-AY -->
## Work Log — 2026-12-01 (Phase 10 Fees, Block AY: fee totals, paisa display, cancellation race; no migration)

Sandbox end to end (70/70 HTTP): anonymous, teacher and student refused on every staff fee route; categories (create, duplicate 409, bad code 400, inactive category refused on an invoice, audited); invoices (unknown student 404; zero, negative, three-decimal, over-maximum and text amounts 400; impossible date 400; year without semester 400; due date returned unchanged; audited); payments (future date 400, above balance 400, three decimals 400, partial then full, receipt numbers, receipt balance after payment, student sees only own receipts, two simultaneous full payments give one 201 and one 400, nothing accepted on a paid invoice); cancellation (refused with payments, soft cancel with reason, audited, no payment or adjustment afterwards); adjustments (admin only, reason required, waiver capped at the balance, refund capped at the net amount paid, audited); semester fees (one invoice per actively enrolled student, rerun creates none); report by category (invoiced, collected after refunds, outstanding).

Defects found and fixed:
- The admin Fees & Payments summary added cancelled invoices to Total invoiced and ignored waivers, discounts and refunds, so invoiced minus collected did not equal outstanding (sandbox: 14,600 - 3,200 against 10,200 outstanding). The summary now leaves out cancelled invoices, shows Invoiced after waivers and Collected after refunds, and counts active invoices; the figures now reconcile (19,800 - 4,500 = 15,300).
- The student Fees tab and dashboard counted the gross amount and gross payments; both now use the shared getFeeSummary (cancelled left out, amount after waivers and discounts, payments after refunds, summed in paisa).
- Amounts with paisa were shown with one decimal (599.5). Both portals now show two decimals when there are paisa (599.50) and whole taka otherwise.
- Cancelling an invoice checked for payments and then updated in a separate query, so a payment recorded in between could leave a cancelled invoice with a payment. The UPDATE now also requires that no payment exists; if one arrived, the answer is 409 and nothing changes.

Tests: feeTotals.test.js (4); frontendEncoding.test.js follows the new taka helper. No stored invoice, payment or adjustment was changed.

Open (section 5): refund and credit policy, invoices for inactive students and past due dates.

Next: Phase 11 leave, notifications and messages.

<!-- TRACKER-UPDATE-PHASE11-AZ -->
## Work Log — 2026-12-01 (Phase 11, Block AZ: leave page crash, message broadcast audience, teacher panels; no migration)

Sandbox end to end (70/70 HTTP): student leave (type, impossible date, end before start and empty reason refused; overlap 409; another student may take the same dates; no cancelling another's request; teacher and student cannot decide; rejection needs a reason; approval audited and notified with the note; a decided request cannot be decided again or cancelled; cancelled requests stay in history and free the dates); teacher leave (own route only, overlap 409, rejection notified); announcements (teacher and student cannot manage; bad audience and past expiry refused; drafts hidden; publishing notifies every active student only; published audience cannot change; archived hidden and not editable); notifications (only the owner can mark read; read all); messages (role checks, inactive person cannot be chosen, reply and read only by the recipient, read messages cannot be withdrawn, unread can); teacher messages (own class only, replies reach the teacher).

Defects found and fixed:
- The admin Leave Requests page called leaveDays() and leaveDate(), which were never defined, so the page went blank as soon as one leave request existed (present since the initial commit). Both helpers are now in src/App.jsx; dates are shown as given (Dec 10, 2026), days count both ends.
- A message to all students or all teachers was stored for every account of that role, including suspended and pending ones (sandbox: 46 recipients where 38 accounts were active; 8 messages to suspended accounts). It now goes to active accounts only, like announcements and teacher messages.
- The teacher portal Messages and Leave panels were unstyled browser forms; they now follow the Campus Forest theme, as do the review note field on Leave Requests and the Withdraw and Reply text buttons.

Tests: leaveRequestsPage.test.js (3); messaging.test.js adds the broadcast audience rule. No stored leave, notice, notification or message was changed.

Next: Phase 12 dashboards and reporting.

<!-- TRACKER-UPDATE-PHASE12-BA -->
## Work Log — 2026-12-01 (Phase 12, Block BA: dashboards verified; today from the server clock; no migration)

Sandbox (29/29 HTTP): admin dashboard refused to teacher, student and anonymous users; teacher dashboard refused to admin and student. Every admin figure was recomputed with independent SQL and matched: student and teacher totals and active counts, courses, attendance for the last 30 days, finance (invoiced, collected after refunds, waived or discounted, outstanding, overdue; invoiced minus reductions minus collected equals outstanding) and all six pending-approval counts. Teacher dashboard: assigned courses and sections, unread notifications, and today's published class for a teacher with a Tuesday class.

Defect found and fixed: the teacher dashboard (today's classes and today's attendance sessions), the teacher timetable and the student timetable took "today" from the database clock (CURDATE()). A database in UTC (the sandbox; common on hosting) is still on the previous day between midnight and 06:00 in Dhaka, so a teacher would see the previous day's classes and attendance tasks. These queries now take the date from the API server, like the rest of the API (new localDate() in backend/src/utils/dateUtils.js).

Tests: serverLocalToday.test.js (3); teacherDashboard, timetableRules and studentTimetableAllocation follow the new query form. The suite passes with the process in Asia/Dhaka and in UTC. No data was changed.

Next: Phase 13 global UI/UX review, then Phase 14 security and QA.

<!-- TRACKER-UPDATE-UI-BB -->
## Work Log — 2026-12-01 (UI Block BB: admin pages after a browser reload; frontend only)

Reported by the user: Registration & IDs and Course Requests (and other modules) "break" after a refresh or reload.

Cause, reproduced in the sandbox: both pages are loaded on their own (React.lazy) and use the shared module styles (AdminModules.css) without importing them. Those styles arrived only with another admin module page (Examinations, Timetable, Messages, Settings, Academic Structure). After a reload, opening one of these two pages first showed it unstyled: summary cards as plain text, the table squeezed, buttons without layout. Second problem: the open page was kept only in memory, so every reload returned the administrator to the dashboard.

Fix: RegistrationManagementPage.jsx and CourseRequestsPage.jsx import AdminModules.css themselves. The open admin page is kept in the address (#/registration-and-ids, #/course-requests and so on), so a reload keeps the page and the browser's back and forward buttons move between pages; signing out clears it.

Evidence: before the fix the two pages opened after a reload had no AdminModules.css and rendered unstyled; after it, each of the 21 admin pages opened directly after a reload matches the same page after visiting every page (screenshot difference 0.0%). Reload keeps the page for all 21; back returns to the previous page. Test adminPageReload.test.js (3) fails on the old page files.

Next: Phase 13 global UI/UX review, then Phase 14 security and QA.

<!-- TRACKER-UPDATE-UI-BC -->
## Work Log — 2026-12-01 (UI Block BC: Teachers, Teacher Profile Approvals, Announcements; frontend only)

Requested by the user: give these three pages the same fonts and UI as the other modules.

Measured in the browser against Examinations (the reference module page): the Teachers table used 9 to 10px text, Plus Jakarta Sans for the summary numbers and DM Sans for the row buttons, with a capitals eyebrow (ACADEMIC STAFF); Teacher Profile Approvals had capitals table headings and change tags, title-case labels (Administrator Note, Approve Changes) and a heading that touched the card edge; Announcements had an unstyled form (inputs inline with their labels, a one-line title field) and 9px status pills.

Changes: theme rules in src/styles/ems-theme.css give all three the module scale (section heading 21px Bricolage Grotesque, description 13px, summary numbers 30px, panel heading 19px, table headings and cells 13px in Inter, sentence case), text buttons for Edit and Delete, and themed fields. Announcements gets a laid-out form (title, text, audience and date side by side, save button) and themed error and success messages; Teacher Profile Approvals uses sentence-case labels and the heading Profile change requests. No behaviour, API or data change.

Evidence: computed styles match Examinations (table text 13px, summary numbers 30px Bricolage); no horizontal overflow at 1440px or 390px; Teachers edit form checked. Test adminPageStyling.test.js (3).

<!-- TRACKER-UPDATE-PHASE13-BD -->
## Work Log — 2026-12-01 (Phase 13, Block BD: one type system on every admin page; frontend only)

Browser audit of all 21 admin pages (every visible text element: font family, size, capitals) after Block BC. Found: older stylesheets (App.css, AdminModules.css) still named DM Sans and Plus Jakarta Sans, which the app does not load, so the browser fell back to other fonts for headings, header text and many buttons; text at 8 to 10px (record IDs forced to 8px with !important, fee and status pills, Receipt and Cancel buttons, payment history, pagination, examination and timetable row actions, message times); capitals eyebrows on Teacher Availability, Teacher Course Assignments and Attendance Reports; a blue Save button on Teacher Availability.

Changes: src/styles/ems-theme.css puts every page on Inter (text) and Bricolage Grotesque (headings) and sets 12 to 13px for the small labels, pills and row actions; the three pages lose the capitals eyebrow and get a section heading in the module style (Weekly availability, Course assignments, Attendance by course); the Teacher Availability button uses the theme green and sentence case. No behaviour, API or data change.

Evidence: the audit afterwards finds no foreign font and no text below 12px on any admin page except avatar initials; student and teacher portals have nothing below 11px. Tests: adminPageStyling.test.js adds 2.

Next: Phase 14 security and QA.

<!-- TRACKER-UPDATE-PHASE14-BE -->
## Work Log — 2026-12-01 (Phase 14, Block BE: security and QA; no migration)

Route matrix (sandbox): all 174 API routes were listed from the Express routers and called as anonymous, student and teacher with unknown IDs and empty bodies (nothing created). Anonymous reaches only POST /login and the three public registration routes; every other route answers 401. A student reaches only /me, /my/*, /student/*, message reply and read (owner checked in the controller), notifications, change password, and the read-only course, department and semester lists. A teacher reaches only /teachers/me/*, /teacher/attendance, /dashboard/teacher, the same shared self-service routes and the same lists. No administrator route answers a student or a teacher.

Other checks: helmet headers present (nosniff, frame options, HSTS, referrer policy, cross-origin policies); an unknown origin is refused (403); a 200 kB body answers 413; malformed JSON 400; an unsigned token 401; sessions are checked in user_sessions on every call (revoked or expired sessions, suspended accounts and unapproved students or teachers are refused); temporary passwords must be changed first; password change revokes the other sessions; login is throttled per identifier and address. SQL: every query is parameterised; the dynamic parts are fixed column lists or whitelisted table names. Frontend: no dangerouslySetInnerHTML, innerHTML or eval. npm audit: 0 vulnerabilities in backend production dependencies and in the frontend.

Defects found and fixed:
- Account enumeration by timing: a login for an unknown email or ID answered in about 3 ms, a known one in about 360 ms (one bcrypt comparison), so anyone could tell which accounts exist. An unknown account now runs one comparison against a random cost-12 hash; both take about 360 ms. The dummy hash can never let anyone in (the account must exist).
- An unknown /api address answered with Express's HTML error page; it now answers JSON 404.

Tests: securityHardening.test.js (2; the timing test fails on the old login). No data was changed.

Next: Phase 15 production readiness.

<!-- TRACKER-UPDATE-PHASE15-BF -->
## Work Log — 2026-12-01 (Phase 15, Block BF: production readiness; no migration, no data change)

Added:
- npm start (backend/server.js): checks the settings before starting and refuses with a named reason (missing or example JWT_SECRET, missing database settings; in production also a secret under 32 characters or no FRONTEND_URL); listens on HOST (default 127.0.0.1) and PORT; on Ctrl+C or a stop signal finishes requests in progress, closes idle connections and the database pool. The 364-line startup DDL (CREATE TABLE IF NOT EXISTS for 14 tables, ALTER TABLE on attendance_records) was removed: backend/schema creates all 14 tables on a fresh install (checked) and the live database already has them.
- npm run preflight (backend/scripts/preflight.js), read only: settings, database connection, pending migrations, database date against server date. Prints names and results, never a value.
- npm run db:backup (backend/scripts/dumpDatabase.js), read only for the database: mysqldump or mariadb-dump (found on PATH or under Program Files, or MYSQLDUMP), consistent snapshot with routines, triggers and events, password in a temporary option file deleted afterwards, file checked for the Dump completed marker. Backups stay in the git-ignored backend/database/backups.
- TRUST_PROXY setting (backend/app.js) so login throttling and registration limits count users, not a reverse proxy (the Block AQ observation).
- GET /api/health: 200 when the API and database answer, 503 when the database does not; no sign-in, no data.
- docs/PRODUCTION.md: settings, release checklist, running as a service, daily backups and retention, restore into a new database first, logs, audit and login logs.

Sandbox evidence: preflight passed (1 warning: not production); backup 564 KB, restored into a new database: 59 tables, 2 triggers, 54 students, 9 payments, 1043 audit entries, identical to the source; npm start served requests and stopped on SIGTERM; it refused to start without JWT_SECRET and, in production, with a short secret and no FRONTEND_URL; /api/health 200. Tests: productionReadiness.test.js (6).

<!-- TRACKER-UPDATE-BG -->
## Work Log — 2026-12-01 (Block BG: student Exams tab; frontend only)

Open observation from Block AV. The student Exams tab listed papers by course and date only, so a Midterm and a Final of the same course looked identical, and the admit card listed every paper of every examination under the name of the first one.

Changes (src/StudentPortal.jsx): the schedule has an Examination column (name and type); the paper name comes from the API (course name) with the course code; the admit card covers one examination, the next upcoming one by default, with a selector when there are several; its header shows that examination's name. Admit card field labels in sentence case.

Evidence: sandbox student with Midterm M3 and Final M3 on the same day: both rows show their examination; the admit card for Final M3 lists only the Final paper (14:00-16:00). Test studentExamsTab.test.js (2). No backend or data change.

Note (user, 2026-12-01): database backups are not wanted at this stage; npm run db:backup stays available but is not part of the routine.

<!-- TRACKER-UPDATE-BH -->
## Work Log — 2026-12-01 (Block BH: decided result weights, fee waiver and refund policy, per-ID registration limits; no migration)

Decisions (user, 2026-12-01): new weights for Quiz and Practical (numbers left to Claude), Supplementary replaces the Final, waiver plus refund for a scholarship after payment, registration limits per ID.

Results (backend/src/utils/publishedExamResults.js): course mark = Quiz 10% + Midterm 30% + Final 50% + Practical 10%. When a course has no published Quiz or Practical, the weights of the parts it has are scaled to 100% in the same proportion (Midterm and Final only: 37.5% and 62.5%). A published Supplementary replaces the Final. A course enters GPA only when its Midterm and Final (or Supplementary) are published; Quiz or Practical alone never does. The row name states the weights used, for example Midterm 37.5% + Supplementary 62.5%. Weights and the scaling rule are Claude's assumption, to be confirmed.

Fees (backend/src/controllers/feeController.js, src/FeeAdjustments.jsx, src/App.jsx): a waiver or discount may lower the charge to zero, also after full payment; money paid above the charge is a credit, returned in the invoice list and shown under Due; a refund returns at most the credit, so it never reopens a balance. Sandbox: 1000 paid, waiver 300 gives due 0 and credit 300; refunds above the credit and on an unpaid invoice refused; refund 300 leaves due 0, credit 0, charged 700, net paid 700.

Registration limits (backend/src/middleware/perIdRateLimit.js): verify and submit allow 5 attempts per registration ID and 100 per address in 15 minutes. Live: 12 different IDs from one address all reached the controller; the sixth attempt for one ID was refused.

Tests: publishedResults.test.js (15), feePolicy.test.js (3), registrationLimits.test.js (3). No stored mark, invoice or payment was changed; published results are recalculated with the new weights when they are read.

<!-- TRACKER-UPDATE-BI -->
## Work Log — 2026-12-02 (Block BI: holiday calendar, teacher workload limit, copy a semester timetable, print/PDF; migration 033)

Requested (user, 2026-12-01): the four timetable features, all of them.

Migration 033 (additive, idempotent): table academic_holidays (title, type, first and last day, notes, creator); column teachers.max_weekly_hours (NULL = college default); system_settings row timetable.teacher_max_weekly_hours = 20. Before it runs, the code treats the calendar as empty and applies no limit, so nothing breaks between the pull and the migration.

Holiday calendar (backend/src/controllers/holidayController.js, src/utils/holidayCalendar.js, routes/holidayRoutes.js): administrator list, add, edit, delete under timetable.manage; GET /api/my/holidays for any signed-in user (last 14 days and next 180). Name up to 150 characters, type Public holiday / College holiday / Semester break / Other, real dates in order, at most 120 days, duplicates refused. Effects: teacher attendance refused on a holiday; examination paper refused on a holiday; teacher dashboard shows holidayToday with no classes and no attendance tasks; student upcoming classes move past a holiday. Attendance already taken inside a new holiday is kept and its count is reported.

Teacher workload (src/utils/teacherWorkload.js, controllers/workloadController.js, routes/workloadRoutes.js): weekly load = class hours of the draft plus other published timetables, counted only in the weeks a class runs (its dates, and always inside its academic year). Entry create and update answer 409 teacher_workload above the limit (an edit that does not raise the load is allowed); publish lists every teacher over the limit. GET /api/timetable/workload?version_id, PUT /api/timetable/workload/default, PUT /api/timetable/workload/teachers/:id; all audited.

Copy a semester timetable (timetableVersionController.carryForwardEntries): a Draft may copy a version of the same department and semester from another academic year. Dates dropped, sections matched by code in the new year, teacher kept only with an active assignment for the course in the new year (teacher_course_id recalculated), inactive room cleared; copy_report returned and shown.

Defect fixed: a published timetable had no year boundary. A class without dates overlapped every other year, so last year's published timetable blocked this year's rooms and teachers (a copied 2025 timetable could not be published in 2026: 3 conflicts on the old code, 0 now), and last year's classes appeared in the teacher's timetable and today's classes. The published overlap rule, workload, teacher timetable, teacher dashboard and the attendance weekday check now use the timetable's academic year dates.

Print/PDF (src/timetablePrint.js): A4 landscape weekly grid with the holidays, from admin Timetable, teacher My timetable and student Class routine; the browser's print dialog saves a PDF. No new dependency.

Frontend: Timetable page tabs Weekly schedule / Teacher workload / Holiday calendar; New timetable > Copy classes from; workload conflicts named in the publish list. Teacher portal: holiday note on the dashboard, upcoming holidays, Print / PDF, attendance date on a holiday shows a notice and Save is disabled. Student portal: upcoming holidays and Print / PDF.

Test hygiene: feePolicy.test.js (Block BH) wrote an audit row through db.query and kept the test process open when backend/.env pointed at a reachable database; db.query is now stubbed there. The full suite now writes nothing to a reachable database (checked row counts before and after).

Evidence: backend 300/300; build passed; sandbox HTTP 63/63 (validation, roles, holiday effects, limits with dated classes, publish refusal, cross-year copy and publish); browser at 1440px and 390px. Tests: timetableCalendarWorkload.test.js (11), teacherDashboard.test.js (+1), serverLocalToday.test.js, routeAccess.test.js updated.

<!-- TRACKER-UPDATE-BJ -->
## Work Log — 2026-12-02 (Block BJ: timetable notifications; no migration)

Block BI ran on the user's PC: a74cfbf pushed, tests 300/300, migration 033 applied; the user confirmed the pages work after restarting the API.

backend/src/utils/timetableNotify.js. Publishing a timetable version notifies, after the commit, the teachers with a class in it and the students who see it in their timetable (department of the version, a selected course with a class in it, active enrollment in its year and semester, active login). Title "Timetable published", or "Timetable updated" when it replaced a published version of the same scope. A holiday that has not ended is announced to every active teacher and student when it is added, when its name, type or dates change (a change of notes alone is not announced), and when it is removed ("Holiday cancelled ... classes are held"). Type Timetable or Holiday. A notification failure is logged and never undoes the change. Responses carry the counts (publish: notified.teachers and notified.students; holidays: notified), shown in the administrator's notice.

Evidence: sandbox HTTP 73/73 (BI checks plus 10 for notifications: who is told, past holidays and notes-only edits not announced, a 2025 timetable not announced to a 2026 student). Tests: timetableNotifications.test.js (4). No schema or stored data change.

<!-- TRACKER-UPDATE-BK -->
## Work Log — 2026-12-02 (Block BK: teacher requests to move a class; migration 034)

Block BJ ran on the user's PC: 3dca734 pushed, tests 304/304.

Found: timetable_change_requests already existed (migration 018, baseline schema) with requested day, times and room, reason, lowercase status and reviewer, unused by any screen; Academic Structure already refuses to delete a room used by a pending request. A first draft of 034 with CREATE TABLE IF NOT EXISTS would have done nothing on that table; 034 instead adds seven nullable columns (version_id, teacher_id, current day, times, room id and room text) with keys and foreign keys. No existing row is changed.

backend/src/controllers/timetableRequestController.js. Teacher (GET, POST /api/teachers/me/timetable-requests, DELETE .../:id): a class of their own in a published timetable of the current academic year; new day and time differ from now; reason 5-500 characters; one waiting request per class; the move is checked when sent (room and section, same-version clashes, other published timetables, availability, workload) so a move that cannot work is refused at once; administrators are notified. Withdraw while waiting. Administrator (GET /api/timetable/change-requests?status=, PATCH .../:id/approve, PATCH .../:id/reject, timetable.manage): approve under the timetable write lock, refused if the class was moved or its timetable replaced since, re-runs every check, then moves the class (day, times; room kept) for every week and notifies the teacher (with the note) and the students of that class (course selected, active enrollment, same section); reject needs a reason and notifies the teacher. Request, approval, rejection and withdrawal are audited. The class's old day, time and room stay on the request.

Frontend: teacher My timetable has Request change per published class (inline form: day, start, end, reason), a "Change requested" mark, and My class change requests with status, review note and Withdraw. Admin Timetable has a Change requests tab with a pending count, status filter, and Approve or Reject with a note.

Evidence: sandbox HTTP 27/27 (validation, own classes only, no second waiting request, an approval refused while the room is taken and then approved, the student timetable shows the new time, notifications, audit, reject, withdraw); browser flow teacher to admin; no side scroll at 390px. Tests: timetableChangeRequests.test.js (4).

<!-- TRACKER-UPDATE-BL -->
## Work Log — 2026-12-02 (Block BL: timetable Excel export; frontend only, no migration)

Block BK ran on the user's PC: ce24659 pushed, tests 308/308, migration 034 applied. The first BK script had a damaged embedded bundle (a text replacement for the block name also changed the encoded data) and stopped at git fetch without changing anything; the corrected script ran. Block scripts are now checked on a copy of the repository that stops at the previous block.

src/xlsxExport.js: a small .xlsx writer (zip without compression, CRC-32, inline strings, numbers, bold frozen header, column widths), no new dependency. timetableSheets() builds sheet Classes (Saturday first, hours as numbers, columns that are empty on every row left out; the teacher's own export has no Teacher column) and sheet Holidays when there are any. Excel buttons: admin Timetable (selected version, its year's holidays, and a Teacher workload sheet), teacher My timetable, student Class routine. The page header's Export button still prints the page; unchanged.

Evidence: files downloaded in the browser from all three portals and opened with openpyxl (no warning) and LibreOffice; Bangla text and escaped characters kept; no side scroll at 390px. Tests: xlsxExport.test.js (2: zip structure and CRC, escaping, numbers, header style; sheet content and ordering).

<!-- TRACKER-UPDATE-BM -->
## Work Log — 2026-12-02 (Block BM: one class on several days; no migration)

Block BL ran on the user's PC: 95b9acc pushed, tests 310/310.

backend/src/controllers/timetableController.js createTimetableBulk, route POST /api/timetable/bulk (timetable.manage), before /:id. One class (course, teacher, time, room, section, session, dates) on 1-7 days of a Draft. Every day goes through the same checks as a single entry (room and section, course and teacher assignment, same-version clashes, other published timetables, availability, workload) in one transaction under the timetable lock, so a day added earlier in the request counts for the later ones; if any day fails nothing is saved and the answer starts with the day ("Tuesday: ..."). Each class is audited (TIMETABLE_CREATED with bulk_days). Legacy (unversioned) and published versions refused.

Frontend: Add schedule has "Also on" day chips (not when editing); the button reads "Add on N days" and the notice lists the days.

Evidence: sandbox HTTP 10/10 (validation, role, three days, all-or-nothing on a clash, workload across days of one request, lab room, audit, published refused); browser add on Monday, Wednesday, Friday. Tests: timetableBulk.test.js (3); timetableCalendarWorkload.test.js count updated.

<!-- TRACKER-UPDATE-BN -->
## Work Log — 2026-12-02 (Block BN: weekly grid with drag-and-drop; frontend only)

Block BM ran on the user's PC: 2e9bf68 pushed, tests 313/313.

src/AdminModules.jsx: Weekly schedule has List and Grid (remembered in the browser). Grid: days as columns from Saturday (Friday only when it has classes), hours as rows from an hour before the first class, classes placed by time and length, overlapping classes side by side, labs in blue. In a Draft a class is dragged to another day or time (15-minute steps, length kept, a dashed outline shows the drop); it is saved with PUT /api/timetable/:id carrying the class's other fields, so the server runs the same checks as Edit (clash, room and section, assignment, other published timetables, availability, workload). On a refusal nothing changes and the notice gives the reason. Published and legacy grids cannot be dragged. HTML drag and drop does not work on touch screens; there, Edit in the List view is used. No API or schema change.

Evidence: browser in the sandbox: Sunday 08:00 dragged to Wednesday 13:00 and saved; Tuesday 08:00 dragged onto it refused ("This section already has another class"), database unchanged; 0 of 2 published classes draggable; no side scroll at 390px. Tests: timetableGrid.test.js (2).

<!-- TRACKER-UPDATE-BO -->
## Work Log — 2026-12-02 (Block BO: automatic routine; no migration)

Block BN ran on the user's PC: be6f7fd pushed, tests 315/315.

Decisions (user, 2026-12-02): class days Sunday to Thursday; one-hour slots 08:00 to 15:00 (lunch 13:00-14:00, six slots a day); classes a week by credit; the routine goes into a new Draft.

backend/src/utils/routineGenerator.js (rules in ROUTINE_RULES and the placing logic, no database access) and backend/src/controllers/routineController.js, route POST /api/timetable/generate (timetable.manage), under the timetable write lock in one transaction. Units: every course of the department and semester for every active section of the year (or once without sections); teacher from the active assignment for the section, else the course-wide one; a unit without a teacher is placed without one and listed. Busy times: classes of every other published timetable that runs in the same academic year (teacher, room id and room name). Placing: labs first, then courses with more classes; the section's least busy day without that course, the earliest hour where section, teacher and a room large enough are free, the teacher is available (unavailable blocks, available windows) and under the weekly limit. The new Draft is version N+1 of the scope, titled "... Auto routine vN". Each placed class is then checked with the same rules as a class added by hand (room and section, assignment, same-version clash, other published timetables, availability, workload); a class that fails is removed and listed. Response: placed count, unplaced list with reasons, courses without a teacher. Audited (TIMETABLE_ROUTINE_GENERATED with the rules).

Frontend: Timetable > Auto routine (department, year, semester, the rules shown); on success the new Draft opens in Grid with the not-placed list. The grid hides Saturday too when it has no class.

Evidence: sandbox HTTP 14/14 with two sections, five courses (one lab) and three teachers: 24 classes placed, Sunday-Thursday only, within slots and outside lunch, no double booking, labs 3 hours in laboratories, credits on different days, a teacher's unavailable morning respected, the generated Draft published with every publish check passing; with a 6-hour limit the 4 hours over it are listed with the reason and no teacher is over the limit. Tests: routineGenerator.test.js (5).

<!-- TRACKER-UPDATE-BP -->
## Work Log — 2026-12-02 (Block BP: master plan closed; policy defaults, module verification, responsive review; no migration)

Block BO ran on the user's PC: fff4c74 pushed, tests 320/320. The user asked to finish everything left in the plan in one step.

Policy defaults (Claude's, to confirm; the user left them open): results: a part marked Exempted is not scored and the other parts carry its weight, so an Exempted Midterm lets the course enter GPA on the Final; an Exempted Final keeps it out; several Quizzes of a course are averaged (backend/src/utils/publishedExamResults.js, one query now reads Absent and Exempted). Fees: a single invoice only for an active student (409 otherwise); a new invoice or semester fee cannot be due in the past (400); the date fields start at today.

Verification of every row that was not yet verified (sandbox HTTP 34/34): course CRUD, student list, update, profile and deactivation, availability on create, update and publish, section of another year, room and section double booking, section and room capacity, lab rooms, five simultaneous saves of one slot (one stored), Academic Structure rooms and sections in the builder, and the fee defaults.

Phase 13 responsive review: 21 admin pages, the teacher portal and 12 student tabs at 390px and 1440px (68 views). Fixed: the Timetable header overflowed at 390px (buttons now wrap); the student Attendance table pushed the page to 670px (it now scrolls inside its card); text under 11px in the sidebar, admin dashboard cards, teacher portal (brand, stat labels, panel notes, course codes, day headings, task status) and student portal (class details, calendar heads, legend, table heads) lifted to 11-12px. After the fixes all 68 views have no side scroll and no text under 11px except avatar initials.

Tests: policyDefaults.test.js (5), responsiveReview.test.js (2). All feature rows in section 3 are now VERIFIED (sandbox or complete).

Follow-up (2026-12-02, same block): on the user's PC the BP tests stopped at 324/327. Cause: Git on Windows checks out changed files with CRLF line endings; BP changed src/App.jsx, which until then had LF on that PC, and three older tests that read App.jsx as text (adminPageReload, leaveRequestsPage) assume LF. Reproduced in the sandbox with core.autocrlf=true (324/327). Fix: backend/tests/lineEndings.setup.js, loaded by npm test (--require), gives text read from the frontend and backend src folders with LF endings; migration files are not touched (their checksums are read as stored). With CRLF: 327/327. Block scripts are now also checked on a CRLF checkout.

