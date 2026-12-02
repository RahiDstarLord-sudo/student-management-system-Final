const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Block BG: the student Exams tab names the examination of every paper, and the admit card covers
// one examination at a time (a Midterm and a Final used to share one card titled after the first).
const portal = fs.readFileSync(path.join(__dirname, "../../frontend/src/StudentPortal.jsx"), "utf8");
const tab = portal.slice(portal.indexOf("function ExamsTab("), portal.indexOf("\n}\n", portal.indexOf("function ExamsTab(")));

test("the schedule shows an Examination column with the examination name", () => {
  assert.match(tab, /<th>Examination<\/th>/);
  assert.match(tab, /<strong>\{e\.examName\}<\/strong>/);
});

test("the admit card lists the papers of one examination and can switch between them", () => {
  assert.match(tab, /const cardPapers = exams\.filter\(\(e\) => e\.examId === cardId\)/);
  assert.match(tab, /\{cardPapers\.map\(/);
  assert.match(tab, /aria-label="Examination for the admit card"/);
  assert.match(tab, /Admit card\{cardExam \? ` · \$\{cardExam\.name\}` : ""\}/);
});
