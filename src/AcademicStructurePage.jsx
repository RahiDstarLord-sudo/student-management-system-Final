import React, { useEffect, useMemo, useState } from "react";
import { API_BASE } from "./services/apiConfig";
import "./AdminModules.css";
import { formSelectOptions, semesterLabel } from "./academicStructureOptions.mjs";

const RESOURCE_CONFIG = {
  departments: {
    title: "Departments",
    fields: [
      { name: "faculty_id", label: "Faculty", type: "select", source: "faculties", required: true },
      { name: "department_code", label: "Department Code", required: true },
      { name: "department_name", label: "Department Name", required: true },
      { name: "description", label: "Description", type: "textarea" },
      { name: "status", label: "Status", type: "status" },
    ],
    columns: ["department_code", "department_name", "faculty_id", "status"],
  },
  faculties: {
    title: "Faculties",
    fields: [
      { name: "faculty_code", label: "Faculty Code", required: true },
      { name: "faculty_name", label: "Faculty Name", required: true },
      { name: "description", label: "Description", type: "textarea" },
      { name: "status", label: "Status", type: "status" },
    ],
    columns: ["faculty_code", "faculty_name", "status"],
  },
  programs: {
    title: "Programs",
    fields: [
      { name: "department_id", label: "Department", type: "select", source: "departments", required: true },
      { name: "program_code", label: "Program Code", required: true },
      { name: "program_name", label: "Program Name", required: true },
      { name: "degree_level", label: "Degree Level" },
      { name: "duration_semesters", label: "Duration (Semesters)", type: "number" },
      { name: "status", label: "Status", type: "status" },
    ],
    columns: ["program_code", "program_name", "degree_level", "status"],
  },
  batches: {
    title: "Batches",
    fields: [
      { name: "program_id", label: "Program", type: "select", source: "programs", required: true },
      { name: "academic_year_id", label: "Academic Year", type: "select", source: "academicYears", required: true },
      { name: "batch_code", label: "Batch Code", required: true },
      { name: "admission_year", label: "Admission Year", type: "number" },
      { name: "status", label: "Status", type: "status" },
    ],
    columns: ["batch_code", "program_id", "academic_year_id", "admission_year", "status"],
  },
  sections: {
    title: "Sections",
    fields: [
      { name: "batch_id", label: "Batch", type: "select", source: "batches", required: true },
      { name: "semester_id", label: "Semester", type: "select", source: "semesters", required: true },
      { name: "section_code", label: "Section Code", required: true },
      { name: "section_name", label: "Section Name", required: true },
      { name: "capacity", label: "Capacity", type: "number" },
      { name: "status", label: "Status", type: "status" },
    ],
    columns: ["section_code", "section_name", "batch_id", "semester_id", "capacity", "status"],
  },
  rooms: {
    title: "Rooms",
    fields: [
      { name: "room_code", label: "Room Code", required: true },
      { name: "room_name", label: "Room Name" },
      { name: "building", label: "Building" },
      { name: "floor_name", label: "Floor" },
      { name: "room_type", label: "Room Type", type: "roomType" },
      { name: "capacity", label: "Capacity", type: "number" },
      { name: "has_projector", label: "Projector Available", type: "checkbox" },
      { name: "status", label: "Status", type: "status" },
    ],
    columns: ["room_code", "room_name", "building", "room_type", "capacity", "status"],
  },
  academicYears: {
    title: "Academic Years",
    fields: [
      { name: "year_name", label: "Academic Year", required: true },
      { name: "start_date", label: "Start Date", type: "date", required: true },
      { name: "end_date", label: "End Date", type: "date", required: true },
      { name: "status", label: "Status", type: "status" },
    ],
    columns: ["year_name", "start_date", "end_date", "status"],
  },
  semesters: {
    title: "Semesters",
    fields: [
      { name: "department_id", label: "Department", type: "select", source: "departments", required: true },
      { name: "semester_number", label: "Semester Number", type: "number", required: true },
      { name: "semester_name", label: "Semester Name", required: true },
      { name: "description", label: "Description", type: "textarea" },
      { name: "status", label: "Status", type: "status" },
    ],
    columns: ["department_id", "semester_number", "semester_name", "description", "status"],
  },
};

const STRUCTURE_RESOURCE_NAMES = ["departments", "faculties", "programs", "batches", "sections", "rooms"];
const RESOURCE_NAMES = ["academicYears", "semesters", ...STRUCTURE_RESOURCE_NAMES];

const RESOURCE_ENDPOINTS = {
  academicYears: "/academic-years",
  semesters: "/semesters",
};

const SINGULAR_TITLES = {
  departments: "Department",
  faculties: "Faculty",
  programs: "Program",
  batches: "Batch",
  sections: "Section",
  rooms: "Room",
  academicYears: "Academic Year",
  semesters: "Semester",
};

function resourceEndpoint(name) {
  return RESOURCE_ENDPOINTS[name] || `/academic-structure/${name}`;
}
const EMPTY_LOOKUPS = {
  faculties: [],
  departments: [],
  academicYears: [],
  semesters: [],
};

function displayValue(value) {
  if (value === null || value === undefined || value === "") return "\u2014";
  return String(value);
}


function StudentSectionAllocationPanel() {
  const [data, setData] = useState({ enrollments: [], sections: [] });
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadAllocations() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/admin/student-section-allocations`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Unable to load allocations.");
      setData({
        enrollments: Array.isArray(result.enrollments) ? result.enrollments : [],
        sections: Array.isArray(result.sections) ? result.sections : []
      });
      const next = {};
      (result.enrollments || []).forEach((row) => {
        next[row.enrollment_id] = row.section_id == null ? "" : String(row.section_id);
      });
      setDrafts(next);
    } catch (err) {
      setError(err.message || "Unable to load allocations.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadAllocations(); }, []);

  async function saveAllocation(row) {
    setSavingId(row.enrollment_id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `${API_BASE}/admin/student-section-allocations/${row.enrollment_id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem("token")}`
          },
          body: JSON.stringify({
            section_id: drafts[row.enrollment_id] === "" ? null : Number(drafts[row.enrollment_id])
          })
        }
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Unable to save section.");
      setMessage(`${row.student_name}: ${result.message}`);
      await loadAllocations();
    } catch (err) {
      setError(err.message || "Unable to save section.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section className="surface" style={{ padding: 20, marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0, color: "#173f4b" }}>Student Section Allocation</h3>
          <p style={{ margin: "6px 0 0", color: "#71828a", fontSize: 13 }}>
            Assign active students to sections matching their department, year and semester.
          </p>
        </div>
        <button className="module-button" type="button" onClick={loadAllocations} disabled={loading}>Refresh</button>
      </div>

      {error && <div className="module-alert module-alert-error" role="alert" style={{ marginTop: 14 }}>{error}</div>}
      {message && <div className="module-alert module-alert-success" role="status" style={{ marginTop: 14 }}>{message}</div>}

      {!loading && data.enrollments.some((row) => row.section_id == null) && (
        <div role="alert" style={{ marginTop: 14, padding: "12px 14px", borderRadius: 9, background: "#fff7e9", border: "1px solid #f0d9ad", color: "#80551d", fontSize: 13 }}>
          <strong>{data.enrollments.filter((row) => row.section_id == null).length} active enrollment(s) need section allocation.</strong>
          {" "}Assign matching sections below so students can see their section-specific timetable.
        </div>
      )}
      {loading ? (
        <div className="academic-structure-empty">Loading active student enrollments...</div>
      ) : data.enrollments.length === 0 ? (
        <div className="academic-structure-empty">No active student enrollments found.</div>
      ) : (
        <div className="table-responsive" style={{ marginTop: 14 }}>
          <table className="academic-structure-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Academic Year</th>
                <th>Semester</th>
                <th>Section</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {data.enrollments.map((row) => {
                const options = data.sections.filter((section) =>
                  Number(section.department_id) === Number(row.department_id) &&
                  Number(section.academic_year_id) === Number(row.academic_year_id) &&
                  Number(section.semester_id) === Number(row.semester_id)
                );
                return (
                  <tr key={row.enrollment_id}>
                    <td>
                      <strong>{row.student_name || row.student_id}</strong>
                      <div style={{ color: "#84939a", fontSize: 12 }}>{row.student_id} · {row.email || ""}</div>
                    </td>
                    <td>{row.year_name || row.academic_year_id}</td>
                    <td>{row.semester_name || `Semester ${row.semester_id}`}</td>
                    <td>
                      <select
                        value={drafts[row.enrollment_id] ?? ""}
                        onChange={(event) => setDrafts((current) => ({
                          ...current,
                          [row.enrollment_id]: event.target.value
                        }))}
                        style={{ minWidth: 170, padding: "9px 10px", border: "1px solid #dce5e7", borderRadius: 8, background: "#fff" }}
                      >
                        <option value="">Not assigned</option>
                        {options.map((section) => (
                          <option key={section.id} value={section.id}>
                            {section.section_code} · {section.section_name}
                          </option>
                        ))}
                      </select>
                      {options.length === 0 && (
                        <div style={{ color: "#a36b37", fontSize: 11, marginTop: 4 }}>No matching active sections</div>
                      )}
                    </td>
                    <td>
                      <button
                        className="module-button module-button-primary"
                        type="button"
                        disabled={savingId === row.enrollment_id || String(drafts[row.enrollment_id] ?? "") === String(row.section_id ?? "")}
                        onClick={() => saveAllocation(row)}
                      >
                        {savingId === row.enrollment_id ? "Saving..." : "Save"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function AcademicStructurePage() {
  const [activeResource, setActiveResource] = useState("faculties");
  const [records, setRecords] = useState({});
  const [lookups, setLookups] = useState(EMPTY_LOOKUPS);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadIssues, setLoadIssues] = useState({});
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [showForm, setShowForm] = useState(false);

  const config = RESOURCE_CONFIG[activeResource];
  const rows = records[activeResource] || [];
  const activeResourceIssue = loadIssues[activeResource] || "";

  function headers(json = false) {
    return {
      ...(json ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${localStorage.getItem("token")}`,
    };
  }

  async function request(path, options = {}) {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        ...headers(Boolean(options.body)),
        ...(options.headers || {}),
      },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed (${response.status})`);
    }
    return data;
  }

  async function loadData() {
    setLoading(true);
    setError("");

    const names = [
      ...STRUCTURE_RESOURCE_NAMES,
      "departmentsLookup",
      "academicYears",
      "semesters",
    ];

    const paths = [
      ...STRUCTURE_RESOURCE_NAMES.map(resourceEndpoint),
      "/departments",
      "/academic-years",
      "/semesters",
    ];

    try {
      const results = await Promise.allSettled(paths.map((path) => request(path)));
      const nextRecords = {};

      STRUCTURE_RESOURCE_NAMES.forEach((name, index) => {
        const result = results[index];
        nextRecords[name] = result.status === "fulfilled" && Array.isArray(result.value)
          ? result.value
          : [];
      });

      const departmentResult = results[6];
      const yearResult = results[7];
      const semesterResult = results[8];

      nextRecords.academicYears = yearResult.status === "fulfilled" && Array.isArray(yearResult.value)
        ? yearResult.value
        : [];
      nextRecords.semesters = semesterResult.status === "fulfilled" && Array.isArray(semesterResult.value)
        ? semesterResult.value
        : [];

      setRecords(nextRecords);
      setLookups({
        faculties: nextRecords.faculties || [],
        departments: departmentResult.status === "fulfilled" && Array.isArray(departmentResult.value)
          ? departmentResult.value
          : nextRecords.departments || [],
        academicYears: nextRecords.academicYears,
        semesters: nextRecords.semesters,
      });

      const resourceIssues = {};

      STRUCTURE_RESOURCE_NAMES.forEach((name, index) => {
        const result = results[index];
        if (result.status === "rejected") {
          resourceIssues[name] = result.reason?.message ||
            "This academic structure resource could not be loaded.";
        }
      });

      if (departmentResult.status === "rejected") {
        resourceIssues.departments =
          "Department lookup is unavailable. Some related selections may be incomplete.";
      }

      if (yearResult.status === "rejected") {
        resourceIssues.academicYears =
          yearResult.reason?.message ||
          "Academic Years could not be loaded. Check the academic_years.manage permission.";
      }

      if (semesterResult.status === "rejected") {
        resourceIssues.semesters =
          semesterResult.reason?.message ||
          "Semesters could not be loaded.";
      }

      setLoadIssues(resourceIssues);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) =>
      Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(query))
    );
  }, [rows, search]);

  function relationOptions(source) {
    if (source === "faculties") {
      return lookups.faculties.map((item) => ({
        value: item.id,
        label: `${item.faculty_code || ""} ${item.faculty_name || ""}`.trim(),
      }));
    }
    if (source === "departments") {
      return lookups.departments.map((item) => ({
        value: item.id,
        label: `${item.department_code || ""} ${item.department_name || item.name || ""}`.trim(),
      }));
    }
    if (source === "academicYears") {
      return lookups.academicYears.map((item) => ({
        value: item.id,
        label: item.year_name || item.academic_year || `Year ${item.id}`,
      }));
    }
    if (source === "semesters") {
      return lookups.semesters.map((item) => ({
        value: item.id,
        label: semesterLabel(item, lookups.departments),
      }));
    }
    if (source === "programs") {
      return (records.programs || []).map((item) => ({
        value: item.id,
        label: `${item.program_code} | ${item.program_name}`,
      }));
    }
    if (source === "batches") {
      return (records.batches || []).map((item) => ({
        value: item.id,
        label: item.batch_code,
      }));
    }
    return [];
  }

  function relationLabel(field, value) {
    const source = {
      faculty_id: "faculties",
      department_id: "departments",
      program_id: "programs",
      academic_year_id: "academicYears",
      semester_id: "semesters",
      batch_id: "batches",
    }[field];

    if (!source) return displayValue(value);
    const option = relationOptions(source).find((item) => String(item.value) === String(value));
    return option ? option.label : displayValue(value);
  }

  function openCreate() {
    const initial = {};
    config.fields.forEach((field) => {
      if (field.name === "status") initial[field.name] = "Active";
      else if (field.name === "room_type") initial[field.name] = "classroom";
      else if (field.type === "checkbox") initial[field.name] = false;
      else initial[field.name] = "";
    });
    setEditing(null);
    setForm(initial);
    setError("");
    setMessage("");
    setShowForm(true);
  }

  function openEdit(record) {
    const initial = {};
    config.fields.forEach((field) => {
      const value = record[field.name];
      initial[field.name] = field.type === "checkbox"
        ? Boolean(value)
        : field.type === "date" && value
          ? String(value).slice(0, 10)
          : value ?? "";
    });
    setEditing(record);
    setForm(initial);
    setError("");
    setMessage("");
    setShowForm(true);
  }

  function updateField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function saveRecord(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const payload = {};
      config.fields.forEach((field) => {
        const value = form[field.name];
        if (field.type === "checkbox") payload[field.name] = Boolean(value);
        else if (field.type === "number") payload[field.name] = value === "" ? null : Number(value);
        else payload[field.name] = typeof value === "string" ? value.trim() : value;
      });

      const path = `${resourceEndpoint(activeResource)}${editing ? `/${editing.id}` : ""}`;
      await request(path, {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });

      setShowForm(false);
      setMessage(editing ? "Record updated successfully." : "Record created successfully.");
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function deactivateRecord(record) {
    if (!window.confirm(`Deactivate ${record.year_name || record.semester_name || record.faculty_name || record.department_name || record.program_name || record.batch_code || record.section_name || record.room_code || `record #${record.id}`}?`)) return;

    setError("");
    setMessage("");
    try {
      if (activeResource === "academicYears" || activeResource === "semesters") {
        const payload = Object.fromEntries(
          config.fields.map((field) => [field.name, record[field.name] ?? null])
        );
        payload.status = "Inactive";
        await request(`${resourceEndpoint(activeResource)}/${record.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await request(`/academic-structure/${activeResource}/${record.id}/deactivate`, {
          method: "PATCH",
        });
      }
      setMessage("Record deactivated. Historical data has been preserved.");
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  function renderField(field) {
    const common = {
      id: `academic-${field.name}`,
      name: field.name,
      required: Boolean(field.required),
      value: form[field.name] ?? "",
      onChange: (event) => updateField(field.name, event.target.value),
    };

    if (field.type === "checkbox") {
      return (
        <label className="academic-checkbox" key={field.name}>
          <input
            type="checkbox"
            checked={Boolean(form[field.name])}
            onChange={(event) => updateField(field.name, event.target.checked)}
          />
          {field.label}
        </label>
      );
    }

    if (field.type === "status" || field.type === "roomType" || field.type === "select") {
      let options = [];
      if (field.type === "status") {
        options = [{ value: "Active", label: "Active" }, { value: "Inactive", label: "Inactive" }];
      } else if (field.type === "roomType") {
        options = ["classroom", "laboratory", "auditorium", "online", "other"].map((value) => ({ value, label: value }));
      } else {
        const labels = new Map(relationOptions(field.source).map((option) => [String(option.value), option.label]));
        options = formSelectOptions({
          source: field.source,
          fieldName: field.name,
          form,
          resource: activeResource,
          lists: {
            faculties: lookups.faculties,
            departments: lookups.departments,
            academicYears: lookups.academicYears,
            semesters: lookups.semesters,
            programs: records.programs || [],
            batches: records.batches || [],
          },
          labelFor: (item) => labels.get(String(item.id)) || String(item.id),
        });
      }

      return (
        <label className="academic-field" key={field.name}>
          <span>{field.label}{field.required ? " *" : ""}</span>
          <select {...common}>
            <option value="">Select {field.label}</option>
            {options.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
      );
    }

    if (field.type === "textarea") {
      return (
        <label className="academic-field academic-field-wide" key={field.name}>
          <span>{field.label}</span>
          <textarea {...common} rows={3} />
        </label>
      );
    }

    return (
      <label className="academic-field" key={field.name}>
        <span>{field.label}{field.required ? " *" : ""}</span>
        <input
          {...common}
          type={["number", "date"].includes(field.type) ? field.type : "text"}
          min={field.type === "number" ? 1 : undefined}
          max={field.name === "semester_number" ? 8 : undefined}
          step={field.type === "number" ? 1 : undefined}
        />
      </label>
    );
  }

  return (
    <section className="module-page academic-structure-page">
      <div className="module-intro">
        <div>
          <span className="module-eyebrow">UNIVERSITY CONFIGURATION</span>
          <h2>Academic Structure Management</h2>
          <p>Manage academic years, semesters, faculties, departments, programs, batches, sections and physical learning spaces.</p>
        </div>
        <button className="module-button module-button-primary" type="button" onClick={openCreate}>
          + Add {SINGULAR_TITLES[activeResource]}
        </button>
      </div>

      <div className="academic-structure-tabs">
        {RESOURCE_NAMES.map((name) => (
          <button
            type="button"
            key={name}
            className={`academic-structure-tab ${activeResource === name ? "active" : ""}`}
            onClick={() => {
              setActiveResource(name);
              setSearch("");
              setShowForm(false);
              setError("");
              setMessage("");
            }}
          >
            {RESOURCE_CONFIG[name].title}
            <span>{(records[name] || []).length}</span>
          </button>
        ))}
      </div>

      {activeResource === "sections" && <StudentSectionAllocationPanel />}

      <div className="academic-structure-toolbar">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={`Search ${config.title.toLowerCase()}...`}
          aria-label={`Search ${config.title}`}
        />
        <button className="module-button" type="button" onClick={loadData} disabled={loading}>
          Refresh
        </button>
      </div>

      {error && <div className="module-alert module-alert-error" role="alert">{error}</div>}
      {activeResourceIssue && <div className="module-alert module-alert-error" role="alert">{activeResourceIssue}</div>}
      {message && <div className="module-alert module-alert-success" role="status">{message}</div>}

      {showForm && (
        <form className="academic-structure-form" onSubmit={saveRecord}>
          <div className="academic-structure-form-heading">
            <h3>{editing ? `Edit ${SINGULAR_TITLES[activeResource]}` : `Create ${SINGULAR_TITLES[activeResource]}`}</h3>
            <button type="button" className="module-button" onClick={() => setShowForm(false)}>Close</button>
          </div>
          <div className="academic-structure-fields">
            {config.fields.map(renderField)}
          </div>
          <div className="academic-structure-form-actions">
            <button className="module-button" type="button" onClick={() => setShowForm(false)} disabled={saving}>Cancel</button>
            <button className="module-button module-button-primary" type="submit" disabled={saving}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Create Record"}
            </button>
          </div>
        </form>
      )}

      <div className="surface academic-structure-table-wrap">
        {loading ? (
          <div className="academic-structure-empty">Loading academic structure...</div>
        ) : filteredRows.length === 0 ? (
          <div className="academic-structure-empty">{activeResourceIssue ? "Unable to display records because this resource could not be loaded." : `No ${config.title.toLowerCase()} found.`}</div>
        ) : (
          <div className="table-responsive">
            <table className="academic-structure-table">
              <thead>
                <tr>
                  <th>ID</th>
                  {config.columns.map((column) => (
                    <th key={column}>{column.replaceAll("_", " ")}</th>
                  ))}
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((record) => (
                  <tr key={record.id}>
                    <td>{record.id}</td>
                    {config.columns.map((column) => (
                      <td key={column}>
                        {column === "status" ? (
                          <span className={`module-status ${String(record[column] || "unknown").toLowerCase()}`}>
                            {displayValue(record[column])}
                          </span>
                        ) : relationLabel(column, record[column])}
                      </td>
                    ))}
                    <td>
                      <div className="academic-row-actions">
                        <button type="button" className="module-button" onClick={() => openEdit(record)}>Edit</button>
                        {record.status !== "Inactive" && (
                          <button type="button" className="module-button academic-deactivate-button" onClick={() => deactivateRecord(record)}>
                            Deactivate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="academic-structure-footnote">Deactivation preserves historical records and does not permanently delete data.</p>
    </section>
  );
}
