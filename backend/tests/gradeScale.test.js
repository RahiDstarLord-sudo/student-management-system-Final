const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const { GRADE_SCALE, gradeForPercentage } = require("../src/utils/gradeScale");

test("grade scale boundaries follow the institutional scale", () => {
  const cases = [[100, "A+", 5], [80, "A+", 5], [79.99, "A", 4], [70, "A", 4], [60, "A-", 3.5], [50, "B", 3], [40, "C", 2], [33, "D", 1], [32.99, "F", 0], [0, "F", 0], ["x", "F", 0]];
  for (const [value, grade, point] of cases) {
    const result = gradeForPercentage(value);
    assert.equal(result.grade, grade, String(value));
    assert.equal(result.point, point, String(value));
  }
  assert.equal(GRADE_SCALE.length, 7);
});

test("no controller or util declares its own grade scale", () => {
  const src = path.join(__dirname, "..", "src");
  const offenders = [];
  for (const dir of ["controllers", "utils"]) {
    for (const file of fs.readdirSync(path.join(src, dir))) {
      if (file === "gradeScale.js") continue;
      if (/const GRADE_SCALE = \[/.test(fs.readFileSync(path.join(src, dir, file), "utf8"))) offenders.push(`${dir}/${file}`);
    }
  }
  assert.deepEqual(offenders, []);
});