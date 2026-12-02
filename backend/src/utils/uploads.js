// File uploads for assignments, submissions, course materials and profile photos.
// Files are stored outside any public folder (UPLOAD_DIR, default backend/uploads) and are only
// served through signed-in download routes that check who may read them. Swapping to S3 means
// replacing saveTarget/resolveStored/sendStored below; the controllers only keep the stored key.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const multer = require("multer");

const UPLOAD_ROOT = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, "..", "..", "uploads"));
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const DOCUMENT_TYPES = new Set([".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".csv", ".txt", ".md", ".zip", ".png", ".jpg", ".jpeg", ".webp"]);
const PHOTO_TYPES = new Set([".png", ".jpg", ".jpeg", ".webp"]);

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function storage(folder) {
  return multer.diskStorage({
    destination(req, file, cb) {
      const dir = path.join(UPLOAD_ROOT, folder);
      try {
        ensureDir(dir);
        cb(null, dir);
      } catch (err) {
        cb(err);
      }
    },
    filename(req, file, cb) {
      const ext = path.extname(file.originalname || "").toLowerCase();
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`);
    },
  });
}

function uploader(folder, { photo = false } = {}) {
  const allowed = photo ? PHOTO_TYPES : DOCUMENT_TYPES;
  const upload = multer({
    storage: storage(folder),
    limits: { fileSize: photo ? MAX_PHOTO_BYTES : MAX_FILE_BYTES, files: 1, fields: 20 },
    fileFilter(req, file, cb) {
      const ext = path.extname(file.originalname || "").toLowerCase();
      if (!allowed.has(ext)) {
        const error = new Error(`File type ${ext || "(none)"} is not allowed`);
        error.code = "FILE_TYPE";
        return cb(error);
      }
      return cb(null, true);
    },
  }).single("file");

  // Multer errors answer 400/413 with a JSON message instead of reaching the generic 500 handler.
  return (req, res, next) => {
    upload(req, res, (err) => {
      if (!err) return next();
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: `The file is too large (at most ${Math.round((photo ? MAX_PHOTO_BYTES : MAX_FILE_BYTES) / 1048576)} MB)` });
      }
      if (err.code === "FILE_TYPE") return res.status(400).json({ error: err.message });
      if (err instanceof multer.MulterError) return res.status(400).json({ error: "The upload could not be read" });
      return next(err);
    });
  };
}

// The key stored in the database: folder/filename, never an absolute path.
function storedKey(file) {
  if (!file) return null;
  return path.relative(UPLOAD_ROOT, file.path).split(path.sep).join("/");
}

function resolveStored(key) {
  if (!key) return null;
  const full = path.resolve(UPLOAD_ROOT, key);
  if (full !== UPLOAD_ROOT && !full.startsWith(UPLOAD_ROOT + path.sep)) return null;
  return full;
}

function removeStored(key) {
  const full = resolveStored(key);
  if (full) fs.promises.unlink(full).catch(() => {});
}

function removeUploaded(req) {
  if (req && req.file && req.file.path) fs.promises.unlink(req.file.path).catch(() => {});
}

function sendStored(res, key, downloadName) {
  const full = resolveStored(key);
  if (!full || !fs.existsSync(full)) return res.status(404).json({ error: "File not found" });
  res.setHeader("Cache-Control", "private, no-store");
  return res.download(full, downloadName || path.basename(full));
}

module.exports = {
  UPLOAD_ROOT,
  MAX_FILE_BYTES,
  MAX_PHOTO_BYTES,
  uploader,
  storedKey,
  resolveStored,
  removeStored,
  removeUploaded,
  sendStored,
};
