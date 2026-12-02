const { test } = require("node:test");
const assert = require("node:assert/strict");
// CRC-32 here, not zlib.crc32, which older Node versions do not have.
function crc32(data) {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

const lib = import("../../frontend/src/xlsxExport.js");

// Reads the stored (uncompressed) zip that xlsxBytes writes: name -> text, checking each CRC.
function unzip(bytes) {
  const buf = Buffer.from(bytes);
  const files = {};
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const method = buf.readUInt16LE(at + 8);
    const crc = buf.readUInt32LE(at + 14);
    const size = buf.readUInt32LE(at + 18);
    const nameLen = buf.readUInt16LE(at + 26);
    const extraLen = buf.readUInt16LE(at + 28);
    const name = buf.slice(at + 30, at + 30 + nameLen).toString("utf8");
    const data = buf.slice(at + 30 + nameLen + extraLen, at + 30 + nameLen + extraLen + size);
    assert.equal(method, 0, "stored");
    assert.equal(crc32(data), crc, `CRC of ${name}`);
    files[name] = data.toString("utf8");
    at += 30 + nameLen + extraLen + size;
  }
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50, "end of central directory");
  assert.equal(buf.readUInt16LE(buf.length - 12), Object.keys(files).length, "entry count");
  return files;
}

test("the Excel export is a valid workbook with escaped text, numbers and a bold frozen header", async () => {
  const { xlsxBytes } = await lib;
  const files = unzip(xlsxBytes([{ name: "Classes", rows: [["Course", "Hours"], ["Discrete <Math> & \"Logic\"", 1.5], ["প্রোগ্রামিং", 3]], widths: [30, 8] }]));
  for (const part of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]) {
    assert.ok(files[part], part);
  }
  const sheet = files["xl/worksheets/sheet1.xml"];
  assert.match(sheet, /Discrete &lt;Math&gt; &amp; &quot;Logic&quot;/);
  assert.match(sheet, /<c r="B2"><v>1.5<\/v><\/c>/);
  assert.match(sheet, /প্রোগ্রামিং/);
  assert.match(sheet, /<c r="A1" s="1" t="inlineStr">/);
  assert.match(sheet, /state="frozen"/);
  assert.match(files["xl/workbook.xml"], /<sheet name="Classes"/);
});

test("the timetable export sorts Saturday first, counts hours and leaves out empty columns", async () => {
  const { timetableSheets } = await lib;
  const [classes, holidays] = timetableSheets([
    { day_of_week: "Monday", start_time: "14:00:00", end_time: "15:30:00", course_code: "CSE-102", course_name: "Discrete", teacher_name: "Rahim", room: "R101", session_type: "lecture" },
    { day_of_week: "Saturday", start_time: "09:00", end_time: "10:00", course_code: "CSE-101", course_name: "Programming", teacher_name: "Karim", room: "LAB1", session_type: "lab" },
  ], [{ start_date: "2026-12-16", end_date: "2026-12-16", title: "Victory Day", holiday_type: "Public holiday" }]);
  assert.deepEqual(classes.rows[0], ["Day", "Start", "End", "Hours", "Course code", "Course", "Teacher", "Room", "Session"]);
  assert.deepEqual(classes.rows[1], ["Saturday", "09:00", "10:00", 1, "CSE-101", "Programming", "Karim", "LAB1", "Laboratory"]);
  assert.equal(classes.rows[2][3], 1.5);
  assert.equal(holidays.name, "Holidays");
  assert.deepEqual(holidays.rows[1].slice(0, 3), ["2026-12-16", "2026-12-16", "Victory Day"]);
  const teacherView = timetableSheets([{ day_of_week: "Monday", start_time: "09:00", end_time: "10:00", teacher_name: "Rahim" }], [], { teacher: false });
  assert.ok(!teacherView[0].rows[0].includes("Teacher"), "a teacher's own export has no Teacher column");
  assert.equal(teacherView.length, 1, "no holidays sheet without holidays");
});
