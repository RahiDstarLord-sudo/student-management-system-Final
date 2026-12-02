import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./services/apiConfig";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Could not complete the request");
  return data;
}

export default function TeacherMarksPanel() {
  const [examCourses, setExamCourses] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [savingId, setSavingId] = useState("");

  useEffect(() => {
    let active = true;
    request("/teachers/me/exam-courses")
      .then((rows) => { if (active) setExamCourses(Array.isArray(rows) ? rows : []); })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const loadStudents = useCallback(async (examCourseId) => {
    setError("");
    setMessage("");
    setDetail(null);
    setDrafts({});
    if (!examCourseId) return;
    try {
      const data = await request(`/teachers/me/exam-courses/${examCourseId}/students`);
      setDetail(data);
      setDrafts(Object.fromEntries(data.students.map((s) => [s.studentId, s.marks === null ? "" : String(s.marks)])));
    } catch (err) {
      setError(err.message);
    }
  }, []);

  async function saveParticipation(student, status) {
    setError("");
    setMessage("");
    setSavingId(student.studentId);
    try {
      await request(`/teachers/me/exam-courses/${selectedId}/participation`, {
        method: "PUT",
        body: JSON.stringify({ records: [{ studentId: student.studentId, status }] }),
      });
      setMessage(`${student.name} recorded as ${status}.`);
      await loadStudents(selectedId);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId("");
    }
  }

  async function saveMark(student) {
    const value = drafts[student.studentId];
    setError("");
    setMessage("");
    if (value === "" || value === undefined || Number.isNaN(Number(value))) {
      setError("Enter a valid marks value first.");
      return;
    }
    setSavingId(student.studentId);
    try {
      await request(`/teachers/me/exam-courses/${selectedId}/marks`, {
        method: "PUT",
        body: JSON.stringify({ studentId: student.studentId, marks: Number(value) }),
      });
      setMessage(`Marks saved for ${student.name}.`);
      await loadStudents(selectedId);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId("");
    }
  }

  const selected = examCourses.find((item) => String(item.examCourseId) === String(selectedId));
  const resultStatus = detail ? detail.resultStatus || "Draft" : "Draft";
  const locked = Boolean(detail && (detail.published || ["Submitted", "Approved"].includes(resultStatus)));

  async function submitResults() {
    if (!window.confirm("Submit these results for approval? Marks are locked until an administrator returns them.")) return;
    setError("");
    setMessage("");
    try {
      await request(`/teachers/me/exam-courses/${selectedId}/submit`, { method: "POST" });
      setMessage("Results submitted for approval.");
      await loadStudents(selectedId);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="teacher-panel" id="teacher-marks">
      <div className="teacher-panel-heading">
        <div>
          <h2>Exam marks</h2>
          <p>Enter marks for students enrolled in the courses you teach.</p>
        </div>
      </div>

      {error && <div className="teacher-alert teacher-alert-error">{error}</div>}
      {message && <div className="teacher-alert teacher-alert-success">{message}</div>}

      {loading ? (
        <p>Loading examinations…</p>
      ) : examCourses.length === 0 ? (
        <p>No examinations have been set up for your assigned courses.</p>
      ) : (
        <>
          <label>
            Examination course{" "}
            <select
              value={selectedId}
              onChange={(event) => { setSelectedId(event.target.value); loadStudents(event.target.value); }}
            >
              <option value="">Select…</option>
              {examCourses.map((item) => (
                <option key={item.examCourseId} value={item.examCourseId}>
                  {item.examName} · {item.courseCode} {item.courseName}
                </option>
              ))}
            </select>
          </label>

          {selected && (
            <p>
              Maximum marks: {selected.maxMarks} · Pass marks: {selected.passMarks}
              {detail && detail.published ? " · Results are published, marks are locked" : ""}
              {detail && !detail.published ? ` · Status: ${resultStatus}` : ""}
              {detail && detail.resultNote && resultStatus === "Returned" ? ` · Returned: ${detail.resultNote}` : ""}
            </p>
          )}

          {detail && !detail.published && (resultStatus === "Draft" || resultStatus === "Returned") && detail.students.length > 0 && (
            <button type="button" onClick={submitResults}>Submit results for approval</button>
          )}

          {detail && (detail.students.length === 0 ? (
            <p>No enrolled students have selected this course.</p>
          ) : (
            <div className="teacher-table-wrap">
              <table className="teacher-table">
                <thead>
                  <tr><th>Student ID</th><th>Name</th><th>Sat the exam</th><th>Marks</th><th /></tr>
                </thead>
                <tbody>
                  {detail.students.map((student) => (
                    <tr key={student.studentId}>
                      <td>{student.studentId}</td>
                      <td>{student.name}</td>
                      <td>
                        <select
                          aria-label={`Participation of ${student.name}`}
                          value={student.participation || ""}
                          disabled={locked || savingId === student.studentId}
                          onChange={(event) => event.target.value && saveParticipation(student, event.target.value)}
                        >
                          <option value="">Not recorded</option>
                          <option>Present</option>
                          <option>Absent</option>
                          <option>Exempted</option>
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max={detail.maxMarks}
                          step="0.01"
                          value={drafts[student.studentId] ?? ""}
                          disabled={locked}
                          onChange={(event) => setDrafts((current) => ({ ...current, [student.studentId]: event.target.value }))}
                        />
                      </td>
                      <td>
                        <button type="button" disabled={locked || savingId === student.studentId} onClick={() => saveMark(student)}>
                          {savingId === student.studentId ? "Saving…" : "Save"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </>
      )}
    </section>
  );
}