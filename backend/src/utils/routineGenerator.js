// Automatic class routine (Block BO). Rules decided by the user on 2026-12-02:
//   days Sunday to Thursday; one-hour slots from 08:00 to 15:00 with lunch 13:00-14:00;
//   a theory course meets once per credit each week (3 credits = 3 one-hour classes), each on a
//   different day; a lab (under 2 credits, or "lab" in its name) meets once a week for 3 hours
//   in a row, in a laboratory room; the routine is written to a new Draft, never to a published
//   timetable.
// The generator places classes one by one (labs first, then the courses with most classes),
// choosing the least busy day for the section and the earliest free hour, and only where the
// section, the teacher and a room are free, the teacher is available and under the weekly limit.
// Busy times include every other published timetable of the same academic year.

const ROUTINE_RULES = {
  days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"],
  // Hour slots; a lab needs consecutive slots without the lunch break between them.
  slots: ["08:00", "09:00", "10:00", "11:00", "12:00", "14:00"],
  slotMinutes: 60,
  lunch: { start: "13:00", end: "14:00" },
  labHours: 3,
  labCreditsBelow: 2,
};

const toMin = (t) => { const [h, m] = String(t).slice(0, 5).split(":").map(Number); return h * 60 + m; };
const toClock = (n) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const overlaps = (a, b) => a.day === b.day && a.start < b.end && b.start < a.end;

function isLab(course) {
  return Number(course.credits || 0) < ROUTINE_RULES.labCreditsBelow || /\blab(oratory)?\b/i.test(String(course.course_name || ""));
}

// Meetings a course needs each week: [{ minutes }]
function meetingsFor(course) {
  if (isLab(course)) return [{ minutes: ROUTINE_RULES.labHours * 60, lab: true }];
  const count = Math.max(1, Math.min(ROUTINE_RULES.days.length, Math.round(Number(course.credits || 3))));
  return Array.from({ length: count }, () => ({ minutes: ROUTINE_RULES.slotMinutes, lab: false }));
}

// Start times where a class of `minutes` fits in consecutive slots and does not cross lunch.
function startTimes(minutes) {
  const starts = [];
  const slotStarts = ROUTINE_RULES.slots.map(toMin);
  const lunchStart = toMin(ROUTINE_RULES.lunch.start);
  const lunchEnd = toMin(ROUTINE_RULES.lunch.end);
  for (let i = 0; i < slotStarts.length; i += 1) {
    const start = slotStarts[i];
    const end = start + minutes;
    const needed = minutes / ROUTINE_RULES.slotMinutes;
    let ok = true;
    for (let k = 0; k < needed; k += 1) {
      if (slotStarts[i + k] !== start + k * ROUTINE_RULES.slotMinutes) { ok = false; break; }
    }
    if (ok && start < lunchEnd && end > lunchStart) ok = false;
    if (ok) starts.push(start);
  }
  return starts;
}

// units: [{ key, course, sectionId, sectionCode, enrolled, teacher: { id, name, limit, load } | null }]
// rooms: [{ id, room_code, room_type, capacity }]
// busy: { teacher: Map(id -> [{day,start,end}]), room: Map(id -> [...]), roomText: Map(code -> [...]) }
// availability: Map(teacherId -> [{ day, start, end, type }])
function generateRoutine({ units, rooms, busy, availability }) {
  const placed = [];
  const unplaced = [];
  const sectionBusy = new Map();
  const teacherBusy = new Map([...busy.teacher].map(([k, v]) => [k, [...v]]));
  const roomBusy = new Map([...busy.room].map(([k, v]) => [k, [...v]]));
  const roomTextBusy = new Map([...busy.roomText].map(([k, v]) => [k, [...v]]));
  const teacherLoad = new Map();
  const push = (map, key, slot) => { if (!map.has(key)) map.set(key, []); map.get(key).push(slot); };
  const free = (map, key, slot) => !(map.get(key) || []).some((b) => overlaps(b, slot));

  const teacherAvailable = (teacherId, slot) => {
    const rows = availability.get(teacherId) || [];
    if (rows.some((r) => r.type === "unavailable" && overlaps(r, slot))) return false;
    const windows = rows.filter((r) => r.type === "available" && r.day === slot.day);
    const anyAvailable = rows.some((r) => r.type === "available");
    if (!anyAvailable) return true;
    return windows.some((r) => r.start <= slot.start && r.end >= slot.end);
  };

  const work = [];
  for (const unit of units) {
    meetingsFor(unit.course).forEach((m, i) => work.push({ unit, meeting: m, index: i }));
  }
  // Labs first (they need long free blocks and special rooms), then courses with more classes.
  work.sort((a, b) => Number(b.meeting.lab) - Number(a.meeting.lab) ||
    meetingsFor(b.unit.course).length - meetingsFor(a.unit.course).length ||
    String(a.unit.course.course_code).localeCompare(String(b.unit.course.course_code)) ||
    String(a.unit.sectionCode || "").localeCompare(String(b.unit.sectionCode || "")) || a.index - b.index);

  for (const { unit, meeting } of work) {
    const sectionKey = unit.sectionId === null ? `none:${unit.course.id}` : `sec:${unit.sectionId}`;
    const courseDays = new Set(placed.filter((p) => p.unitKey === unit.key).map((p) => p.day));
    const dayLoad = (day) => (sectionBusy.get(sectionKey) || []).filter((b) => b.day === day).length;
    const days = ROUTINE_RULES.days
      .filter((d) => !courseDays.has(d))
      .sort((a, b) => dayLoad(a) - dayLoad(b) || ROUTINE_RULES.days.indexOf(a) - ROUTINE_RULES.days.indexOf(b));
    const candidateRooms = rooms
      .filter((r) => (meeting.lab ? r.room_type === "laboratory" : r.room_type !== "laboratory"))
      .filter((r) => !r.capacity || !unit.enrolled || Number(r.capacity) >= unit.enrolled)
      .sort((a, b) => Number(a.capacity || 9999) - Number(b.capacity || 9999));
    let reason = candidateRooms.length ? "no free time for the section, teacher and a room" : (meeting.lab ? "no laboratory room large enough" : "no classroom large enough");
    let done = null;

    outer:
    for (const day of days) {
      for (const start of startTimes(meeting.minutes)) {
        const slot = { day, start, end: start + meeting.minutes };
        if (!free(sectionBusy, sectionKey, slot)) continue;
        if (unit.teacher) {
          if (!free(teacherBusy, unit.teacher.id, slot)) continue;
          if (!teacherAvailable(unit.teacher.id, slot)) { reason = "the teacher is not available at any free time"; continue; }
          const load = (unit.teacher.load || 0) + (teacherLoad.get(unit.teacher.id) || 0) + meeting.minutes / 60;
          if (unit.teacher.limit && load > unit.teacher.limit) { reason = `the teacher would pass the weekly limit of ${unit.teacher.limit} hours`; break outer; }
        }
        const room = candidateRooms.find((r) => free(roomBusy, r.id, slot) && free(roomTextBusy, String(r.room_code).toLowerCase(), slot));
        if (!room) continue;
        done = { slot, room };
        break outer;
      }
    }

    if (!done) {
      unplaced.push({ course_code: unit.course.course_code, section_code: unit.sectionCode || null, teacher: unit.teacher ? unit.teacher.name : null, hours: meeting.minutes / 60, reason });
      continue;
    }
    const { slot, room } = done;
    push(sectionBusy, sectionKey, slot);
    push(roomBusy, room.id, slot);
    push(roomTextBusy, String(room.room_code).toLowerCase(), slot);
    if (unit.teacher) {
      push(teacherBusy, unit.teacher.id, slot);
      teacherLoad.set(unit.teacher.id, (teacherLoad.get(unit.teacher.id) || 0) + meeting.minutes / 60);
    }
    placed.push({
      unitKey: unit.key,
      day: slot.day,
      start: toClock(slot.start),
      end: toClock(slot.end),
      courseId: unit.course.id,
      courseCode: unit.course.course_code,
      teacherId: unit.teacher ? unit.teacher.id : null,
      teacherCourseId: unit.teacher ? unit.teacher.assignmentId : null,
      sectionId: unit.sectionId,
      roomId: room.id,
      room: room.room_code,
      sessionType: meeting.lab ? "lab" : "lecture",
    });
  }
  return { placed, unplaced };
}

module.exports = { ROUTINE_RULES, isLab, meetingsFor, startTimes, generateRoutine, toMin, toClock };
