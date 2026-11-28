const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  validateRoomAndSection,
} = require("../src/controllers/timetableController");

function createConnection({
  section = null,
  enrolledCount = 0,
  room = null,
} = {}) {
  return {
    async query(sql) {
      if (sql.includes("FROM sections s")) {
        return [section ? [section] : [], []];
      }

      if (sql.includes("FROM student_enrollments")) {
        return [[{ enrolled_count: enrolledCount }], []];
      }

      if (sql.includes("FROM rooms WHERE id")) {
        return [room ? [room] : [], []];
      }

      throw new Error("Unexpected SQL query: " + sql);
    },
  };
}

function sectionData(capacity = 40) {
  return {
    id: 1,
    status: "active",
    semester_id: 2,
    capacity,
    semester_name: "Fall",
    academic_year_id: 3,
    department_id: 4,
  };
}

function roomData({
  room_type = "classroom",
  capacity = 50,
} = {}) {
  return {
    id: 10,
    room_code: "R-101",
    room_type,
    capacity,
    status: "active",
  };
}

test("rejects a section when active enrollment exceeds section capacity", async () => {
  const connection = createConnection({
    section: sectionData(30),
    enrolledCount: 35,
  });

  const result = await validateRoomAndSection(connection, {
    sectionId: 1,
    semester: "Fall",
    versionId: null,
    roomId: null,
    sessionType: "lecture",
  });

  assert.equal(result.validation, "section_capacity");
  assert.equal(result.enrolled_count, 35);
  assert.equal(result.section_capacity, 30);
});

test("rejects a room when active enrollment exceeds room capacity", async () => {
  const connection = createConnection({
    section: sectionData(50),
    enrolledCount: 35,
    room: roomData({ capacity: 30 }),
  });

  const result = await validateRoomAndSection(connection, {
    sectionId: 1,
    semester: "Fall",
    versionId: null,
    roomId: 10,
    sessionType: "lecture",
  });

  assert.equal(result.validation, "room_capacity");
  assert.equal(result.enrolled_count, 35);
  assert.equal(result.room_capacity, 30);
  assert.equal(result.room_code, "R-101");
});

test("rejects a laboratory session assigned to a classroom", async () => {
  const connection = createConnection({
    room: roomData({ room_type: "classroom" }),
  });

  const result = await validateRoomAndSection(connection, {
    sectionId: null,
    semester: "Fall",
    versionId: null,
    roomId: 10,
    sessionType: "lab",
  });

  assert.equal(result.validation, "lab_room_compatibility");
  assert.equal(result.room_type, "classroom");
});

test("rejects a laboratory session without a selected room", async () => {
  const connection = createConnection();

  const result = await validateRoomAndSection(connection, {
    sectionId: null,
    semester: "Fall",
    versionId: null,
    roomId: null,
    sessionType: "lab",
  });

  assert.equal(result.validation, "lab_room_required");
});

test("accepts a laboratory session assigned to an active laboratory room", async () => {
  const connection = createConnection({
    room: roomData({ room_type: "laboratory", capacity: 50 }),
  });

  const result = await validateRoomAndSection(connection, {
    sectionId: null,
    semester: "Fall",
    versionId: null,
    roomId: 10,
    sessionType: "lab",
  });

  assert.equal(result, null);
});
