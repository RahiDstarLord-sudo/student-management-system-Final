-- Migration 023: Make the result publication table part of the migration history
-- and remove the unused superadmin role row.
--
-- 1. exam_result_publications is created at runtime by the results controller.
--    CREATE TABLE IF NOT EXISTS here matches that definition, so a database that
--    already has the table is left unchanged.
-- 2. The system has exactly three roles: admin, teacher, student. The superadmin
--    role row is removed only when no user holds it (a no-op on the live database).
--    The users.role enum is left as is because migration 011 verification checks it.

CREATE TABLE IF NOT EXISTS exam_result_publications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    examination_id INT NOT NULL UNIQUE,
    is_published TINYINT(1) NOT NULL DEFAULT 0,
    published_by INT NULL,
    published_at DATETIME NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_exam_result_publication_exam FOREIGN KEY (examination_id)
        REFERENCES examinations(id) ON DELETE CASCADE ON UPDATE CASCADE,
    INDEX idx_exam_result_publication_status (is_published)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DELETE FROM roles
WHERE role_key = 'superadmin'
  AND NOT EXISTS (SELECT 1 FROM users WHERE users.role = 'superadmin');