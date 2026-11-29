const db = require("../config/db");
const { writeAuditLog } = require("../utils/auditLogger");
const { isRealDate } = require("../utils/dateUtils");
const { notifyUsersBySql } = require("../utils/notify");

// Academic announcements (notices table). The administrator writes a draft, publishes it to
// everyone, to students or to teachers, and archives it when it no longer applies. Publishing
// sends each recipient one notification. A notice is never deleted.

const AUDIENCES = ["All", "Students", "Teachers"];
const AUDIENCE_ROLES = { All: ["student", "teacher"], Students: ["student"], Teachers: ["teacher"] };
const READER_AUDIENCES = { student: ["All", "Students"], teacher: ["All", "Teachers"], admin: AUDIENCES };

const NOTICE_SELECT = `SELECT n.id, n.title, n.content, n.audience, n.status,
  DATE_FORMAT(n.published_at, '%Y-%m-%d %H:%i') AS published_at,
  DATE_FORMAT(n.expires_at, '%Y-%m-%d') AS expires_on,
  DATE_FORMAT(n.created_at, '%Y-%m-%d %H:%i') AS created_at,
  (n.expires_at IS NOT NULL AND n.expires_at <= NOW()) AS expired,
  u.email AS created_by_email
  FROM notices n LEFT JOIN users u ON u.id = n.created_by`;

const toNotice = (row) => ({
  id: row.id,
  title: row.title,
  content: row.content,
  audience: row.audience,
  status: row.status,
  publishedAt: row.published_at || null,
  expiresOn: row.expires_on || null,
  createdAt: row.created_at || null,
  expired: Boolean(Number(row.expired)),
  createdBy: row.created_by_email || null,
});

const toId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

function localToday() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// Returns { error } or { value: { title, content, audience, expiresAt } }.
function readNotice(body) {
  const title = String((body && body.title) || "").trim();
  const content = String((body && body.content) || "").trim();
  const audience = body && body.audience;
  const expiresOn = body && body.expiresOn ? String(body.expiresOn) : "";

  if (!title || title.length > 180) return { error: "A title of at most 180 characters is required" };
  if (!content || content.length > 10000) return { error: "Announcement text is required (at most 10000 characters)" };
  if (!AUDIENCES.includes(audience)) return { error: "Audience must be All, Students or Teachers" };
  if (expiresOn && !isRealDate(expiresOn)) return { error: "The expiry date must be a real date" };
  if (expiresOn && expiresOn < localToday()) return { error: "The expiry date cannot be in the past" };

  return { value: { title, content, audience, expiresAt: expiresOn ? `${expiresOn} 23:59:59` : null } };
}

const fail = (res, error) => {
  console.error("Notice error:", error);
  return res.status(500).json({ error: "Could not save the announcement" });
};

function listNotices(req, res) {
  db.query(
    `${NOTICE_SELECT} ORDER BY FIELD(n.status, 'Draft', 'Published', 'Archived'), n.id DESC LIMIT 300`,
    (err, rows) => {
      if (err) return fail(res, err);
      res.json(rows.map(toNotice));
    }
  );
}

function createNotice(req, res) {
  const { error, value } = readNotice(req.body);
  if (error) return res.status(400).json({ error });

  db.query(
    "INSERT INTO notices (title, content, audience, status, expires_at, created_by) VALUES (?, ?, ?, 'Draft', ?, ?)",
    [value.title, value.content, value.audience, value.expiresAt, req.user.id],
    (err, result) => {
      if (err) return fail(res, err);

      writeAuditLog(req, {
        action: "NOTICE_CREATED",
        entityType: "notice",
        entityId: result.insertId,
        newValues: { title: value.title, audience: value.audience, status: "Draft", expires_at: value.expiresAt },
      });

      res.status(201).json({ id: result.insertId, status: "Draft" });
    }
  );
}

function updateNotice(req, res) {
  const id = toId(req.params.id);
  if (!id) return res.status(400).json({ error: "A valid announcement is required" });
  const { error, value } = readNotice(req.body);
  if (error) return res.status(400).json({ error });

  db.query("SELECT id, title, content, audience, status, expires_at FROM notices WHERE id = ?", [id], (selectErr, rows) => {
    if (selectErr) return fail(res, selectErr);
    if (!rows.length) return res.status(404).json({ error: "Announcement not found" });
    const old = rows[0];
    if (old.status === "Archived") return res.status(409).json({ error: "An archived announcement cannot be edited" });
    if (old.status === "Published" && value.audience !== old.audience) {
      return res.status(409).json({ error: "The audience of a published announcement cannot change" });
    }

    db.query(
      "UPDATE notices SET title = ?, content = ?, audience = ?, expires_at = ? WHERE id = ? AND status <> 'Archived'",
      [value.title, value.content, value.audience, value.expiresAt, id],
      (err, result) => {
        if (err) return fail(res, err);
        if (!result.affectedRows) return res.status(409).json({ error: "An archived announcement cannot be edited" });

        writeAuditLog(req, {
          action: "NOTICE_UPDATED",
          entityType: "notice",
          entityId: id,
          oldValues: { title: old.title, audience: old.audience, status: old.status, expires_at: old.expires_at },
          newValues: { title: value.title, audience: value.audience, expires_at: value.expiresAt },
        });

        res.json({ success: true });
      }
    );
  });
}

async function publishNotice(req, res) {
  const id = toId(req.params.id);
  if (!id) return res.status(400).json({ error: "A valid announcement is required" });

  let connection;
  try {
    connection = await db.promise().getConnection();
    await connection.beginTransaction();

    const [rows] = await connection.query(
      "SELECT id, title, content, audience, status, (expires_at IS NOT NULL AND expires_at <= NOW()) AS expired FROM notices WHERE id = ? FOR UPDATE",
      [id]
    );
    const stop = async (code, error) => {
      await connection.rollback();
      return res.status(code).json({ error });
    };
    if (!rows.length) return stop(404, "Announcement not found");
    const notice = rows[0];
    if (notice.status !== "Draft") return stop(409, "Only a draft announcement can be published");
    if (Number(notice.expired)) return stop(400, "The expiry date has passed; change it before publishing");
    if (!AUDIENCE_ROLES[notice.audience]) return stop(400, "Audience must be All, Students or Teachers");

    await connection.query("UPDATE notices SET status = 'Published', published_at = NOW() WHERE id = ?", [id]);

    const roles = AUDIENCE_ROLES[notice.audience];
    const recipients = await notifyUsersBySql(
      connection,
      `SELECT id FROM users WHERE status = 'active' AND role IN (${roles.map(() => "?").join(", ")})
         AND (role <> 'student' OR student_id IS NOT NULL)`,
      roles,
      { title: notice.title, message: notice.content.length > 300 ? `${notice.content.slice(0, 297)}...` : notice.content, type: "Notice", noticeId: id }
    );

    await connection.commit();

    writeAuditLog(req, {
      action: "NOTICE_PUBLISHED",
      entityType: "notice",
      entityId: id,
      oldValues: { status: "Draft" },
      newValues: { status: "Published", audience: notice.audience, recipient_count: recipients },
    });

    res.json({ success: true, status: "Published", recipients });
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    console.error("Notice publish error:", err);
    res.status(500).json({ error: "Could not publish the announcement" });
  } finally {
    if (connection) connection.release();
  }
}

function archiveNotice(req, res) {
  const id = toId(req.params.id);
  if (!id) return res.status(400).json({ error: "A valid announcement is required" });

  db.query("SELECT id, status FROM notices WHERE id = ?", [id], (selectErr, rows) => {
    if (selectErr) return fail(res, selectErr);
    if (!rows.length) return res.status(404).json({ error: "Announcement not found" });
    if (rows[0].status === "Archived") return res.status(409).json({ error: "The announcement is already archived" });

    db.query("UPDATE notices SET status = 'Archived' WHERE id = ? AND status <> 'Archived'", [id], (err, result) => {
      if (err) return fail(res, err);
      if (!result.affectedRows) return res.status(409).json({ error: "The announcement is already archived" });

      writeAuditLog(req, {
        action: "NOTICE_ARCHIVED",
        entityType: "notice",
        entityId: id,
        oldValues: { status: rows[0].status },
        newValues: { status: "Archived" },
      });

      res.json({ success: true, status: "Archived" });
    });
  });
}

// Published, unexpired announcements for the signed-in user's role.
function listMyNotices(req, res) {
  const audiences = READER_AUDIENCES[req.user && req.user.role];
  if (!audiences) return res.status(403).json({ error: "Not allowed" });

  db.query(
    `${NOTICE_SELECT}
     WHERE n.status = 'Published' AND (n.expires_at IS NULL OR n.expires_at > NOW())
       AND n.audience IN (${audiences.map(() => "?").join(", ")})
     ORDER BY n.published_at DESC, n.id DESC LIMIT 100`,
    audiences,
    (err, rows) => {
      if (err) {
        console.error("Notice list error:", err);
        return res.status(500).json({ error: "Could not load announcements" });
      }
      res.json(rows.map((row) => {
        const notice = toNotice(row);
        delete notice.createdBy;
        return notice;
      }));
    }
  );
}

module.exports = {
  AUDIENCE_ROLES,
  READER_AUDIENCES,
  readNotice,
  listNotices,
  createNotice,
  updateNotice,
  publishNotice,
  archiveNotice,
  listMyNotices,
};
