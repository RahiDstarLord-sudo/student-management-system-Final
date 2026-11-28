const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const app = require("../app");

let server;
let port;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  port = server.address().port;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    );
  }
});

function request({ method = "GET", path = "/", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: "127.0.0.1",
      port,
      method,
      path,
      headers: {
        ...(body !== undefined ? {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
        } : {}),
        ...headers,
      },
    }, res => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", chunk => data += chunk);
      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: data,
      }));
    });

    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

test("HTTP app disables X-Powered-By and sends security headers", async () => {
  const res = await request();

  assert.equal(res.headers["x-powered-by"], undefined);
  assert.ok(res.headers["x-content-type-options"]);
  assert.equal(res.status, 404);
});

test("HTTP app rejects malformed JSON with 400", async () => {
  const res = await request({
    method: "POST",
    path: "/api/__integration_test__",
    body: '{"broken":',
  });

  assert.equal(res.status, 400);
  assert.match(res.body, /Invalid JSON request body/);
});

test("HTTP app rejects request bodies larger than 100 KB", async () => {
  const res = await request({
    method: "POST",
    path: "/api/__integration_test__",
    body: JSON.stringify({ data: "x".repeat(102400) }),
  });

  assert.equal(res.status, 413);
  assert.match(res.body, /too large/i);
});

test("HTTP app rejects an unapproved CORS origin", async () => {
  const res = await request({
    headers: { Origin: "https://blocked.integration-test.invalid" },
  });

  assert.equal(res.status, 403);
  assert.match(res.body, /Origin not allowed/);
});

test("HTTP app returns 404 for an unknown API endpoint", async () => {
  const res = await request({
    path: "/api/__definitely_missing_integration_test__",
  });

  assert.equal(res.status, 404);
});


test("protected API endpoints reject unauthenticated requests", async () => {
  const endpoints = [
    { method: "GET", path: "/api/students" },
    { method: "GET", path: "/api/me" },
    { method: "GET", path: "/api/teachers/me" },
    { method: "GET", path: "/api/my/attendance" },
    { method: "GET", path: "/api/my/fees" },
    { method: "GET", path: "/api/my/results" },
    { method: "PUT", path: "/api/change-password", body: "{}" },
    { method: "POST", path: "/api/logout", body: "{}" },
  ];

  for (const endpoint of endpoints) {
    const res = await request(endpoint);
    assert.equal(
      res.status,
      401,
      endpoint.method + " " + endpoint.path + " should reject unauthenticated access; got " + res.status
    );
  }
});


test("registration endpoints validate invalid input without database access", async () => {
  const cases = [
    {
      path: "/api/registration/verify",
      body: {},
      expected: 400,
      message: /Registration type, ID and activation code are required/,
    },
    {
      path: "/api/registration/verify",
      body: { type: "unknown", id: "TEST-001", activationCode: "ABC123" },
      expected: 400,
      message: /Registration type, ID and activation code are required/,
    },
    {
      path: "/api/registration/submit",
      body: {},
      expected: 400,
      message: /All required registration fields must be completed/,
    },
    {
      path: "/api/registration/submit",
      body: {
        type: "student",
        id: "GC-TEST-001",
        activationCode: "ABC123",
        name: "Test Student",
        email: "not-an-email",
        password: "StrongPass123",
      },
      expected: 400,
      message: /Enter a valid email address/,
    },
  ];

  for (const item of cases) {
    const res = await request({
      method: "POST",
      path: item.path,
      body: JSON.stringify(item.body),
    });

    assert.equal(res.status, item.expected, item.path + " returned unexpected status");
    assert.match(res.body, item.message);
  }
});

test("timetable and academic structure routes require authentication", async () => {
  const endpoints = [
    { method: "GET", path: "/api/timetable" },
    { method: "POST", path: "/api/timetable" },
    { method: "GET", path: "/api/timetable/versions" },
    { method: "POST", path: "/api/timetable/versions" },
    { method: "GET", path: "/api/academic-structure/faculties" },
    { method: "POST", path: "/api/academic-structure/sections" },
  ];

  for (const endpoint of endpoints) {
    const res = await request({
      method: endpoint.method,
      path: endpoint.path,
      body: endpoint.method === "POST" ? "{}" : undefined,
    });

    assert.equal(
      res.status,
      401,
      endpoint.method + " " + endpoint.path + " should require authentication; got " + res.status
    );
  }
});
