import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";

// Inside the examination's course manager: schedule each course (date, time, room, section),
// see the eligible students and record who sat the examination.

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

const EMPTY = { exam_course_id: "", section_id: "", exam_date: "", start_time: "10:00", end_time: "13:00", room_id: "" };

export default function ExamSchedulePanel({ exam, examCourses }) {
  const [schedules, setSchedules] = useState([]);
  const [sections, setSections] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [form, setForm] = useState({ ...EMPTY, exam_date: exam.start_date || "" });
  const [studentsFor, setStudentsFor] = useState("");
  const [students, setStudents] = useState(null);
  const [status, setStatus] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadSchedules = useCallback(async () => {
    const rows = await request(`/examinations/${exam.id}/schedules`);
    setSchedules(Array.isArray(rows) ? rows : []);
  }, [exam.id]);

  useEffect(() => {
    Promise.all([
      loadSchedules(),
      request("/academic-structure/sections").then((rows) => setSections(Array.isArray(rows) ? rows : [])),
      request("/academic-structure/rooms").then((rows) => setRooms(Array.isArray(rows) ? rows : [])),
    ]).catch((err) => setError(err.message));
  }, [loadSchedules]);

  const examSections = sections.filter((s) => s.status === "Active" && (!exam.semester_id || String(s.semester_id) === String(exam.semester_id)));

  async function addSchedule(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(`/examinations/${exam.id}/schedules`, { method: "POST", body: JSON.stringify(form) });
      await loadSchedules();
      setNotice("Schedule saved.");
      setForm({ ...EMPTY, exam_date: form.exam_date });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeSchedule(id) {
    if (!window.confirm("Remove this schedule?")) return;
    setError("");
    try {
      await request(`/examinations/schedules/${id}`, { method: "DELETE" });
      await loadSchedules();
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadStudents(examCourseId) {
    setStudentsFor(examCourseId);
    setStudents(null);
    setError("");
    if (!examCourseId) return;
    try {
      const data = await request(`/examinations/${exam.id}/courses/${examCourseId}/students`);
      setStudents(data);
      setStatus(Object.fromEntries(data.students.map((s) => [s.studentId, s.participation || ""])));
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveParticipation() {
    const records = students.students.filter((s) => status[s.studentId]).map((s) => ({ studentId: s.studentId, status: status[s.studentId] }));
    if (!records.length) {
      setError("Choose a status for at least one student.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await request(`/examinations/${exam.id}/courses/${studentsFor}/participation`, { method: "PUT", body: JSON.stringify({ records }) });
      setNotice(`Participation saved for ${result.saved} students.`);
      await loadStudents(studentsFor);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="module-form">
      <div className="module-toolbar"><div><h3>Schedule</h3><p>Date, time, room and section for each course ({exam.start_date} to {exam.end_date})</p></div></div>
      {error && <div className="module-error">{error}</div>}
      {notice && <div className="module-notice">{notice}</div>}
      <form className="module-form" onSubmit={addSchedule}>
        <div className="module-form-grid">
          <label className="module-field"><span>Course</span>
            <select required value={form.exam_course_id} onChange={(e) => setForm({ ...form, exam_course_id: e.target.value })}>
              <option value="">Choose a course</option>
              {examCourses.map((c) => <option key={c.exam_course_id || c.id} value={c.exam_course_id || c.id}>{c.course_code}</option>)}
            </select>
          </label>
          <label className="module-field"><span>Section</span>
            <select value={form.section_id} onChange={(e) => setForm({ ...form, section_id: e.target.value })}>
              <option value="">All students of the course</option>
              {examSections.map((s) => <option key={s.id} value={s.id}>{s.section_code} {"·"} {s.section_name}</option>)}
            </select>
          </label>
          <label className="module-field"><span>Date</span>
            <input type="date" required min={exam.start_date} max={exam.end_date} value={form.exam_date} onChange={(e) => setForm({ ...form, exam_date: e.target.value })} />
          </label>
          <label className="module-field"><span>Start</span>
            <input type="time" required value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
          </label>
          <label className="module-field"><span>End</span>
            <input type="time" required value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
          </label>
          <label className="module-field"><span>Room</span>
            <select value={form.room_id} onChange={(e) => setForm({ ...form, room_id: e.target.value })}>
              <option value="">No room yet</option>
              {rooms.filter((r) => r.status === "Active").map((r) => <option key={r.id} value={r.id}>{r.room_code}{r.capacity ? ` (${r.capacity} seats)` : ""}</option>)}
            </select>
          </label>
        </div>
        <div className="module-form-actions"><button className="module-button module-button-primary" disabled={busy}>{busy ? "Saving…" : "Add schedule"}</button></div>
      </form>

      {schedules.length ? (
        <div className="module-table-wrap"><table className="module-table">
          <thead><tr><th>Course</th><th>Section</th><th>Date</th><th>Time</th><th>Room</th><th /></tr></thead>
          <tbody>{schedules.map((s) => (
            <tr key={s.id}>
              <td><strong>{s.courseCode}</strong></td>
              <td>{s.sectionCode || "All students"}</td>
              <td>{s.examDate}</td>
              <td>{s.startTime}{"–"}{s.endTime}</td>
              <td>{s.roomCode || "-"}</td>
              <td><button className="module-text-button danger" type="button" onClick={() => removeSchedule(s.id)}>Remove</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <p>No schedule yet.</p>}

      <div className="module-toolbar"><div><h3>Eligible students and participation</h3><p>Students who selected the course in the examination's year and semester with an active enrollment</p></div></div>
      <label className="module-field"><span>Course</span>
        <select value={studentsFor} onChange={(e) => loadStudents(e.target.value)}>
          <option value="">Choose a course</option>
          {examCourses.map((c) => <option key={c.exam_course_id || c.id} value={c.exam_course_id || c.id}>{c.course_code}</option>)}
        </select>
      </label>
      {students && (students.students.length ? (
        <>
          <div className="module-table-wrap"><table className="module-table">
            <thead><tr><th>Student</th><th>Section</th><th>Participation</th></tr></thead>
            <tbody>{students.students.map((s) => (
              <tr key={s.studentId}>
                <td><strong>{s.name}</strong><small>{s.studentId}</small></td>
                <td>{s.sectionCode || "-"}</td>
                <td>
                  <select aria-label={`Participation of ${s.name}`} value={status[s.studentId] || ""} disabled={students.published}
                    onChange={(e) => setStatus((m) => ({ ...m, [s.studentId]: e.target.value }))}>
                    <option value="">Not recorded</option>
                    <option>Present</option><option>Absent</option><option>Exempted</option>
                  </select>
                </td>
              </tr>
            ))}</tbody>
          </table></div>
          <div className="module-form-actions">
            <button type="button" className="module-button module-button-primary" disabled={busy || students.published} onClick={saveParticipation}>Save participation</button>
          </div>
        </>
      ) : <p>No eligible students for this course.</p>)}
    </div>
  );
}
