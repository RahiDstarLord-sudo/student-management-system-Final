const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  ACCEPTED_DRIFT,
  lineEndingVariants,
  verifyRecordedChecksum,
} = require("../scripts/migrationChecksum");

const MIGRATIONS_DIR = path.join(__dirname, "..", "database", "migrations");

function sample(text) {
  return Buffer.from(text, "utf8");
}

test("accepts a recorded checksum that matches the file bytes exactly", () => {
  const buffer = sample("SELECT 1;\r\nSELECT 2;\r\n");
  const result = verifyRecordedChecksum("900_x.sql", lineEndingVariants(buffer).raw, buffer);
  assert.deepEqual(result, { ok: true, mode: "exact" });
});

test("accepts a file whose only difference is LF versus CRLF", () => {
  const crlf = sample("SELECT 1;\r\nSELECT 2;\r\n");
  const lf = sample("SELECT 1;\nSELECT 2;\n");
  const recordedFromLf = lineEndingVariants(lf).raw;
  const recordedFromCrlf = lineEndingVariants(crlf).raw;

  assert.equal(verifyRecordedChecksum("900_x.sql", recordedFromLf, crlf).ok, true);
  assert.equal(verifyRecordedChecksum("900_x.sql", recordedFromCrlf, lf).ok, true);
  assert.equal(verifyRecordedChecksum("900_x.sql", recordedFromLf, crlf).mode, "line-endings-only");
});

test("keeps the byte order mark significant for line-ending-only matches", () => {
  const withBom = sample("\uFEFFSELECT 1;\n");
  const withoutBom = sample("SELECT 1;\n");
  const result = verifyRecordedChecksum("900_x.sql", lineEndingVariants(withoutBom).raw, withBom);
  assert.equal(result.ok, false);
});

test("rejects a file whose SQL changed after it was recorded", () => {
  const original = sample("SELECT 1;\n");
  const changed = sample("SELECT 2;\n");
  const result = verifyRecordedChecksum("900_x.sql", lineEndingVariants(original).raw, changed);
  assert.deepEqual(result, { ok: false, mode: "mismatch" });
});

test("rejects trailing-whitespace drift for a migration that is not pinned", () => {
  const original = sample("SELECT 1;\n");
  const spaced = sample("SELECT 1;   \n");
  const result = verifyRecordedChecksum("900_x.sql", lineEndingVariants(original).raw, spaced);
  assert.equal(result.ok, false);
});

test("accepts every pinned migration only for the current repository file", () => {
  for (const [name, pin] of Object.entries(ACCEPTED_DRIFT)) {
    const buffer = fs.readFileSync(path.join(MIGRATIONS_DIR, name));
    const result = verifyRecordedChecksum(name, pin.recorded, buffer);
    assert.deepEqual(result, { ok: true, mode: "accepted-drift" }, name);
  }
});

test("rejects a pinned migration when the stored checksum is different", () => {
  const name = Object.keys(ACCEPTED_DRIFT)[0];
  const buffer = fs.readFileSync(path.join(MIGRATIONS_DIR, name));
  const result = verifyRecordedChecksum(name, "0".repeat(64), buffer);
  assert.equal(result.ok, false);
});

test("rejects a pinned migration when its SQL is edited", () => {
  const name = Object.keys(ACCEPTED_DRIFT)[0];
  const edited = Buffer.concat([
    fs.readFileSync(path.join(MIGRATIONS_DIR, name)),
    sample("\r\nDROP TABLE users;\r\n"),
  ]);
  const result = verifyRecordedChecksum(name, ACCEPTED_DRIFT[name].recorded, edited);
  assert.equal(result.ok, false);
});

test("does not apply a pin to a different migration name", () => {
  const [name, pin] = Object.entries(ACCEPTED_DRIFT)[0];
  const buffer = fs.readFileSync(path.join(MIGRATIONS_DIR, name));
  const result = verifyRecordedChecksum("999_other.sql", pin.recorded, buffer);
  assert.equal(result.ok, false);
});
