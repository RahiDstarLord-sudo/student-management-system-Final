const crypto = require("crypto");

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

// Checksums of the same file content with the line-ending style changed.
// The byte order mark is kept exactly as it appears in the file.
function lineEndingVariants(buffer) {
  const text = buffer.toString("utf8");
  const lf = text.replace(/\r\n/g, "\n");

  return {
    raw: sha256(buffer),
    lf: sha256(Buffer.from(lf, "utf8")),
    crlf: sha256(Buffer.from(lf.replace(/\n/g, "\r\n"), "utf8")),
  };
}

// Whitespace-insensitive form of a migration: no BOM, LF line endings,
// no trailing spaces or tabs, no trailing blank lines.
function canonicalSql(text) {
  return text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\s+$/, "");
}

function canonicalChecksum(buffer) {
  return sha256(canonicalSql(buffer.toString("utf8")));
}

// Migrations that were applied from the earlier project folder. Their recorded
// checksum was calculated from files with mixed line endings. The SQL in the
// current files is identical apart from BOM, line endings and trailing
// whitespace (verified read-only on 2026-11-29).
//
// An entry is accepted only when BOTH values match exactly:
//   recorded  - the checksum currently stored in schema_migrations
//   canonical - the whitespace-insensitive checksum of the current file
// Any further change to the file, or to the stored checksum, is rejected again.
const ACCEPTED_DRIFT = {
  "009_create_communication_security.sql": {
    recorded: "84afc4a1039d0974cf64fa0665f64cceb40e04d0c0e9e0a97be1aa6600a88341",
    canonical: "801b503ee0258a227cd176ac02d97bab757ff271dc227b2c0c1b1aac2b555fbd",
  },
  "017_enforce_teacher_course_assignment_uniqueness.sql": {
    recorded: "7e948c1ced1047b95f6bdbbd3ccb799206ba9190bc2dc54c64d6d991adc2c52c",
    canonical: "0ad89a612bda2da8d182eb404eac0a96696e069464b609aedca6d318b21aae95",
  },
  "018_comprehensive_timetable_foundation.sql": {
    recorded: "d956766106cedacf6e1746de676790701c34c8c13b604af24283008c1ab3d189",
    canonical: "e2812b494178839e24a2ae018bf499aabc7b5a372ff9b260f6b49c2b39c0d79b",
  },
  "019_academic_structure_management_permissions.sql": {
    recorded: "9ec3c4f438dd46218073032330dbaacc3903b2937fd33456d3582def1cdcec8a",
    canonical: "5e36bff5c9fba995c378717736351e5cfc858ee3cb989cd40a697ea0fab06323",
  },
};

function verifyRecordedChecksum(name, recordedChecksum, buffer) {
  const variants = lineEndingVariants(buffer);

  if (recordedChecksum === variants.raw) {
    return { ok: true, mode: "exact" };
  }

  if (recordedChecksum === variants.lf || recordedChecksum === variants.crlf) {
    return { ok: true, mode: "line-endings-only" };
  }

  const pinned = ACCEPTED_DRIFT[name];

  if (
    pinned &&
    pinned.recorded === recordedChecksum &&
    pinned.canonical === canonicalChecksum(buffer)
  ) {
    return { ok: true, mode: "accepted-drift" };
  }

  return { ok: false, mode: "mismatch" };
}

module.exports = {
  ACCEPTED_DRIFT,
  canonicalChecksum,
  canonicalSql,
  lineEndingVariants,
  verifyRecordedChecksum,
};
