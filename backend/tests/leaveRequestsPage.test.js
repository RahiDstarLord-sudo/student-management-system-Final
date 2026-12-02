const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The admin Leave Requests page called leaveDays() and leaveDate() without defining them, so
// the page went blank as soon as one request existed. Both helpers are now in App.jsx.
const app = fs.readFileSync(path.join(__dirname, "../../frontend/src/App.jsx"), "utf8");
function helper(name) {
  const start = app.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is defined in App.jsx`);
  const end = app.indexOf("\n}\n", start);
  return new Function(`${app.slice(start, end + 2)}; return ${name};`)();
}

test("leave days count both ends and never go below one", () => {
  const leaveDays = helper("leaveDays");
  assert.equal(leaveDays("2026-12-10", "2026-12-11"), 2);
  assert.equal(leaveDays("2026-12-20", "2026-12-20"), 1);
  assert.equal(leaveDays("2026-02-28", "2026-03-01"), 2);
  assert.equal(leaveDays("2026-03-28", "2026-03-30"), 3);
});

test("leave dates are shown as given, without a time zone shift", () => {
  const leaveDate = helper("leaveDate");
  assert.equal(leaveDate("2026-12-10"), "Dec 10, 2026");
  assert.equal(leaveDate("2027-01-01"), "Jan 01, 2027");
  assert.equal(leaveDate(""), "");
});

test("every helper the Leave Requests page calls is defined", () => {
  for (const name of ["leaveDays", "leaveDate"]) {
    assert.ok(app.includes(`${name}(leave.`), `${name} is used by the page`);
    assert.match(app, new RegExp(`function ${name}\\(`));
  }
});
