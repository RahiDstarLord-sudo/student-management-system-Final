# Greenfield College — Student Management System

React + Vite frontend and Express + MySQL backend.

## Project layout

```text
Greenfield-Fresh/
├── frontend/                    # React + Vite application
│   ├── src/
│   │   ├── portal/              # Shared shell (sidebar, top bar, dark mode), UI kit, charts
│   │   ├── student/             # Student portal pages
│   │   ├── teacher/             # Teacher portal pages
│   │   ├── admin/               # New admin pages (learning, rules, semesters, help)
│   │   ├── services/            # API address and session guard
│   │   ├── styles/              # Theme
│   │   ├── App.jsx              # Login, routing, admin portal
│   │   ├── StudentPortal.jsx    # Student portal
│   │   └── TeacherPortal.jsx    # Teacher portal
│   ├── public/
│   ├── .env.example             # VITE_API_BASE
│   ├── package.json
│   └── vite.config.js
├── backend/                     # Express + MySQL/MariaDB API
│   ├── src/                     # config, controllers, middleware, routes, utils
│   ├── database/migrations/     # SQL schema changes 001-038
│   ├── schema/                  # Baseline for a fresh install
│   ├── scripts/                 # migrate, preflight, backup, createAdmin, demoSeed, resetPassword
│   ├── tests/
│   ├── .env.example
│   └── server.js
├── docs/PRODUCTION.md           # Release, backup and restore
├── PROJECT_MASTER_TRACKER.md
└── README.md
```

## Local setup

### 1. Environment

In PowerShell, from the project folder:

```powershell
Copy-Item .\backend\.env.example .\backend\.env
Copy-Item .\frontend\.env.example .\frontend\.env
```

Edit `backend/.env` and enter your own MySQL settings and a strong random `JWT_SECRET`.
Do not share or commit `.env`.

### 2. Install dependencies

```powershell
cd .\frontend
npm install
cd ..\backend
npm install
```

### 3. Start the application

Terminal 1 — backend:

```powershell
cd .\backend
npm start
```

`npm start` runs `server.js`, which checks the settings first and changes no table.
Keep this window open while you use the portal.

Terminal 2 — frontend:

```powershell
cd .\frontend
npm run dev
```

Frontend: `http://localhost:5173`  
Backend: `http://localhost:5000`

## Database

- Create/select the MySQL database named by `DB_NAME`.
- Use the existing database and migration history for an existing installation.
- SQL migrations are in `backend/database/migrations/`.

**Important:** Do not import the backup over your current database unless you intentionally want to restore that snapshot. It may overwrite or duplicate data depending on how it is imported. Back up the live database first.

## Migrations and deployment

Database migrations (run from `backend`):

```powershell
npm run db:migrate:status   # read-only: shows recorded and pending migrations
npm run db:migrate          # applies pending migrations in order
```

Back up the database before applying migrations to a live installation. Run migrations before starting the new backend version, because new code may query new columns.

Backend environment (`backend/.env`):

- `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, optional `DB_PORT` (default 3306).
- `JWT_SECRET`: required; the server does not start without it. Use a long random value.
- `PORT`: optional (default 5000).
- `NODE_ENV=production` enables the production security-header policy and disables the localhost CORS allowance.
- `FRONTEND_URL`: comma-separated list of browser origins allowed by CORS (required in production for the frontend to reach the API).

Frontend: `VITE_API_BASE` in `frontend/.env` (for example `https://api.example.edu/api`) is read at build time. Set it, then run `npm run build` in `frontend` and serve `frontend/dist` with any static web server.

Checks before a release: `npm test` in `backend` (all tests must pass), `npm run build` in `frontend`, and `npm run preflight` in `backend` (settings, database connection, pending migrations; read only). Back up first with `npm run db:backup`. The full release, backup and restore procedure is in `docs/PRODUCTION.md`.

New installation: create an empty `greenfield_college` database, then run `node scripts/migrate.js fresh-install` from `backend`, then `npm run db:migrate`. `fresh-install` refuses a database that already has tables. It loads `backend/schema` (all tables, the `teacher_courses` triggers, and the roles and permissions) and records migrations 001-024 as baseline without running them; later migrations then run normally. Then create the first admin account with `node scripts/createAdmin.js <email>` (password is typed at a hidden prompt; refuses if an admin account already exists).

## Student and teacher portals (redesign, 2026-12-02)

Both portals now share one frame (`frontend/src/portal/`): a sidebar grouped by area (collapsible on desktop,
a drawer on phones), a top bar with breadcrumbs, a light/dark switch, a notification bell and a
profile menu. The open page is kept in the address (`#/assignments`), so reload and Back keep it.

New modules (migrations `035` to `038`, run `npm run db:migrate`):

| Module | Teacher | Student |
|---|---|---|
| Assignments | create with deadline, marks and file; late and resubmission rules; see who submitted; grade with feedback | submit text and/or a file, resubmit until graded, see marks and feedback |
| Course materials | upload files or links by week | browse and download by course and week |
| Course announcements | post to one course; every enrolled student is notified | read on the dashboard and in each course |
| Performance | per-student attendance, exam and assignment percentages, grade distribution, low-attendance list, CSV export | — |
| Course evaluation | averages once at least 3 students answered | anonymous 5-question rating; answers are stored without the student |
| Admit card | — | blocked when fees due by the exam start or attendance is below `attendance.minimum_percentage` (75); an administrator can allow it (`/api/admin/admit-card-overrides`) |
| Digital ID card, transcript | — | ID card with QR code and photo; transcript and admit card print as PDF |

Also redesigned: both dashboards, course registration, attendance marking (one tap per student,
"mark the rest present"), and a password page for teachers. Uploaded files are kept in
`backend/uploads` (or `UPLOAD_DIR`) and are only served to the signed-in owner, the course teacher
or the enrolled student.

Admin portal: moved into the same frame (sidebar, dark mode, bell, breadcrumbs) and gained four pages:
**Learning Overview** (activity per course, courses without materials, evaluation ratings),
**Academic Rules** (minimum attendance, credit limit per semester, course evaluation open/closed,
course prerequisites), **Admit Card Overrides** and **Help Center**.

Course registration (migration `036_prerequisites_and_credit_limit.sql`): a request above the credit
limit (default 21) or for a course whose prerequisite the student has not passed is refused, when it
is sent and again when it is approved. The student sees the limit and "Needs CSE201" badges.

Semester progression and sections (migration `037_section_capacity.sql`): a student registers only
for the first semester they have not completed; later semesters stay locked and their courses
hidden until every course of the earlier one is passed (a registration already in progress is
kept). On approval the student is placed in the first section of the semester with a free seat;
when all are full the next section (B, C …) opens with `registration.section_capacity` seats
(default 40) and the administrators are notified to assign its teachers and timetable.

Student semesters (migration `038_student_current_semester.sql`): under **Student Semesters** the
administrator sets a student's current semester (one by one or for several students of a
department at once). The student then sees and registers for that semester only. "Automatic"
returns the student to the rule above (by results).

Forgotten password: `node scripts/resetPassword.js <teacher ID | student ID | email>` sets a
temporary password; the user picks a new one at the next sign-in.

New dependencies: `multer` (backend), `qrcode` (frontend). Run `npm install` in both folders.

### Demo data (empty database only)

```powershell
cd .\backend
node scripts/migrate.js fresh-install
npm run db:migrate
node scripts/demoSeed.js
```

It refuses to run if any user account exists. Every demo account uses the password `Demo@1234`:
admin `admin@greenfield.edu`, teachers `GCT-2026-0001` to `GCT-2026-0005`, students
`GC-2026-0001` to `GC-2026-0030` (`GC-2026-0002` has low attendance, `GC-2026-0003` owes fees).

## Security and project hygiene

- `.env`, `node_modules`, `dist`, and `.git` are intentionally not included in this cleaned source package.
- After downloading, create your own `backend/.env` from `.env.example`.
- Install dependencies with `npm install` in both the root and `backend` folders.
- One-off test scripts, backups and duplicate install notes were removed on 2026-12-02; the git history keeps them.

## Notes

See `PROJECT_MASTER_TRACKER.md` for the feature register and change history, and `docs/PRODUCTION.md` for releases.
