const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ROUTINE_RULES, isLab, meetingsFor, startTimes, generateRoutine, toMin } = require("../src/utils/routineGenerator");

const course = (id, code, credits, name = code) => ({ id, course_code: code, course_name: name, credits });
const busyNone = () => ({ teacher: new Map(), room: new Map(), roomText: new Map() });
const rooms = [{ id: 1, room_code: "R101", room_type: "classroom", capacity: 60 }, { id: 2, room_code: "LAB1", room_type: "laboratory", capacity: 30 }];

test("the rules the user chose: Sunday-Thursday, one-hour slots 08:00-15:00, lunch 13:00-14:00", () => {
  assert.deepEqual(ROUTINE_RULES.days, ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"]);
  assert.deepEqual(startTimes(60).map((m) => m / 60), [8, 9, 10, 11, 12, 14]);
  assert.deepEqual(startTimes(180).map((m) => m / 60), [8, 9, 10], "a 3-hour lab never crosses lunch");
});

test("a theory course meets once per credit; a lab once for 3 hours", () => {
  assert.equal(meetingsFor(course(1, "CSE-101", 3)).length, 3);
  assert.equal(meetingsFor(course(2, "MAT-101", 2)).length, 2);
  assert.ok(isLab(course(3, "CSE-103", 1.5)));
  assert.ok(isLab(course(4, "PHY-110", 3, "Physics Lab")));
  assert.deepEqual(meetingsFor(course(3, "CSE-103", 1.5)), [{ minutes: 180, lab: true }]);
});

test("the generator never double books and spreads a course over different days", () => {
  const teacher = { id: 7, name: "Rahim", assignmentId: 70, limit: 20, load: 0 };
  const units = ["A", "B"].flatMap((sec, i) => [
    { key: `1:${sec}`, course: course(1, "CSE-101", 3), sectionId: 10 + i, sectionCode: sec, enrolled: 30, teacher },
    { key: `3:${sec}`, course: course(3, "CSE-103", 1.5), sectionId: 10 + i, sectionCode: sec, enrolled: 25, teacher: null },
  ]);
  const { placed, unplaced } = generateRoutine({ units, rooms, busy: busyNone(), availability: new Map() });
  assert.equal(unplaced.length, 0);
  assert.equal(placed.length, 8);
  const clash = (key) => placed.some((a, i) => placed.some((b, j) => j > i && a[key] !== null && a[key] === b[key] && a.day === b.day && toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end)));
  assert.ok(!clash("sectionId") && !clash("teacherId") && !clash("roomId"));
  for (const sec of [10, 11]) {
    const days = placed.filter((p) => p.courseId === 1 && p.sectionId === sec).map((p) => p.day);
    assert.equal(new Set(days).size, 3);
  }
  assert.ok(placed.filter((p) => p.sessionType === "lab").every((p) => p.roomId === 2));
});

test("busy times, unavailability and the weekly limit are respected; what cannot fit is reported", () => {
  const teacher = { id: 7, name: "Rahim", assignmentId: 70, limit: 2, load: 0 };
  const busy = busyNone();
  // the teacher teaches elsewhere every day at 08:00, and is away on Sunday
  busy.teacher.set(7, ROUTINE_RULES.days.map((day) => ({ day, start: 480, end: 540 })));
  const availability = new Map([[7, [{ day: "Sunday", start: 480, end: 900, type: "unavailable" }]]]);
  const { placed, unplaced } = generateRoutine({
    units: [{ key: "1:A", course: course(1, "CSE-101", 3), sectionId: 10, sectionCode: "A", enrolled: 30, teacher }],
    rooms, busy, availability,
  });
  assert.equal(placed.length, 2, "the limit of 2 hours allows two classes");
  assert.ok(placed.every((p) => p.day !== "Sunday" && p.start !== "08:00"));
  assert.equal(unplaced.length, 1);
  assert.match(unplaced[0].reason, /weekly limit of 2 hours/);
});

test("no room large enough is reported", () => {
  const { unplaced } = generateRoutine({
    units: [{ key: "1:A", course: course(1, "CSE-101", 3, "Programming"), sectionId: 10, sectionCode: "A", enrolled: 200, teacher: null }],
    rooms: [{ id: 1, room_code: "R101", room_type: "classroom", capacity: 60 }], busy: busyNone(), availability: new Map(),
  });
  assert.equal(unplaced.length, 3, "each of the three weekly classes is listed");
  assert.ok(unplaced.every((u) => /no classroom large enough/.test(u.reason)));
});
