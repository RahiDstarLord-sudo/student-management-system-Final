-- Migration 036: course prerequisites and the per-semester credit limit.
-- A course may require other courses to be passed first; a student's course registration is
-- checked against them and against registration.max_credits (default 21) when the request is
-- sent and again when the administrator approves it.
-- A course cannot require itself; the API refuses that (MariaDB allows no CHECK on a cascading
-- foreign key column).
-- Additive and idempotent: one new table, one settings row and the settings.manage permission for
-- the administrator; no existing row is changed.

CREATE TABLE IF NOT EXISTS `course_prerequisites` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `course_id` int(11) NOT NULL,
  `prerequisite_course_id` int(11) NOT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_course_prerequisite` (`course_id`, `prerequisite_course_id`),
  KEY `idx_course_prerequisites_required` (`prerequisite_course_id`),
  KEY `idx_course_prerequisites_creator` (`created_by`),
  CONSTRAINT `fk_course_prerequisites_course` FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_course_prerequisites_required` FOREIGN KEY (`prerequisite_course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_course_prerequisites_creator` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT IGNORE INTO `system_settings` (`setting_key`, `setting_value`, `setting_type`, `setting_group`, `description`, `is_public`)
VALUES ('registration.max_credits', '21', 'number', 'registration', 'Most credits a student may register for in one semester', 1);

-- The academic settings page needs settings.manage. Fresh installs already hold it (baseline);
-- older databases get it here. Administrator only; idempotent.
INSERT IGNORE INTO `permissions` (`permission_key`, `permission_name`, `description`)
VALUES ('settings.manage', 'Manage Settings', 'Change university settings such as the attendance minimum and the credit limit');

INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id
FROM `roles` r
INNER JOIN `permissions` p ON p.permission_key = 'settings.manage'
WHERE r.role_key = 'admin';
