#!/usr/bin/env node
/*
 * Demo data for a NEW, EMPTY installation (development, training or a demo server).
 *
 *   node scripts/migrate.js fresh-install
 *   npm run db:migrate
 *   node scripts/demoSeed.js
 *
 * It refuses to run when the database already has any user account, so it can never touch a
 * live installation. Everything is written in one transaction: all of it or nothing.
 *
 * Creates: 1 admin, 5 teachers, 30 students, 3 departments, 10 courses, the active academic year
 * and semester, sections, rooms, teacher assignments, a published weekly timetable, five weeks of
 * attendance, a published Quiz and Midterm, an upcoming Final with its schedule, earlier-semester
 * results (for CGPA), invoices and payments, notices, notifications, leave requests, assignments,
 * course materials and announcements.
 *
 * Every demo account uses the password printed at the end (Demo@1234 unless DEMO_PASSWORD is set).
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const bcrypt = require("bcryptjs");
const mysql = require("mysql2/promise");

const PASSWORD = process.env.DEMO_PASSWORD || "Demo@1234";

// Small deterministic random generator, so two runs produce the same data.
let seed = 20261202;
function rand() {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
}
function pick(list) {
  return list[Math.floor(rand() * list.length)];
}

function iso(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const FIRST_NAMES = ["Ayaan", "Nusrat", "Rafi", "Tasnim", "Arif", "Mehjabin", "Sabbir", "Farhana", "Tanvir", "Lamia", "Imran", "Sadia", "Rakib", "Nabila", "Fahim", "Jannat", "Shakil", "Anika", "Rizwan", "Tahmina", "Zarif", "Maliha", "Hasib", "Raisa", "Nafis", "Sumaiya", "Ishrak", "Afia", "Mahin", "Prova"];
const LAST_NAMES = ["Rahman", "Hossain", "Ahmed", "Chowdhury", "Islam", "Karim", "Siddique", "Haque", "Akter", "Sultana", "Uddin", "Kabir", "Alam", "Mahmud", "Jahan"];

async function main() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    multipleStatements: false,
    dateStrings: true,
  });

  let users;
  try {
    [[{ users }]] = await connection.query("SELECT COUNT(*) AS users FROM users");
  } catch (err) {
    console.error(`The database "${process.env.DB_NAME}" has no tables yet. Run node scripts/migrate.js fresh-install and npm run db:migrate first.`);
    await connection.end();
    process.exit(1);
  }
  if (Number(users) > 0) {
    console.error(`Refused: the database "${process.env.DB_NAME}" already has ${users} user account(s). The demo seed only runs on an empty installation.`);
    await connection.end();
    process.exit(1);
  }

  const hash = await bcrypt.hash(PASSWORD, 10);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const year = today.getFullYear();
  const startYear = today.getMonth() >= 6 ? year : year - 1;

  const q = async (sql, params = []) => {
    const [result] = await connection.query(sql, params);
    return result;
  };

  await connection.beginTransaction();
  try {
    /* ---------- Admin ---------- */
    const admin = await q("INSERT INTO users (email, password_hash, role, status, must_change_password) VALUES (?, ?, 'admin', 'active', 0)", ["admin@greenfield.edu", hash]);
    const adminId = admin.insertId;

    /* ---------- Academic structure ---------- */
    const faculty = await q("INSERT INTO faculties (faculty_code, faculty_name, description, status) VALUES ('FSE', 'Faculty of Science and Engineering', 'Science, engineering and business programs', 'Active')");
    const yearRow = await q(
      "INSERT INTO academic_years (year_name, start_date, end_date, status) VALUES (?, ?, ?, 'Active')",
      [`${startYear}-${startYear + 1}`, `${startYear}-07-01`, `${startYear + 1}-06-30`]
    );
    const yearId = yearRow.insertId;

    const DEPARTMENTS = [
      { code: "CSE", name: "Computer Science and Engineering", program: "BSc in Computer Science and Engineering", count: 14 },
      { code: "EEE", name: "Electrical and Electronic Engineering", program: "BSc in Electrical and Electronic Engineering", count: 8 },
      { code: "BBA", name: "Business Administration", program: "Bachelor of Business Administration", count: 8 },
    ];
    const COURSES = {
      CSE: [
        ["CSE201", "Data Structures", 3, "lecture"],
        ["CSE202", "Data Structures Lab", 1.5, "lab"],
        ["CSE203", "Discrete Mathematics", 3, "lecture"],
        ["CSE204", "Object Oriented Programming", 3, "lecture"],
      ],
      EEE: [
        ["EEE201", "Electrical Circuits II", 3, "lecture"],
        ["EEE202", "Electronics I", 3, "lecture"],
        ["EEE203", "Circuits Lab", 1.5, "lab"],
      ],
      BBA: [
        ["BBA201", "Principles of Marketing", 3, "lecture"],
        ["BBA202", "Financial Accounting", 3, "lecture"],
        ["BBA203", "Business Communication", 3, "lecture"],
      ],
    };
    const PREVIOUS = {
      CSE: [["CSE101", "Structured Programming", 3], ["CSE102", "Programming Lab", 1.5], ["MAT101", "Calculus I", 3], ["ENG101", "English Composition", 3]],
      EEE: [["EEE101", "Electrical Circuits I", 3], ["PHY101", "Physics I", 3], ["MAT101", "Calculus I", 3]],
      BBA: [["BBA101", "Introduction to Business", 3], ["ECO101", "Microeconomics", 3], ["MAT105", "Business Mathematics", 3]],
    };

    const rooms = [];
    for (const [code, name, type, capacity] of [
      ["R-301", "Room 301", "classroom", 60],
      ["R-302", "Room 302", "classroom", 60],
      ["R-401", "Room 401", "classroom", 50],
      ["LAB-1", "Computer Lab 1", "laboratory", 40],
      ["LAB-2", "Electronics Lab", "laboratory", 40],
    ]) {
      const r = await q(
        "INSERT INTO rooms (room_code, room_name, building, floor_name, room_type, capacity, has_projector, status) VALUES (?, ?, 'Academic Building A', ?, ?, ?, 1, 'Active')",
        [code, name, code.startsWith("LAB") ? "Ground" : `${code.charAt(2)}th`, type, capacity]
      );
      rooms.push({ id: r.insertId, code, type });
    }
    const classrooms = rooms.filter((r) => r.type === "classroom");
    const labs = rooms.filter((r) => r.type === "laboratory");

    const TEACHERS = [
      ["Dr. Kamrul Hasan", "Professor", "CSE"],
      ["Nadia Islam", "Assistant Professor", "CSE"],
      ["Dr. Shafiqul Alam", "Associate Professor", "EEE"],
      ["Fariha Chowdhury", "Lecturer", "BBA"],
      ["Mahbub Rahman", "Senior Lecturer", "CSE"],
    ];

    const depts = {};
    for (const dept of DEPARTMENTS) {
      const d = await q(
        "INSERT INTO departments (department_code, department_name, description, status, faculty_id) VALUES (?, ?, ?, 'Active', ?)",
        [dept.code, dept.name, `Department of ${dept.name}`, faculty.insertId]
      );
      const sem1 = await q("INSERT INTO semesters (department_id, semester_number, semester_name, status) VALUES (?, 1, 'Semester 1', 'Active')", [d.insertId]);
      const sem2 = await q("INSERT INTO semesters (department_id, semester_number, semester_name, status) VALUES (?, 2, 'Semester 2', 'Active')", [d.insertId]);
      const program = await q(
        "INSERT INTO programs (department_id, program_code, program_name, degree_level, duration_semesters, status) VALUES (?, ?, ?, 'Undergraduate', 8, 'Active')",
        [d.insertId, `${dept.code}-UG`, dept.program]
      );
      const batch = await q(
        "INSERT INTO batches (program_id, academic_year_id, batch_code, admission_year, status) VALUES (?, ?, ?, ?, 'Active')",
        [program.insertId, yearId, `${dept.code}-${startYear}`, startYear]
      );
      const section = await q(
        "INSERT INTO sections (batch_id, semester_id, section_code, section_name, capacity, status) VALUES (?, ?, 'A', 'Section A', 40, 'Active')",
        [batch.insertId, sem2.insertId]
      );
      depts[dept.code] = { ...dept, id: d.insertId, sem1: sem1.insertId, sem2: sem2.insertId, sectionId: section.insertId, courses: [], teachers: [], studentsList: [] };
      for (const [code, name, credits, kind] of COURSES[dept.code]) {
        const c = await q(
          "INSERT INTO courses (course_code, course_name, credits, department_id, semester_id) VALUES (?, ?, ?, ?, ?)",
          [code, name, credits, d.insertId, sem2.insertId]
        );
        depts[dept.code].courses.push({ id: c.insertId, code, name, credits, kind });
      }
    }

    /* ---------- Teachers ---------- */
    const teachers = [];
    for (let i = 0; i < TEACHERS.length; i++) {
      const [name, designation, deptCode] = TEACHERS[i];
      const code = `GCT-${startYear}-${String(i + 1).padStart(4, "0")}`;
      const email = name.toLowerCase().replace(/^dr\.\s*/, "").replace(/[^a-z]+/g, ".") + "@greenfield.edu";
      const u = await q("INSERT INTO users (email, password_hash, role, status, must_change_password) VALUES (?, ?, 'teacher', 'active', 0)", [email, hash]);
      const t = await q(
        `INSERT INTO teachers (teacher_id, user_id, name, email, phone, department, department_id, designation, status, registration_status, approved_at, approved_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active', 'approved', NOW(), ?)`,
        [code, u.insertId, name, email, `01711-0000${i + 1}0`, depts[deptCode].name, depts[deptCode].id, designation, adminId]
      );
      await q(
        "INSERT INTO teacher_profiles (teacher_id, gender, phone, address, joining_date) VALUES (?, ?, ?, 'Dhaka, Bangladesh', ?)",
        [code, i % 2 ? "Female" : "Male", `01711-0000${i + 1}0`, `${startYear - 3 - i}-01-15`]
      );
      const teacher = { id: t.insertId, userId: u.insertId, code, name, deptCode, email };
      teachers.push(teacher);
      depts[deptCode].teachers.push(teacher);
    }

    /* ---------- Teacher course assignments ---------- */
    const assignments = []; // { tcId, teacher, course, dept }
    for (const dept of Object.values(depts)) {
      dept.courses.forEach((course, index) => {
        course.teacher = dept.teachers[index % dept.teachers.length];
      });
      for (const course of dept.courses) {
        const tc = await q(
          "INSERT INTO teacher_courses (teacher_id, course_id, academic_year_id, semester_id, section, section_id, status) VALUES (?, ?, ?, ?, 'A', ?, 'Active')",
          [course.teacher.id, course.id, yearId, dept.sem2, dept.sectionId]
        );
        await q("UPDATE courses SET teacher = ? WHERE id = ?", [course.teacher.name, course.id]);
        course.tcId = tc.insertId;
        assignments.push({ tcId: tc.insertId, teacher: course.teacher, course, dept });
      }
    }

    /* ---------- Students ---------- */
    let serial = 0;
    for (const dept of Object.values(depts)) {
      for (let i = 0; i < dept.count; i++) {
        serial += 1;
        const studentId = `GC-${startYear}-${String(serial).padStart(4, "0")}`;
        const first = FIRST_NAMES[(serial - 1) % FIRST_NAMES.length];
        const last = LAST_NAMES[(serial * 7) % LAST_NAMES.length];
        const name = `${first} ${last}`;
        const email = `${first.toLowerCase()}.${last.toLowerCase()}${serial}@student.greenfield.edu`;
        await q(
          `INSERT INTO students (student_id, name, email, course, department_id, year, status, registration_status, approved_at, approved_by, class_name, section_name)
           VALUES (?, ?, ?, ?, ?, '1st Year', 'Active', 'approved', NOW(), ?, 'Semester 2', 'A')`,
          [studentId, name, email, dept.program, dept.id, adminId]
        );
        const u = await q(
          "INSERT INTO users (email, password_hash, role, student_id, status, must_change_password) VALUES (?, ?, 'student', ?, 'active', 0)",
          [email, hash, studentId]
        );
        await q(
          `INSERT INTO student_profiles (student_id, date_of_birth, gender, phone, address, guardian_name, guardian_phone, nid)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [studentId, `${startYear - 19}-0${1 + (serial % 9)}-1${serial % 9}`, serial % 2 ? "Female" : "Male", `01812-${String(100000 + serial).slice(-6)}`,
            pick(["Mirpur, Dhaka", "Uttara, Dhaka", "Dhanmondi, Dhaka", "Chattogram", "Sylhet", "Gazipur"]), `${pick(FIRST_NAMES)} ${last}`, `01913-${String(200000 + serial).slice(-6)}`, `199${serial % 10}${String(1000000000 + serial * 7919).slice(-9)}`]
        );
        await q(
          "INSERT INTO student_enrollments (student_id, academic_year_id, semester_id, enrollment_date, status, section_id) VALUES (?, ?, ?, ?, 'Active', ?)",
          [studentId, yearId, dept.sem2, `${startYear}-07-05`, dept.sectionId]
        );
        for (const course of dept.courses) {
          await q(
            "INSERT INTO course_selections (student_id, course_id, academic_year_id, semester_id, selection_status) VALUES (?, ?, ?, ?, 'Selected')",
            [studentId, course.id, yearId, dept.sem2]
          );
        }
        // Earlier semester results (for CGPA and the transcript).
        for (const [code, title, credits] of PREVIOUS[dept.code]) {
          const marks = Math.round(48 + rand() * 48);
          await q(
            "INSERT INTO results (student_id, course_code, course_name, semester, credit, marks) VALUES (?, ?, ?, 'Semester 1', ?, ?)",
            [studentId, code, title, credits, marks]
          );
        }
        dept.studentsList = dept.studentsList || [];
        dept.studentsList.push({ studentId, name, userId: u.insertId, weak: i === 1 });
      }
    }

    /* ---------- Published timetable ---------- */
    const SLOTS = [["08:30:00", "10:00:00"], ["10:15:00", "11:45:00"], ["12:00:00", "13:30:00"], ["14:30:00", "16:00:00"]];
    const LAB_SLOT = ["14:00:00", "17:00:00"];
    const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
    const entries = []; // { tcId, day, start, end }
    let roomCursor = 0;
    for (const dept of Object.values(depts)) {
      const v = await q(
        `INSERT INTO timetable_versions (department_id, academic_year_id, semester_id, version_number, title, status, effective_from, published_at, published_by, created_by)
         VALUES (?, ?, ?, 1, ?, 'published', ?, NOW(), ?, ?)`,
        [dept.id, yearId, dept.sem2, `${dept.code} Semester 2 routine`, `${startYear}-07-01`, adminId, adminId]
      );
      let lectureIndex = 0;
      for (const [courseIndex, course] of dept.courses.entries()) {
        const meetings = course.kind === "lab"
          ? [[WEEK[(courseIndex + 1) % 5], ...LAB_SLOT]]
          : [
              [WEEK[lectureIndex % 5], ...SLOTS[lectureIndex % 3]],
              [WEEK[(lectureIndex + 2) % 5], ...SLOTS[(lectureIndex + 1) % 3]],
            ];
        if (course.kind !== "lab") lectureIndex += 1;
        for (const [day, start, end] of meetings) {
          const room = course.kind === "lab" ? labs[courseIndex % labs.length] : classrooms[(roomCursor++) % classrooms.length];
          await q(
            `INSERT INTO timetable_entries (day_of_week, start_time, end_time, course_id, teacher_id, room, semester, academic_year, version_id, teacher_course_id, section_id, room_id, session_type)
             VALUES (?, ?, ?, ?, ?, ?, 'Semester 2', ?, ?, ?, ?, ?, ?)`,
            [day, start, end, course.id, course.teacher.id, room.code, `${startYear}-${startYear + 1}`, v.insertId, course.tcId, dept.sectionId, room.id, course.kind === "lab" ? "lab" : "lecture"]
          );
          entries.push({ tcId: course.tcId, day, start, end, dept, course });
        }
      }
    }

    /* ---------- Five weeks of attendance (up to yesterday) ---------- */
    let sessions = 0;
    for (let offset = 35; offset >= 1; offset--) {
      const date = addDays(today, -offset);
      const dayName = DAY_NAMES[date.getDay()];
      for (const entry of entries.filter((e) => e.day === dayName)) {
        const teacherUser = entry.course.teacher.userId;
        const s = await q(
          "INSERT INTO attendance_sessions (teacher_course_id, attendance_date, start_time, end_time, topic, status, created_by) VALUES (?, ?, ?, ?, ?, 'Completed', ?)",
          [entry.tcId, iso(date), entry.start, entry.end, `${entry.course.name} — week ${Math.ceil((36 - offset) / 7)}`, teacherUser]
        );
        sessions += 1;
        for (const student of entry.dept.studentsList) {
          const r = rand();
          const absentChance = student.weak ? 0.38 : 0.07;
          const status = r < absentChance ? "Absent" : r < absentChance + 0.07 ? "Late" : "Present";
          await q(
            "INSERT INTO attendance_records (student_id, attendance_session_id, attendance_date, status) VALUES (?, ?, ?, ?)",
            [student.studentId, s.insertId, iso(date), status]
          );
        }
      }
    }

    /* ---------- Examinations ---------- */
    const yearLabel = `${startYear}-${startYear + 1}`;
    async function examination(name, type, start, end, status) {
      const e = await q(
        "INSERT INTO examinations (name, exam_type, academic_year, academic_year_id, semester_id, start_date, end_date, status, created_by) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)",
        [name, type, yearLabel, yearId, iso(start), iso(end), status, adminId]
      );
      return e.insertId;
    }
    async function publishedExam(name, type, start, end, maxMarks) {
      const examId = await examination(name, type, start, end, "Completed");
      for (const { tcId, teacher, course, dept } of assignments) {
        const ec = await q(
          "INSERT INTO exam_courses (examination_id, course_id, teacher_course_id, max_marks, pass_marks) VALUES (?, ?, ?, ?, ?)",
          [examId, course.id, tcId, maxMarks, Math.round(maxMarks * 0.4)]
        );
        for (const student of dept.studentsList) {
          const ratio = student.weak ? 0.35 + rand() * 0.3 : 0.55 + rand() * 0.42;
          await q(
            "INSERT INTO exam_results (exam_course_id, student_id, marks, entered_by) VALUES (?, ?, ?, ?)",
            [ec.insertId, student.studentId, Math.min(maxMarks, Math.round(ratio * maxMarks * 2) / 2), teacher.userId]
          );
          await q(
            "INSERT INTO exam_participations (exam_course_id, student_id, status, recorded_by) VALUES (?, ?, 'Present', ?)",
            [ec.insertId, student.studentId, teacher.userId]
          );
        }
        await q(
          "INSERT INTO exam_result_approvals (exam_course_id, status, submitted_by, submitted_at, reviewed_by, reviewed_at) VALUES (?, 'Approved', ?, ?, ?, ?)",
          [ec.insertId, teacher.userId, `${iso(addDays(end, 3))} 10:00:00`, adminId, `${iso(addDays(end, 5))} 11:00:00`]
        );
      }
      await q("INSERT INTO exam_result_publications (examination_id, is_published, published_by, published_at) VALUES (?, 1, ?, ?)", [examId, adminId, `${iso(addDays(end, 6))} 12:00:00`]);
      return examId;
    }
    await publishedExam(`Quiz 1 — ${yearLabel}`, "Quiz", addDays(today, -50), addDays(today, -48), 20);
    await publishedExam(`Midterm Examination — ${yearLabel}`, "Midterm", addDays(today, -30), addDays(today, -24), 100);

    const finalStart = addDays(today, 18);
    const finalId = await examination(`Final Examination — ${yearLabel}`, "Final", finalStart, addDays(finalStart, 9), "Upcoming");
    let examDay = 0;
    for (const { tcId, course, dept } of assignments) {
      const ec = await q(
        "INSERT INTO exam_courses (examination_id, course_id, teacher_course_id, max_marks, pass_marks) VALUES (?, ?, ?, 100, 40)",
        [finalId, course.id, tcId]
      );
      const date = addDays(finalStart, (examDay++ % 5) * 2);
      await q(
        "INSERT INTO exam_schedules (exam_course_id, section_id, exam_date, start_time, end_time, room_id, notes, created_by) VALUES (?, ?, ?, '10:00:00', '13:00:00', ?, 'Bring your admit card', ?)",
        [ec.insertId, dept.sectionId, iso(date), classrooms[examDay % classrooms.length].id, adminId]
      );
    }

    /* ---------- Fees ---------- */
    const tuition = await q("INSERT INTO fee_types (fee_code, fee_name, description, status) VALUES ('TUITION', 'Tuition fee', 'Semester tuition', 'Active')");
    const lab = await q("INSERT INTO fee_types (fee_code, fee_name, description, status) VALUES ('LAB', 'Laboratory fee', 'Laboratory and equipment', 'Active')");
    let invoiceNo = 0;
    for (const dept of Object.values(depts)) {
      for (const [index, student] of dept.studentsList.entries()) {
        const items = [[tuition.insertId, "Semester 2 tuition fee", dept.code === "BBA" ? 38000 : 45000]];
        if (dept.code !== "BBA") items.push([lab.insertId, "Semester 2 laboratory fee", 6000]);
        for (const [typeId, title, amount] of items) {
          invoiceNo += 1;
          const inv = await q(
            "INSERT INTO fee_invoices (invoice_no, student_id, fee_type_id, academic_year_id, semester_id, title, amount, due_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active')",
            [`INV-${startYear}-${String(invoiceNo).padStart(5, "0")}`, student.studentId, typeId, yearId, dept.sem2, title, amount, iso(addDays(today, typeId === lab.insertId ? 10 : -20))]
          );
          // Most students paid; every fourth student still owes part of the tuition.
          const owes = index % 4 === 2;
          const paid = owes ? (typeId === tuition.insertId ? Math.round(amount / 2) : 0) : amount;
          if (paid > 0) {
            await q(
              "INSERT INTO fee_payments (fee_id, amount, payment_method, reference_no, paid_at) VALUES (?, ?, ?, ?, ?)",
              [inv.insertId, paid, pick(["bKash", "Bank transfer", "Cash", "Card"]), `TXN${100000 + invoiceNo}`, iso(addDays(today, -25 + (index % 10)))]
            );
          }
        }
      }
    }

    /* ---------- Notices and notifications ---------- */
    const allStudents = Object.values(depts).flatMap((d) => d.studentsList);
    const NOTICES = [
      ["Final examination schedule published", `The Final Examination begins on ${iso(finalStart)}. Download your admit card from the student portal once your fees are clear.`, "All", 2],
      ["Course evaluation is open", "Please give anonymous feedback for each of your courses before the Final Examination. Your answers help improve teaching.", "Students", 1],
      ["Victory Day holiday", "The university remains closed on 16 December for Victory Day.", "All", 4],
      ["Marks submission deadline", "Submit Final Examination marks within seven days of each paper.", "Teachers", 3],
    ];
    for (const [title, content, audience, daysAgo] of NOTICES) {
      const published = `${iso(addDays(today, -daysAgo))} 09:30:00`;
      const n = await q(
        "INSERT INTO notices (title, content, audience, status, published_at, created_by) VALUES (?, ?, ?, 'Published', ?, ?)",
        [title, content, audience, published, adminId]
      );
      const recipients = [
        ...(audience !== "Teachers" ? allStudents.map((s) => s.userId) : []),
        ...(audience !== "Students" ? teachers.map((t) => t.userId) : []),
      ];
      for (const userId of recipients) {
        await q(
          "INSERT INTO notifications (user_id, notice_id, title, message, notification_type, is_read, created_at) VALUES (?, ?, ?, ?, 'notice', ?, ?)",
          [userId, n.insertId, title, content.slice(0, 240), daysAgo > 2 ? 1 : 0, published]
        );
      }
    }
    await q(
      "INSERT INTO academic_holidays (title, start_date, end_date, holiday_type, created_by) VALUES ('Victory Day', ?, ?, 'Public holiday', ?)",
      [`${year}-12-16`, `${year}-12-16`, adminId]
    );

    /* ---------- Leave requests ---------- */
    const cse = depts.CSE.studentsList;
    await q("INSERT INTO leave_requests (student_id, leave_type, from_date, to_date, reason, status) VALUES (?, 'Sick leave', ?, ?, 'Fever, doctor advised two days of rest.', 'Pending')", [cse[0].studentId, iso(addDays(today, 2)), iso(addDays(today, 3))]);
    await q("INSERT INTO leave_requests (student_id, leave_type, from_date, to_date, reason, status, reviewed_by, reviewed_at, review_note) VALUES (?, 'Family event', ?, ?, 'Sister''s wedding.', 'Approved', ?, NOW(), 'Approved. Catch up on missed work.')", [cse[2].studentId, iso(addDays(today, -12)), iso(addDays(today, -11)), adminId]);
    await q("INSERT INTO leave_requests (teacher_id, leave_type, from_date, to_date, reason, status) VALUES (?, 'Casual leave', ?, ?, 'Attending a conference in Chattogram.', 'Pending')", [teachers[1].id, iso(addDays(today, 6)), iso(addDays(today, 7))]);

    /* ---------- Assignments, materials and announcements (migration 035) ---------- */
    const [[hasAssignments]] = await connection.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'course_assignments'");
    if (Number(hasAssignments.n) > 0) {
      for (const { tcId, teacher, course, dept } of assignments) {
        const open = await q(
          `INSERT INTO course_assignments (teacher_course_id, title, instructions, max_marks, due_at, allow_late, allow_resubmit, status, created_by)
           VALUES (?, ?, ?, 20, ?, 1, 1, 'Published', ?)`,
          [tcId, `${course.code} Assignment 2`, `Solve the problem set for ${course.name}. Show every step and submit one PDF.`, `${iso(addDays(today, 5))} 23:59:00`, teacher.userId]
        );
        const done = await q(
          `INSERT INTO course_assignments (teacher_course_id, title, instructions, max_marks, due_at, allow_late, allow_resubmit, status, created_by)
           VALUES (?, ?, ?, 10, ?, 0, 0, 'Published', ?)`,
          [tcId, `${course.code} Assignment 1`, `Short written answers on the first three weeks of ${course.name}.`, `${iso(addDays(today, -14))} 23:59:00`, teacher.userId]
        );
        for (const [index, student] of dept.studentsList.entries()) {
          if (index % 5 === 4) continue;
          const graded = index % 3 !== 0;
          await q(
            `INSERT INTO assignment_submissions (assignment_id, student_id, content, submitted_at, is_late, marks, feedback, graded_at, graded_by)
             VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`,
            [done.insertId, student.studentId, "Answers attached as text.", `${iso(addDays(today, -15))} 20:00:00`,
              graded ? Math.round(5 + rand() * 5) : null, graded ? pick(["Well done.", "Good work, explain step 3 more clearly.", "Neat and correct."]) : null,
              graded ? `${iso(addDays(today, -10))} 12:00:00` : null, graded ? teacher.userId : null]
          );
          if (index % 4 === 0) {
            await q(
              "INSERT INTO assignment_submissions (assignment_id, student_id, content, submitted_at, is_late) VALUES (?, ?, 'Draft solution for problems 1 to 4.', ?, 0)",
              [open.insertId, student.studentId, `${iso(addDays(today, -1))} 21:15:00`]
            );
          }
        }
        for (const [week, topic, kind] of [[1, "Course outline and introduction", "Notes"], [2, "Lecture slides — week 2", "Slides"], [3, "Practice problems", "Resource"]]) {
          await q(
            "INSERT INTO course_materials (teacher_course_id, title, description, week_no, material_type, link_url, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [tcId, `${course.code}: ${topic}`, `${topic} for ${course.name}.`, week, kind, kind === "Resource" ? "https://ocw.mit.edu" : null, teacher.userId]
          );
        }
        await q(
          "INSERT INTO course_announcements (teacher_course_id, title, body, created_by, created_at) VALUES (?, ?, ?, ?, ?)",
          [tcId, `${course.code}: Final syllabus`, `The Final Examination covers weeks 1 to 12 of ${course.name}. Revision class on Thursday.`, teacher.userId, `${iso(addDays(today, -2))} 15:00:00`]
        );
      }
    }

    await connection.commit();

    console.log("Demo data created.");
    console.log(`  Sessions of attendance: ${sessions}`);
    console.log("");
    console.log(`  Password for every demo account: ${PASSWORD}`);
    console.log("  Admin   : admin@greenfield.edu");
    console.log(`  Teacher : ${teachers[0].code}  (${teachers[0].name}, CSE)`);
    console.log(`  Student : ${depts.CSE.studentsList[0].studentId}  (${depts.CSE.studentsList[0].name}, CSE)`);
    console.log(`  Student with low attendance: ${depts.CSE.studentsList[1].studentId}`);
    console.log(`  Student with fees due: ${depts.CSE.studentsList[2].studentId}`);
  } catch (err) {
    await connection.rollback();
    console.error("Demo seed failed; nothing was written.");
    console.error(err);
    process.exitCode = 1;
  } finally {
    await connection.end();
  }
}

main();
