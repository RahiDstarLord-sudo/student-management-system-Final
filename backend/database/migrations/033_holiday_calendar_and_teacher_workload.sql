-- Migration 033: holiday calendar and teacher workload limit (Phase 6 timetable features).
-- 1. academic_holidays holds college-wide days without classes: a public holiday, a college
--    holiday or a semester break, each with a first and last date. Teachers do not take class
--    attendance on these days, and the portals show them beside the timetable.
-- 2. teachers.max_weekly_hours is a teacher's own weekly teaching limit in hours. NULL means
--    the college default, held in system_settings as timetable.teacher_max_weekly_hours (20).
-- Additive and idempotent: one new table, one nullable column, one setting row; no existing row
-- is changed.

CREATE TABLE IF NOT EXISTS `academic_holidays` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `title` varchar(150) NOT NULL,
  `holiday_type` enum('Public holiday','College holiday','Semester break','Other') NOT NULL DEFAULT 'Public holiday',
  `start_date` date NOT NULL,
  `end_date` date NOT NULL,
  `notes` varchar(500) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `updated_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_academic_holidays_dates` (`start_date`, `end_date`),
  KEY `idx_academic_holidays_creator` (`created_by`),
  KEY `idx_academic_holidays_updater` (`updated_by`),
  CONSTRAINT `fk_academic_holidays_creator` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_academic_holidays_updater` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_academic_holidays_range` CHECK (`end_date` >= `start_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

ALTER TABLE `teachers`
  ADD COLUMN IF NOT EXISTS `max_weekly_hours` decimal(4,1) DEFAULT NULL AFTER `designation`;

INSERT IGNORE INTO `system_settings` (`setting_key`, `setting_value`, `setting_type`, `setting_group`, `description`, `is_public`)
VALUES ('timetable.teacher_max_weekly_hours', '20', 'number', 'timetable',
        'College default weekly teaching hours for a teacher without a limit of their own', 0);
