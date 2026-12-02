const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const page = fs.readFileSync(path.join(__dirname, "..", "..", "frontend", "src", "AdminModules.jsx"), "utf8");

test("a class dragged in the grid is saved through the Edit route, so every timetable check runs", () => {
  const start = page.indexOf("async function moveEntry");
  const move = page.slice(start, page.indexOf("async function remove(id)", start));
  assert.match(move, /fetch\(`\$\{API_BASE\}\/timetable\/\$\{item\.id\}`, \{ method: "PUT"/);
  assert.match(move, /if \(!canEdit \|\| isLegacy \|\| movingId\) return;/);
  for (const field of ["course_id", "teacher_id", "room_id", "section_id", "session_type", "effective_from", "effective_until", "version_id"]) {
    assert.match(move, new RegExp(`${field}:`), `${field} is kept`);
  }
  assert.match(move, /await refreshEntries\(\)/);
});

test("only a Draft's classes can be dragged; published and legacy grids are read-only", () => {
  assert.match(page, /<WeekGrid items=\{items\} sections=\{sections\} editable=\{canEdit && !isLegacy\}/);
  assert.match(page, /draggable=\{editable && !busyId\}/);
  assert.match(page, /onDrop=\{editable \?/);
});
