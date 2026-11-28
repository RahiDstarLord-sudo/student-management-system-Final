process.env.JWT_SECRET = "automated-test-secret-only";

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

let queryHandler = (_sql, _params, callback) => callback(null, []);

const dbPath = require.resolve("../src/config/db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    query: (...args) => queryHandler(...args),
  },
};

const {
  requireAuth,
  requireStaff,
  requireTeacher,
  requireRole,
  requirePermission,
} = require("../src/middleware/authMiddleware");

beforeEach(() => {
  queryHandler = (_sql, _params, callback) => callback(null, []);
});

function invoke(middleware, req = {}) {
  return new Promise((resolve) => {
    const request = {
      headers: {},
      method: "GET",
      path: "/protected",
      ...req,
    };

    const response = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ status: this.statusCode, body, request });
      },
    };

    middleware(request, response, () =>
      resolve({ status: 200, next: true, request })
    );
  });
}

function token(id = 10) {
  return jwt.sign({ id }, process.env.JWT_SECRET);
}

function authRequest(overrides = {}) {
  return {
    headers: { authorization: `Bearer ${token()}` },
    ...overrides,
  };
}

function adminRow(overrides = {}) {
  return {
    id: 10,
    email: "admin@test.local",
    role: "admin",
    student_id: null,
    user_status: "active",
    must_change_password: 0,
    session_id: 100,
    registration_status: null,
    student_status: null,
    teacher_record_id: null,
    teacher_code: null,
    teacher_name: null,
    teacher_email: null,
    teacher_department: null,
    teacher_designation: null,
    teacher_status: null,
    teacher_registration_status: null,
    ...overrides,
  };
}

test("requireAuth rejects missing bearer token", async () => {
  const result = await invoke(requireAuth);
  assert.equal(result.status, 401);
});

test("requireAuth rejects invalid JWT", async () => {
  const result = await invoke(requireAuth, {
    headers: { authorization: "Bearer invalid.token.value" },
  });
  assert.equal(result.status, 401);
});

test("requireAuth rejects missing database session", async () => {
  const result = await invoke(requireAuth, authRequest());
  assert.equal(result.status, 401);
  assert.match(result.body.error, /Session is no longer valid/i);
});

test("requireAuth accepts active admin with valid session", async () => {
  queryHandler = (_sql, _params, callback) =>
    callback(null, [adminRow()]);

  const result = await invoke(requireAuth, authRequest());

  assert.equal(result.status, 200);
  assert.equal(result.request.user.role, "admin");
  assert.equal(result.request.user.id, 10);
  assert.equal(result.request.sessionId, 100);
});

test("requireAuth rejects suspended account", async () => {
  queryHandler = (_sql, _params, callback) =>
    callback(null, [adminRow({ user_status: "suspended" })]);

  const result = await invoke(requireAuth, authRequest());
  assert.equal(result.status, 403);
  assert.match(result.body.error, /suspended/i);
});

test("requireAuth rejects unapproved student", async () => {
  queryHandler = (_sql, _params, callback) =>
    callback(null, [
      adminRow({
        role: "student",
        student_id: "STU-10",
        registration_status: "pending",
        student_status: "active",
      }),
    ]);

  const result = await invoke(requireAuth, authRequest());
  assert.equal(result.status, 403);
  assert.match(result.body.error, /not active or approved/i);
});

test("requireAuth blocks student until temporary password changes", async () => {
  queryHandler = (_sql, _params, callback) =>
    callback(null, [
      adminRow({
        role: "student",
        student_id: "STU-10",
        registration_status: "approved",
        student_status: "active",
        must_change_password: 1,
      }),
    ]);

  const result = await invoke(requireAuth, authRequest());
  assert.equal(result.status, 403);
  assert.equal(result.body.code, "PASSWORD_CHANGE_REQUIRED");
});

test("requireAuth allows required password change endpoint", async () => {
  queryHandler = (_sql, _params, callback) =>
    callback(null, [
      adminRow({
        role: "student",
        student_id: "STU-10",
        registration_status: "approved",
        student_status: "active",
        must_change_password: 1,
      }),
    ]);

  const result = await invoke(
    requireAuth,
    authRequest({ method: "PUT", path: "/change-password" })
  );

  assert.equal(result.status, 200);
});

test("requireAuth rejects database errors safely", async () => {
  queryHandler = (_sql, _params, callback) =>
    callback(new Error("simulated database failure"));

  const original = console.error;
  console.error = () => {};
  try {
    const result = await invoke(requireAuth, authRequest());
    assert.equal(result.status, 500);
  } finally {
    console.error = original;
  }
});

test("requireStaff allows admin", async () => {
  const result = await invoke(requireStaff, { user: { role: "admin" } });
  assert.equal(result.status, 200);
});

test("requireStaff rejects student", async () => {
  const result = await invoke(requireStaff, { user: { role: "student" } });
  assert.equal(result.status, 403);
});

test("requireRole allows explicitly permitted role", async () => {
  const result = await invoke(requireRole("admin", "teacher"), {
    user: { role: "teacher" },
  });
  assert.equal(result.status, 200);
});

test("requireRole rejects unlisted role", async () => {
  const result = await invoke(requireRole("admin"), {
    user: { role: "student" },
  });
  assert.equal(result.status, 403);
});

test("requireTeacher rejects non-teacher", async () => {
  const result = await invoke(requireTeacher, {
    user: { role: "student" },
  });
  assert.equal(result.status, 403);
});

test("requireTeacher attaches teacher identity", async () => {
  const result = await invoke(requireTeacher, {
    user: {
      role: "teacher",
      teacherId: 25,
      teacherCode: "T-25",
      name: "Test Teacher",
      teacherEmail: "teacher@test.local",
      teacherDepartment: "CSE",
      teacherDesignation: "Lecturer",
    },
  });

  assert.equal(result.status, 200);
  assert.equal(result.request.teacher.id, 25);
  assert.equal(result.request.teacher.teacher_id, "T-25");
});

test("requirePermission rejects missing user", async () => {
  const result = await invoke(requirePermission("students.view"));
  assert.equal(result.status, 401);
});

test("requirePermission allows granted permission", async () => {
  queryHandler = (_sql, _params, callback) =>
    callback(null, [{ 1: 1 }]);

  const result = await invoke(requirePermission("students.view"), {
    user: { role: "admin" },
  });

  assert.equal(result.status, 200);
});

test("requirePermission rejects missing permission", async () => {
  const result = await invoke(requirePermission("students.delete"), {
    user: { role: "teacher" },
  });

  assert.equal(result.status, 403);
});

test("requirePermission handles database errors", async () => {
  queryHandler = (_sql, _params, callback) =>
    callback(new Error("simulated permission database failure"));

  const original = console.error;
  console.error = () => {};
  try {
    const result = await invoke(requirePermission("students.view"), {
      user: { role: "admin" },
    });
    assert.equal(result.status, 500);
  } finally {
    console.error = original;
  }
});
