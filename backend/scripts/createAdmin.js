// Creates the first admin account on a new installation.
// Usage (from backend): node scripts/createAdmin.js admin@college.edu
// Refuses if an admin account already exists. The password is
// typed at a hidden prompt and stored only as a bcrypt hash.
const path = require("path");
const readline = require("readline");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env"), quiet: true });

const EXPECTED_DATABASE = "greenfield_college";
const ADMIN_ROLES = ["admin"]; // the system has exactly three roles: admin, teacher, student

function loadBcrypt() {
  for (const name of ["bcrypt", "bcryptjs"]) {
    try { return require(name); } catch (_) { /* try the next one */ }
  }
  throw new Error("Neither bcrypt nor bcryptjs is installed in backend/node_modules.");
}

function validateEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 100;
}

function validatePassword(password) {
  if (typeof password !== "string" || password.length < 10) return "Password must be at least 10 characters.";
  if (password.length > 72) return "Password must be at most 72 characters (bcrypt limit).";
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    return "Password must contain a lowercase letter, an uppercase letter and a digit.";
  }
  return null;
}

// rows: [{ role_key, permission_count }] for roles that exist in the roles table.
function pickAdminRole(rows) {
  const candidates = rows
    .filter((row) => ADMIN_ROLES.includes(row.role_key))
    .sort((a, b) => Number(b.permission_count) - Number(a.permission_count) || ADMIN_ROLES.indexOf(a.role_key) - ADMIN_ROLES.indexOf(b.role_key));
  return candidates.length ? candidates[0].role_key : null;
}

// One reader for every question, so piped input with several lines works too.
function createPrompter() {
  const tty = Boolean(process.stdin.isTTY);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
  let muted = false;
  if (tty) rl._writeToOutput = (text) => { if (!muted) process.stdout.write(text); };
  const lines = [];
  const waiters = [];
  rl.on("line", (line) => (waiters.length ? waiters.shift()(line) : lines.push(line)));
  rl.on("close", () => { while (waiters.length) waiters.shift()(null); });
  return {
    askHidden(question) {
      process.stdout.write(question);
      muted = true;
      return new Promise((resolve) => {
        const done = (value) => { muted = false; process.stdout.write("\n"); resolve(value); };
        if (lines.length) done(lines.shift()); else waiters.push(done);
      });
    },
    close() { rl.close(); },
  };
}

async function main() {
  const email = (process.argv[2] || "").trim().toLowerCase();
  if (!validateEmail(email)) throw new Error("Usage: node scripts/createAdmin.js <admin email>");
  if (process.env.DB_NAME !== EXPECTED_DATABASE) throw new Error(`This script is restricted to ${EXPECTED_DATABASE}.`);

  const mysql = require("mysql2/promise");
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });

  try {
    const [existing] = await connection.query("SELECT COUNT(*) AS n FROM users WHERE role IN (?)", [ADMIN_ROLES]);
    if (Number(existing[0].n) > 0) {
      console.log(`REFUSED: ${existing[0].n} admin account(s) already exist. Nothing was changed.`);
      return;
    }
    const [taken] = await connection.query("SELECT COUNT(*) AS n FROM users WHERE email = ?", [email]);
    if (Number(taken[0].n) > 0) throw new Error("That email already belongs to a user. Nothing was changed.");

    const [roleRows] = await connection.query(
      `SELECT r.role_key, COUNT(rp.id) AS permission_count
       FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id
       WHERE r.role_key IN (?) GROUP BY r.role_key`, [ADMIN_ROLES]);
    const role = pickAdminRole(roleRows);
    if (!role) throw new Error("No admin role in the roles table. Run fresh-install first.");

    const prompter = createPrompter();
    let password, again;
    try {
      password = await prompter.askHidden("Password for " + email + ": ");
      const problem = validatePassword(password);
      if (problem) throw new Error(problem + " Nothing was changed.");
      again = await prompter.askHidden("Repeat password: ");
    } finally {
      prompter.close();
    }
    if (again !== password) throw new Error("Passwords do not match. Nothing was changed.");

    const bcrypt = loadBcrypt();
    const hash = await bcrypt.hash(password, 12);

    await connection.beginTransaction();
    try {
      const [result] = await connection.query(
        "INSERT INTO users (email, password_hash, role, status, must_change_password) VALUES (?, ?, ?, 'active', 0)",
        [email, hash, role]);
      await connection.query(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, new_values) VALUES (NULL, 'ADMIN_BOOTSTRAPPED', 'user', ?, ?)",
        [String(result.insertId), JSON.stringify({ email, role, source: "scripts/createAdmin.js" })]);
      await connection.commit();
      console.log(`CREATED: ${role} account ${email} (user id ${result.insertId}). Sign in with it now.`);
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  } finally {
    await connection.end();
  }
}

module.exports = { validateEmail, validatePassword, pickAdminRole };

if (require.main === module) {
  main().catch((error) => { console.error("FAILED: " + error.message); process.exitCode = 1; });
}