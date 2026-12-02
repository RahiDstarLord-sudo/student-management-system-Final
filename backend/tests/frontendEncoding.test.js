const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// UTF-8 text that was decoded as Windows-1252 and saved again shows up as sequences such as
// "â–¦" (for a box icon) or "à§³" (for the Taka sign). Rendered pages must not contain them.
const SRC = path.join(__dirname, "..", "..", "frontend", "src");
const MOJIBAKE = /[Â-ô][\u0080-¿ŒœŠšŸŽžƒˆ˜–—‘-„†-•…‰‹›€™]/;

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(jsx?|mjs)$/.test(entry.name) ? [full] : [];
  });
}

test("frontend source files contain no mis-encoded (mojibake) text", () => {
  const found = [];
  for (const file of sourceFiles(SRC)) {
    fs.readFileSync(file, "utf8").split(/\r?\n/).forEach((line, index) => {
      if (MOJIBAKE.test(line)) found.push(`${path.relative(SRC, file)}:${index + 1}`);
    });
  }
  assert.deepEqual(found, []);
});

test("student fee amounts use the Taka sign", () => {
  const portal = fs.readFileSync(path.join(SRC, "StudentPortal.jsx"), "utf8");
  assert.match(portal, /return "৳" \+ v\.toLocaleString/);
});
