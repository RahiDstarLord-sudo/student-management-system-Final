const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

// Phase 13 responsive review (Block BP): every admin page, the teacher portal and every student
// tab were opened at 390px and 1440px; these rules removed the last side scroll and tiny text.
const css = fs.readFileSync(path.join(__dirname, "..", "..", "frontend", "src", "styles", "ems-theme.css"), "utf8");

test("the header buttons wrap and the student attendance table scrolls inside its card on a phone", () => {
  const mobile = css.slice(css.lastIndexOf("@media (max-width: 760px)"));
  assert.match(mobile, /\.module-intro \.module-row-actions \{ flex-wrap: wrap; \}/);
  assert.match(mobile, /\.sp-table \{ display: block; min-width: 0; max-width: 100%; overflow-x: auto; \}/);
});

test("portal labels that were 8-10px are now readable", () => {
  for (const rule of [
    /\.teacher-brand span \{ font-size: 11px; \}/,
    /\.teacher-task-status \{ font-size: 12px !important; \}/,
    /\.teacher-day-group h3 \{ font-size: 12px; \}/,
    /\.sp-cal-head \{ font-size: 12px; \}/,
    /\.sp-table th \{ font-size: 12px; \}/,
    /main \.metric-card p \{ font-size: 12px; \}/,
  ]) assert.match(css, rule);
});
