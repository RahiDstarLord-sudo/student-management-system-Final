# GREENFIELD COLLEGE — PROJECT MASTER TRACKER

Last updated: 2026-11-27
Status: PROJECT RECOVERY IN PROGRESS
Source of truth: Current source code + observed test output + verified database state.

## 1. Project Overview

| Item | Current information |
|---|---|
| Project | Greenfield College Student Management System |
| Path | Windows user Documents/student-management-system-final |
| Frontend | React 19, Vite 7 |
| Backend | Node.js, Express 5 |
| Database | MySQL/MariaDB (MariaDB 10.11 reported historically) |
| DB driver | mysql2 |
| Authentication | JWT + database sessions |
| Authorization | Role and permission middleware |
| Frontend entry | src/main.jsx |
| Frontend API config | src/services/apiConfig.js |
| Backend app | backend/app.js |
| Backend startup | backend/server.js |
| Routes | backend/src/routes |
| Controllers | backend/src/controllers |
| Migrations | backend/database/migrations |
| Development OS | Windows / PowerShell |
| Git branch | main |
| Last confirmed HEAD | 0d2ccfe |
| Remote | origin/main |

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
| FND-01 | Express app/server separation | Implemented | N/A | N/A | Import smoke check passed | Syntax passed | IMPLEMENTED — NOT TESTED |
| FND-02 | Frontend production build | N/A | Implemented | N/A | Build passed | Build evidence | VERIFIED COMPLETE |
| FND-03 | API base URL configuration | N/A | Implemented | N/A | Variable mismatch under investigation | Not tested | IN PROGRESS |
| AUTH-01 | Login | Implemented | Implemented | Existing users/sessions | Partial | Middleware tests only | IMPLEMENTED — NOT TESTED |
| AUTH-02 | Logout/session invalidation | Implemented | Implemented | user_sessions migration | Partial | Route auth only | IMPLEMENTED — NOT TESTED |
| AUTH-03 | JWT/session validation | Implemented | N/A | Existing session table | Middleware tested | PASS | VERIFIED COMPLETE (middleware scope only) |
| AUTH-04 | Password change | Implemented | Implemented | Existing users | Partial | Auth gate tested | IMPLEMENTED — NOT TESTED |
| AUTH-05 | Role and permission enforcement | Implemented | Role-based UI exists | Roles/permissions migrations | Partial | Middleware tests PASS | IMPLEMENTED — NOT TESTED |
| ACAD-01 | Academic structure CRUD | Implemented | Implemented | Migration 002/018 | Partial | Auth route test only | IMPLEMENTED — NOT TESTED |
| ACAD-02 | Department management | Implemented | Present in app | Existing schema | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| ACAD-03 | Semester management | Implemented | Present in app | Existing schema | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| ACAD-04 | Academic year management | Implemented | Present in app | Existing schema | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| STUD-01 | Student registration options | Implemented | Implemented | Existing academic data | Partial | Invalid input covered | IMPLEMENTED — NOT TESTED |
| STUD-02 | Registration verification | Implemented | Implemented | Activation codes | Partial | Invalid input covered | IMPLEMENTED — NOT TESTED |
| STUD-03 | Registration submission | Implemented | Implemented | Student/user/profile tables | Partial | Invalid input covered | IMPLEMENTED — NOT TESTED |
| STUD-04 | Registration approval/rejection | Implemented | Admin page exists | Existing schema | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| STUD-05 | Student CRUD/profile | Implemented | Admin/student portal | Existing schema | Partial | Auth gate tested | IMPLEMENTED — NOT TESTED |
| STUD-06 | Student course selection | Implemented | Present in app | Existing schema | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| TEACH-01 | Teacher profile/portal | Implemented | Implemented | Teacher profile migrations | Partial | Auth route tested | IMPLEMENTED — NOT TESTED |
| TEACH-02 | Teacher profile approval | Implemented | Admin page exists | Existing schema | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| TEACH-03 | Teacher course assignment | Implemented | Page exists | Migration 017 | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| TEACH-04 | Teacher availability CRUD | Implemented | Page exists | Migration 018 | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| COURSE-01 | Course CRUD | Implemented | Present in app | Existing schema | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| ATT-01 | Attendance CRUD/session workflow | Implemented | Present in app | Migration 006 | Partial | Auth gate tested | IMPLEMENTED — NOT TESTED |
| EXAM-01 | Examination CRUD | Implemented | Admin page exists | Migration 007 | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| EXAM-02 | Exam course/component setup | Implemented | Admin page exists | Migration 007 | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| EXAM-03 | Marks entry | Implemented | Present in app | Existing schema | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| EXAM-04 | Result calculation/publication | Implemented | Present in app | Migration 014 | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| FEE-01 | Fee/invoice management | Implemented | Present in app | Migration 008 | Partial | Auth gate tested | IMPLEMENTED — NOT TESTED |
| LEAVE-01 | Student leave workflow | Implemented | Present in app | Existing schema | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| MSG-01 | Message/communication workflow | Implemented | Admin UI exists | Migration 009 | Partial | Not tested | IMPLEMENTED — NOT TESTED |
| TIME-01 | Timetable CRUD | Implemented | Admin builder exists | Migration 018 | Partial | Historical tests reported | IMPLEMENTED — NOT TESTED |
| TIME-02 | Transactional writes | Implemented in controller | N/A | Existing schema | Not reverified | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-03 | Teacher conflict prevention | Implemented historically | Conflict UI exists | Existing schema | Historical test reported | Historical PASS | IMPLEMENTED — NOT TESTED |
| TIME-04 | Room conflict prevention | Implemented historically | Conflict UI exists | Existing schema | Historical test reported | Historical PASS | IMPLEMENTED — NOT TESTED |
| TIME-05 | Section conflict prevention | Implemented historically | Conflict UI exists | Existing schema | Historical test reported | Historical PASS | IMPLEMENTED — NOT TESTED |
| TIME-06 | Date-range conflict prevention | Implemented historically | Conflict UI exists | Existing schema | Historical test reported | Historical PASS | IMPLEMENTED — NOT TESTED |
| TIME-07 | Draft version creation | Implemented | Admin UI exists | Migration 018 | Partial | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-08 | Version-scoped entries | Implemented | Admin UI exists | Migration 018 | Partial | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-09 | Draft editing protection | Implemented historically | UI exists | Existing schema | Not reverified | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-10 | Publish validation | Implemented | Conflict UI exists | Existing schema | Partial | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-11 | Archive workflow | Implemented | Admin UI exists | Existing schema | Partial | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-12 | Teacher availability integration | Implemented | Availability page exists | Migration 018 | Partial | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-13 | Availability validation Create | Implemented historically | N/A | Existing schema | Not reverified | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-14 | Availability validation Update | Implemented historically | N/A | Existing schema | Not reverified | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-15 | Availability validation Publish | Implemented historically | Conflict UI exists | Existing schema | Not reverified | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-16 | Academic Structure integration | Implemented | Academic structure page | Migration 018 | Partial | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-17 | Room selection | Implemented | Admin UI exists | Migration 018 | Partial | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-18 | Section selection | Implemented | Admin UI exists | Migration 018 | Partial | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-19 | Section academic validation | Implemented historically | UI exists | Existing schema | Not reverified | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-20 | Room/section conflict validation | Implemented historically | UI exists | Existing schema | Not reverified | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-21 | Publish conflict rejection | Implemented | Conflict UI exists | Existing schema | Partial | Not reverified | IMPLEMENTED — NOT TESTED |
| TIME-22 | Section capacity validation | Implemented in controller | Capacity displayed | Migration 018 | Fake DB test passed | Create/Update + Publish tested | TESTING |
| TIME-23 | Room capacity validation | Implemented in controller | Capacity displayed | Migration 018 | Fake DB test passed | Create/Update + Publish tested | TESTING |
| TIME-24 | Lab-room compatibility | Implemented in controller | Room type selection | Migration 018 | Fake DB test passed | Create/Update + Publish tested | TESTING |
| TIME-25 | Academic calendar/holiday validation | Not established | Not established | Not established | Not tested | Not tested | NOT STARTED |
| TIME-26 | Teacher workload limits | Not established | Not established | Not established | Not tested | Not tested | NOT STARTED |
| TIME-27 | Admin timetable dashboard | Partial evidence | Admin timetable UI | Existing schema | Not fully tested | Not tested | IMPLEMENTED — NOT TESTED |
| TIME-28 | Weekly timetable builder | Partial evidence | Admin timetable UI | Existing schema | Not fully tested | Not tested | IMPLEMENTED — NOT TESTED |
| TIME-29 | Recurring schedules | Not established | Not established | Not established | Not tested | Not tested | NOT STARTED |
| TIME-30 | Drag-and-drop | Not established | Not established | N/A | Not tested | Not tested | NOT STARTED |
| TIME-31 | Copy/bulk scheduling | Not established | Not established | Existing schema | Not tested | Not tested | NOT STARTED |
| TIME-32 | Auto timetable generation | Not established | Not established | Existing schema | Not tested | Not tested | NOT STARTED |
| TIME-33 | PDF export | Not established | Not established | N/A | Not tested | Not tested | NOT STARTED |
| TIME-34 | Excel export | Not established | Not established | N/A | Not tested | Not tested | NOT STARTED |
| TIME-35 | Print view | Not established | Not established | N/A | Not tested | Not tested | NOT STARTED |
| TIME-36 | Teacher timetable | Route exists historically | Teacher portal exists | Existing schema | Not tested | Not tested | IMPLEMENTED — NOT TESTED |
| TIME-37 | Teacher reschedule requests | Not established | Not established | Not established | Not tested | Not tested | NOT STARTED |
| TIME-38 | Student timetable | Not established | Not established | Existing schema | Not tested | Not tested | NOT STARTED |
| TIME-39 | Enrollment-based filtering | Not established | Not established | Existing schema | Not tested | Not tested | NOT STARTED |
| TIME-40 | Timetable notifications | Not established | Not established | Existing schema | Not tested | Not tested | NOT STARTED |
| TIME-41 | Admin/Teacher/Student authorization | Middleware exists | Role UI exists | Roles/permissions | Partial | Partial middleware tests | IMPLEMENTED — NOT TESTED |
| QA-01 | Backend auth middleware tests | Implemented | N/A | DB mocked | Tested | 19/19 PASS | VERIFIED COMPLETE (middleware scope only) |
| QA-02 | HTTP app integration tests | Implemented | N/A | No live DB workflow | Tested | 8/8 PASS | VERIFIED COMPLETE (tested cases only) |
| QA-03 | Frontend production build | N/A | Tested | N/A | N/A | PASS | VERIFIED COMPLETE |
| QA-04 | Full module CRUD integration | Partial | Partial | Not verified | Not verified | Not complete | IN PROGRESS |
| QA-05 | Full role isolation | Middleware exists | UI exists | Existing permissions | Not verified | Partial | IN PROGRESS |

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
- backend/database/migrations/001 through 018
- backend/tests/authMiddleware.test.js
- backend/tests/app.integration.test.js

Confirmed route families include authentication, students, teachers, courses, departments, semesters, academic years, student course selection, attendance, fees, results, examinations, exam results, leave, messages, password changes, timetable, timetable versions, academic structure and teacher availability.

Confirmed frontend production build passed on 2026-11-27.
Confirmed backend syntax check passed for 77 JavaScript files on 2026-11-27.
Confirmed backend automated tests passed 27/27 on 2026-11-27.

## 5. Incomplete Work Register

- Full frontend/backend API mapping not completed.
- API environment variable naming requires reconciliation: frontend uses VITE_API_BASE; root .env.example declares VITE_API_BASE_URL.
- Actual frontend runtime API integration not fully tested.
- Module-level CRUD success/failure workflows not verified.
- Full Admin/Teacher/Student data isolation not verified.
- Actual live database schema and migration status need read-only re-verification.
- Capacity/lab validation: 8/8 controller-level tests passed using fake DB connections; live DB integration remains unverified.
- Academic calendar, workload validation, recurring scheduling, drag/drop, bulk scheduling, auto-generation, exports, teacher reschedule requests, student timetable and notifications are not yet established.
- Existing app.js extraction and test changes remain uncommitted and must be preserved.

## 6. Duplicate and Cleanup Register

No duplicate source files confirmed in this recovery pass.
Historical cleanup removed prior backups/duplicates; do not repeat cleanup without fresh evidence.
Potentially temporary file: backend/scripts/cleanup_timetable_conflict_test.js. Purpose and safety must be inspected before any removal.
Do not remove any file based on age or naming alone.

## 7. Database Change Register

Migration directory: backend/database/migrations.
Current source inventory: 001–018, sequential, 18 SQL files.
Migration 018: comprehensive timetable foundation.
Historical handoff reports 18 total / 18 recorded / 0 pending and says migration 018 was applied. This is historical evidence only; current database status is NOT REVERIFIED.
Historical handoff reports Published timetable Version 1 must be preserved.
Historical handoff reports temporary Version 2 and test timetable/availability records were cleaned.
No migrations are approved or to be executed by this tracker.
Current DB schema, applied migration checksums, actual records and constraints remain to be verified read-only.

## 8. Test Evidence Register

| Test ID | Date | Scope | Input / Scenario | Expected | Actual | Result | Cleanup |
|---|---|---|---|---|---|---|---|
| TEST-AUTH-001 | 2026-11-27 | Auth middleware | 19 authentication/role/permission scenarios | Correct allow/deny and safe DB errors | 19 passed | PASS | Mocked DB; no live records |
| TEST-HTTP-001 | 2026-11-27 | HTTP integration | Security headers, malformed JSON, oversized body, CORS, 404, protected routes, registration validation, timetable/academic structure auth | Correct HTTP status and protection | 8 passed | PASS | No live DB workflow |
| TEST-BUILD-001 | 2026-11-27 | Frontend build | npm run build | Production bundle builds | Exit code 0 | PASS | Generated dist output |
| TEST-SYNTAX-001 | 2026-11-27 | Backend syntax | node --check over 77 JS files | No syntax errors | 0 errors | PASS | No data changes |
| TEST-TIME-CAP-001 | 2026-11-27 | Timetable Create/Update resource validation | Section capacity, room capacity, lab-room requirement and valid lab room | Reject invalid cases and accept valid lab room | 5 passed | PASS | Fake DB connection; no live records |
| TEST-TIME-PUB-001 | 2026-11-27 | Timetable Publish resource validation | Section capacity, room capacity, lab-room compatibility | Return 409 and rollback; no commit | 3 passed | PASS | Fake DB connection; no live records |
| TEST-API-MAP-001 | Not yet run | Frontend/API integration | Map frontend requests to backend route/method | Every request maps correctly | Unknown | UNVERIFIED | Read-only inspection |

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
Verify Section Capacity + Room Capacity + Lab-Room Compatibility implementation and test coverage.

CURRENT TASK STATUS:
TESTING — 8/8 isolated fake-DB controller tests passed; live DB integration and preservation of published Version 1 remain unverified.

NEXT ACTION:
Perform read-only verification of live DB migration status, relevant capacity/room schema and existing published Version 1. Do not run migrations or modify records.

BLOCKERS:
- Live DB schema, migration state and published Version 1 preservation not reverified.
- Live DB schema and migration state not reverified.
- Full frontend/API integration mapping pending.

REQUIRED APPROVALS:
- Explicit approval required before any migration execution.
- Explicit approval required before destructive database changes or real-record modification.
- Explicit approval required before Git push.
- No approval currently granted for those actions.

LAST VERIFIED RESULT:
- 27/27 backend tests passed on 2026-11-27.
- Frontend production build passed on 2026-11-27.
- Backend syntax check passed on 77 files on 2026-11-27.
- Source contains capacity/lab checks in timetableController.js and timetableVersionController.js; 8/8 isolated controller tests passed on 2026-11-27.
- Migrations 001–018 exist in backend/database/migrations.

Only one implementation task may be active at a time.
Update this file after every task using observed evidence.


## Live Database Verification — 2026-11-27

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
