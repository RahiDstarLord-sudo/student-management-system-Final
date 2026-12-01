// Greenfield API: production start (npm start).
// The tables come from the migrations and backend/schema (fresh install); this file changes no
// table. The former startup DDL (table creation for 14 tables at every start) was removed in Block BF.
require("dotenv").config();

const { checkEnvironment } = require("./scripts/preflight");

const problems = checkEnvironment(process.env).filter((item) => item.level === "FAIL");
if (problems.length) {
  for (const item of problems) console.error(`Cannot start: ${item.message}`);
  process.exit(1);
}

const app = require("./app");
const db = require("./src/config/db");

const port = Number(process.env.PORT || 5000);
// Listen on this machine only unless HOST says otherwise (put a reverse proxy in front for the network).
const host = process.env.HOST || "127.0.0.1";

const server = app.listen(port, host, () => {
  console.log(`Greenfield API running on http://${host}:${port} (${process.env.NODE_ENV || "development"})`);
});

// Finish the requests in progress, then close the database pool.
function shutdown(signal) {
  console.log(`${signal} received: stopping the API`);
  server.close(() => {
    db.end(() => process.exit(0));
  });
  // Keep-alive connections with no request in flight would hold close() open.
  if (typeof server.closeIdleConnections === "function") server.closeIdleConnections();
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
