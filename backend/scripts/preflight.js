// Read-only release check: npm run preflight (from backend).
// Checks the environment settings, the database connection and the migration history.
// It prints only names and results, never a value from backend/.env, and changes nothing.
const fs = require("fs");
const path = require("path");

const MIGRATIONS_DIR = path.join(__dirname, "..", "database", "migrations");
const EXAMPLE_SECRET = "replace_with_a_long_random_secret";

// Pure check of the settings; returns [{ level: PASS|WARN|FAIL, message }].
function checkEnvironment(env) {
  const out = [];
  const add = (level, message) => out.push({ level, message });
  const production = env.NODE_ENV === "production";

  for (const name of ["DB_HOST", "DB_USER", "DB_NAME"]) {
    if (!env[name]) add("FAIL", `${name} is not set in backend/.env`);
  }
  if (env.DB_PASSWORD === undefined) add("WARN", "DB_PASSWORD is not set (an empty password is only acceptable on a local machine)");

  const secret = env.JWT_SECRET || "";
  if (!secret) add("FAIL", "JWT_SECRET is not set");
  else if (secret === EXAMPLE_SECRET) add("FAIL", "JWT_SECRET is still the example value");
  else if (secret.length < 32) add(production ? "FAIL" : "WARN", "JWT_SECRET is shorter than 32 characters");
  else add("PASS", "JWT_SECRET is set and long enough");

  if (env.PORT && !(Number.isInteger(Number(env.PORT)) && Number(env.PORT) > 0 && Number(env.PORT) < 65536)) {
    add("FAIL", "PORT is not a valid port number");
  }

  if (production) {
    const origins = String(env.FRONTEND_URL || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!origins.length) add("FAIL", "FRONTEND_URL must list the browser origins in production");
    else if (origins.some((o) => !/^https:\/\//.test(o))) add("WARN", "FRONTEND_URL has an origin without https://");
    else add("PASS", "FRONTEND_URL lists https origins");
    if (env.TRUST_PROXY === undefined) add("WARN", "TRUST_PROXY is not set; behind a reverse proxy every user shares the proxy address for login and registration limits");
  } else {
    add("WARN", "NODE_ENV is not production (development CORS and header policy)");
  }
  return out;
}

async function checkDatabase(env) {
  const out = [];
  let mysql;
  try { mysql = require("mysql2/promise"); } catch { return [{ level: "FAIL", message: "mysql2 is not installed (run npm install in backend)" }]; }
  let conn;
  try {
    conn = await mysql.createConnection({
      host: env.DB_HOST, port: Number(env.DB_PORT || 3306), user: env.DB_USER,
      password: env.DB_PASSWORD, database: env.DB_NAME, connectTimeout: 8000,
    });
    await conn.query("SELECT 1");
    out.push({ level: "PASS", message: "database connection works" });
    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d{3}_.*\.sql$/.test(f));
    const [[row]] = await conn.query("SELECT COUNT(*) AS n FROM schema_migrations");
    const recorded = Number(row.n);
    if (recorded < files.length) out.push({ level: "FAIL", message: `${files.length - recorded} migration(s) pending: run npm run db:migrate:status, back up, then npm run db:migrate` });
    else out.push({ level: "PASS", message: `migrations recorded ${recorded}, files ${files.length}` });
    const [[tz]] = await conn.query("SELECT @@session.time_zone AS tz, DATE_FORMAT(NOW(), '%Y-%m-%d') AS today");
    const pad = (n) => String(n).padStart(2, "0");
    const d = new Date();
    const localToday = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (tz.today !== localToday) out.push({ level: "WARN", message: `database date ${tz.today} differs from server date ${localToday} (database time zone ${tz.tz})` });
  } catch (err) {
    out.push({ level: "FAIL", message: `database check failed: ${err.code || err.message}` });
  } finally {
    if (conn) await conn.end().catch(() => {});
  }
  return out;
}

async function main() {
  require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });
  const results = [...checkEnvironment(process.env), ...(await checkDatabase(process.env))];
  for (const r of results) console.log(`${r.level.padEnd(4)} | ${r.message}`);
  const fails = results.filter((r) => r.level === "FAIL").length;
  const warns = results.filter((r) => r.level === "WARN").length;
  console.log(`\nPREFLIGHT ${fails ? "FAILED" : "PASSED"}: ${fails} fail, ${warns} warning(s)`);
  process.exit(fails ? 1 : 0);
}

if (require.main === module) main();

module.exports = { checkEnvironment, checkDatabase };
