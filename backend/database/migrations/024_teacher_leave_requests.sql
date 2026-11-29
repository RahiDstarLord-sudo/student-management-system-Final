-- Migration 024: Allow teachers to submit leave requests.
-- 1. leave_requests is created at runtime by server.js; CREATE TABLE IF NOT EXISTS
--    here brings it into the migration history without touching an existing table.
-- 2. student_id becomes nullable and teacher_id is added, so a request belongs to
--    either a student or a teacher. Existing rows keep their student_id.
-- Additive and idempotent. No rows are deleted or updated.

CREATE TABLE IF NOT EXISTS leave_requests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    student_id VARCHAR(50) NULL,
    teacher_id INT NULL,
    leave_type VARCHAR(30) NOT NULL,
    from_date DATE NOT NULL,
    to_date DATE NOT NULL,
    reason TEXT NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'Pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE leave_requests
    MODIFY COLUMN student_id VARCHAR(50) NULL,
    ADD COLUMN IF NOT EXISTS teacher_id INT NULL AFTER student_id,
    ADD INDEX IF NOT EXISTS idx_leave_requests_teacher (teacher_id);