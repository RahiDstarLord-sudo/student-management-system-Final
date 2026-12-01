const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const db = require("../src/config/db");

// No role is granted any permission, so only routes that need no permission
// can reach their controller for a student or a teacher.
db.query = (sql, params, cb) => {
  if (typeof params === "function") cb = params;
  cb(null, []);
};

const SHARED = [/^\/courses$/, /^\/departments$/, /^\/semesters$/, /^\/registration\//, /^\/login$/, /^\/logout$/, /^\/change-password$/, /^\/messages\/:id\/(read|reply)$/, /^\/me(\/|$)/, /^\/my\/(notices|notifications|holidays)(\/|$)/];
const ALLOWED = {
  student: [...SHARED, /^\/my\//, /^\/student\//],
  teacher: [...SHARED, /^\/teacher\//, /^\/dashboard\/teacher$/],
};
const USERS = {
  student: { id: 1, role: "student", studentId: "S1" },
  teacher: { id: 2, role: "teacher", teacherId: 1, teacherCode: "T1" },
};

function reachesController(chain, user) {
  return new Promise((resolve) => {
    let index = 0;
    let finished = false;
    const finish = (value) => { if (!finished) { finished = true; resolve(value); } };
    const res = { status() { return this; }, json() { finish(false); return this; } };
    const req = { user, headers: {}, params: {}, body: {}, query: {} };

    function next() {
      if (index >= chain.length - 1) return finish(true);
      const handler = chain[index++];
      if (handler.name === "requireAuth") return next();
      try { handler(req, res, next); } catch { finish(false); }
    }

    next();
  });
}

async function collectReachable(role) {
  const dir = path.join(__dirname, "..", "src", "routes");
  const reached = [];

  for (const file of fs.readdirSync(dir)) {
    const router = require(path.join(dir, file));
    const uses = [];

    for (const layer of router.stack) {
      if (!layer.route) { uses.push(layer.handle); continue; }
      const chain = [...uses, ...layer.route.stack.map((item) => item.handle)];
      if (await reachesController(chain, USERS[role])) {
        reached.push({ file, method: Object.keys(layer.route.methods)[0].toUpperCase(), route: layer.route.path });
      }
    }
  }

  return reached;
}

for (const role of ["student", "teacher"]) {
  test(`a ${role} cannot reach an admin route without a role or permission guard`, async () => {
    const reached = await collectReachable(role);
    const unexpected = reached.filter((item) => !ALLOWED[role].some((pattern) => pattern.test(item.route)));

    assert.ok(reached.length > 0, "harness must reach the self-service routes");
    assert.deepEqual(unexpected, []);
  });
}