# Greenfield — production runbook

How to put a release live and keep it safe. Commands are for PowerShell on the server; run backend
commands from the `backend` folder.

## 1. Settings (`backend/.env`)

Create it from `backend/.env.example`. Never commit it, paste it into a chat or e-mail it.

| Setting | Production value |
|---|---|
| `NODE_ENV` | `production` (strict security headers; no localhost CORS) |
| `JWT_SECRET` | At least 32 random characters, unique to this server. Changing it signs everyone out. |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | A database account for the application only (not `root`), with rights on `greenfield_college` only. |
| `FRONTEND_URL` | The address the browser opens, with `https://`, for example `https://portal.example.edu`. Several: comma separated. |
| `PORT`, `HOST` | Default `5000` and `127.0.0.1`. Keep `127.0.0.1` when a reverse proxy runs on the same machine; use `0.0.0.0` only if the proxy is on another machine. |
| `TRUST_PROXY` | `1` behind one reverse proxy (nginx, IIS, a hosting load balancer), so login and registration limits count each user, not the proxy. Leave empty without a proxy. |
| `MYSQLDUMP` | Optional full path to `mysqldump.exe` or `mariadb-dump.exe` if `npm run db:backup` cannot find it. |

A random secret in PowerShell:

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

Frontend: `VITE_API_BASE` in `frontend/.env` (for example `https://portal.example.edu/api`) is read when
the frontend is built.

## 2. Release checklist

1. `npm run db:backup` — a backup before anything changes (section 4).
2. `npm run db:migrate:status` — read only; shows pending migrations.
3. If migrations are pending: `npm run db:migrate`, then `npm run db:migrate:status` again.
4. `npm test` — every test must pass.
5. In `frontend`: `npm run build` — the frontend goes to `frontend/dist/`.
6. `npm run preflight` — must end with `PREFLIGHT PASSED`. It checks the settings above, the database
   connection, that no migration is pending, and that the database and server agree on today's date.
   It prints names and results only, never a value from `.env`.
7. Start the API: `npm start` (section 3).
8. Sign in as an administrator, open the dashboard and one page of each module; sign in as a test
   student and a test teacher.

## 3. Running the API

`npm start` runs `backend/server.js`. It refuses to start when a required setting is missing or unsafe
(it prints which), listens on `HOST:PORT`, and on Ctrl+C or a stop signal finishes the requests in
progress and closes the database connections. It does not create or alter any table: the schema comes
from the migrations (`backend/database/migrations`) and, on a new installation, from `backend/schema`
(see the README).

Keep it running with a service manager, for example NSSM on Windows (`nssm install GreenfieldAPI`,
program `node`, arguments `server.js`, folder `...\backend`) or pm2 (`pm2 start server.js --name greenfield-api`).
Serve `frontend/dist/` and forward `/api` to the API with the web server (IIS, nginx, Caddy) over HTTPS.

## 4. Backups

`npm run db:backup` writes `backend/database/backups/greenfield_college-YYYYMMDD-HHMMSS.sql`
(mysqldump with a consistent snapshot, routines, triggers and events). It only reads the database. The
password goes to the dump tool in a temporary file that is deleted afterwards. It prints
`BACKUP OK` with the file size, or `BACKUP FAILED`, in which case the file must not be used.

- The backups folder is ignored by git. A backup holds every student's personal data: keep copies on
  an encrypted drive or storage that only administrators can reach, never in a shared folder or e-mail.
- Run it every day (Windows Task Scheduler: program `npm`, arguments `run db:backup`, start in `...\backend`)
  and before every release. Keep at least 14 daily copies and copy them off the server.

## 5. Restoring a backup

Restore into a new, empty database first, never straight over the live one:

```powershell
mysql -u root -p -e "CREATE DATABASE greenfield_restore_check CHARACTER SET utf8mb4"
cmd /c "mysql -u root -p greenfield_restore_check < backend\database\backups\greenfield_college-YYYYMMDD-HHMMSS.sql"
```

Compare it with what you expect (number of tables, students, payments, the latest audit log entries).
Only after that, and with the API stopped, replace the live database or point `DB_NAME` at the restored
copy. A restore throws away everything recorded after the backup, so record who decided it and why.

Tested in the sandbox (Block BF): a backup restored into a new database had the same 59 tables, 2
triggers and the same student, payment and audit-log counts.

## 6. Logs and monitoring

- The API writes to standard output and standard error; let the service manager keep them in files and
  rotate them. Errors are logged with their cause; the browser only sees a general message.
- `audit_logs` records every change made through the API (who, what, before and after) and
  `login_logs` every sign-in attempt. Review failed sign-ins and administrator actions regularly.
- Health check: `GET /api/health` answers `200 {"status":"ok","database":"ok"}`, or `503` when the
  database does not answer. It needs no sign-in and returns no data.

## 7. Known open decisions

See section 5 of `PROJECT_MASTER_TRACKER.md` (result rules for Quiz, Practical and Supplementary
examinations, fee refund and credit policy, the per-address registration limit for a campus network).
