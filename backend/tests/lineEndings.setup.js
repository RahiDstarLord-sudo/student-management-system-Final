// Loaded before every test file (package.json "test" uses --require). Tests that check source
// code read the files as text; on Windows, Git may check them out with CRLF line endings, which
// made such checks fail only there. Text read from the frontend or backend src folders is given
// with LF endings, as stored in Git. Other files (migrations, for their checksums) are untouched.
const fs = require("fs");
const path = require("path");

const SOURCE_DIRS = [path.resolve(__dirname, "..", "src"), path.resolve(__dirname, "..", "..", "frontend", "src")];
const original = fs.readFileSync;

fs.readFileSync = function readFileSyncLf(file, options) {
  const result = original.apply(this, arguments);
  const encoding = typeof options === "string" ? options : options && options.encoding;
  if (typeof result === "string" && encoding && typeof file === "string") {
    const full = path.resolve(file);
    if (SOURCE_DIRS.some((dir) => full.startsWith(dir + path.sep))) return result.replace(/\r\n/g, "\n");
  }
  return result;
};
