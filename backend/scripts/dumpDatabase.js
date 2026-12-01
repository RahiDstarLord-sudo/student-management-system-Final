// Database backup: npm run db:backup (from backend). Read-only for the database.
// Writes backend/database/backups/<DB_NAME>-YYYYMMDD-HHMMSS.sql with mysqldump (or mariadb-dump).
// The password goes to the dump tool in a temporary option file that only this user can read and
// that is deleted afterwards, so it never appears on a command line or in this script's output.
// The backups folder is ignored by git: a backup holds every student's personal data.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const BACKUP_DIR = path.join(__dirname, "..", "database", "backups");

function findDumpTool(env) {
  const candidates = [env.MYSQLDUMP, "mysqldump", "mariadb-dump"];
  if (process.platform === "win32") {
    for (const base of ["C:\\Program Files", "C:\\Program Files (x86)"]) {
      if (!fs.existsSync(base)) continue;
      for (const dir of fs.readdirSync(base).filter((d) => /^(MariaDB|MySQL)/i.test(d))) {
        const root = path.join(base, dir);
        const bins = [path.join(root, "bin")].concat(
          fs.readdirSync(root).filter((d) => /^MySQL Server/i.test(d)).map((d) => path.join(root, d, "bin")));
        for (const bin of bins) for (const exe of ["mysqldump.exe", "mariadb-dump.exe"]) candidates.push(path.join(bin, exe));
      }
    }
  }
  for (const tool of candidates.filter(Boolean)) {
    const probe = spawnSync(tool, ["--version"], { encoding: "utf8" });
    if (probe.status === 0) return tool;
  }
  return null;
}

// Arguments for the dump tool; the password is never one of them.
function dumpArgs(optionFile, env, outFile) {
  return [
    `--defaults-extra-file=${optionFile}`,
    "--single-transaction", "--routines", "--triggers", "--events",
    "--default-character-set=utf8mb4", "--hex-blob",
    `--result-file=${outFile}`,
    env.DB_NAME,
  ];
}

function optionFileText(env) {
  const quote = (v) => `"${String(v ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return `[client]\nhost=${quote(env.DB_HOST || "localhost")}\nport=${Number(env.DB_PORT || 3306)}\nuser=${quote(env.DB_USER)}\npassword=${quote(env.DB_PASSWORD)}\n`;
}

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function main() {
  require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });
  const env = process.env;
  if (!env.DB_NAME || !env.DB_USER) { console.error("DB_NAME and DB_USER must be set in backend/.env"); process.exit(1); }
  const tool = findDumpTool(env);
  if (!tool) { console.error("mysqldump or mariadb-dump was not found. Set MYSQLDUMP in backend/.env to its full path."); process.exit(1); }

  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const outFile = path.join(BACKUP_DIR, `${env.DB_NAME}-${stamp()}.sql`);
  const optionFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gf-dump-")), "client.cnf");
  fs.writeFileSync(optionFile, optionFileText(env), { mode: 0o600 });

  console.log(`Backing up ${env.DB_NAME} with ${path.basename(tool)} ...`);
  const code = await new Promise((resolve) => {
    const child = spawn(tool, dumpArgs(optionFile, env, outFile), { stdio: ["ignore", "inherit", "inherit"] });
    child.on("close", resolve);
    child.on("error", () => resolve(1));
  });
  fs.rmSync(path.dirname(optionFile), { recursive: true, force: true });

  const size = fs.existsSync(outFile) ? fs.statSync(outFile).size : 0;
  const tail = size ? fs.readFileSync(outFile, "utf8").slice(-200) : "";
  if (code !== 0 || !size || !/Dump completed/.test(tail)) {
    console.error(`BACKUP FAILED (exit ${code}); the file is incomplete and must not be used.`);
    process.exit(1);
  }
  console.log(`BACKUP OK | ${outFile} | ${(size / 1024).toFixed(0)} KB`);
}

if (require.main === module) main();

module.exports = { dumpArgs, optionFileText, findDumpTool };
