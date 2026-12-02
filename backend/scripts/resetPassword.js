#!/usr/bin/env node
// Sets a temporary password for one student or teacher (or the admin) who forgot theirs.
//   node scripts/resetPassword.js <teacher ID | student ID | email>
// The user must choose a new password at the next sign-in. Passwords are stored as bcrypt
// hashes, so an old password can never be read back; only replaced.
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const mysql = require("mysql2/promise");

const id = String(process.argv[2] || "").trim();
if (!id) {
  console.error("Usage: node scripts/resetPassword.js <teacher ID | student ID | email>");
  process.exit(1);
}

(async () => {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  const [rows] = await db.query(
    `SELECT u.id, u.email, u.role FROM users u LEFT JOIN teachers t ON t.user_id = u.id
     WHERE UPPER(u.email) = UPPER(?) OR UPPER(u.student_id) = UPPER(?) OR UPPER(t.teacher_id) = UPPER(?)`,
    [id, id, id]
  );
  if (rows.length !== 1) {
    console.error(rows.length ? "More than one account matches; use the email address." : `No account found for ${id}`);
    await db.end();
    process.exit(1);
  }
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let temp = "";
  for (let i = 0; i < 10; i += 1) temp += chars[crypto.randomInt(chars.length)];
  await db.query("UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?", [await bcrypt.hash(temp, 10), rows[0].id]);
  await db.query("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id) VALUES (NULL, 'PASSWORD_RESET_BY_SCRIPT', 'user', ?)", [String(rows[0].id)]).catch(() => {});
  console.log(`Password reset for ${rows[0].email} (${rows[0].role})`);
  console.log(`Temporary password: ${temp}`);
  console.log("They must choose a new password at the next sign-in.");
  await db.end();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
