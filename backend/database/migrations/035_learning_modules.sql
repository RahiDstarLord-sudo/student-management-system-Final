-- Migration 035: learning modules for the teacher and student portals.
-- Adds course assignments and student submissions, course materials, course announcements,
-- anonymous course evaluations (answers kept apart from who answered), and administrator
-- overrides for the examination admit card. Two settings: the minimum attendance for an admit
-- card and whether course evaluation is open.
-- Additive and idempotent: new tables and two settings rows; no existing row is changed.

CREATE TABLE IF NOT EXISTS `course_assignments` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `teacher_course_id` int(11) NOT NULL,
  `title` varchar(180) NOT NULL,
  `instructions` text DEFAULT NULL,
  `max_marks` decimal(6,2) NOT NULL DEFAULT 10.00,
  `due_at` datetime NOT NULL,
  `allow_late` tinyint(1) NOT NULL DEFAULT 0,
  `allow_resubmit` tinyint(1) NOT NULL DEFAULT 1,
  `attachment_path` varchar(500) DEFAULT NULL,
  `attachment_name` varchar(255) DEFAULT NULL,
  `status` enum('Draft','Published','Closed') NOT NULL DEFAULT 'Published',
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `deleted_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_course_assignments_offering` (`teacher_course_id`, `deleted_at`),
  KEY `idx_course_assignments_due` (`due_at`),
  KEY `idx_course_assignments_creator` (`created_by`),
  CONSTRAINT `fk_course_assignments_offering` FOREIGN KEY (`teacher_course_id`) REFERENCES `teacher_courses` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_course_assignments_creator` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_course_assignments_marks` CHECK (`max_marks` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `assignment_submissions` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `assignment_id` int(11) NOT NULL,
  `student_id` varchar(20) NOT NULL,
  `content` text DEFAULT NULL,
  `file_path` varchar(500) DEFAULT NULL,
  `file_name` varchar(255) DEFAULT NULL,
  `file_size` bigint(20) unsigned DEFAULT NULL,
  `submitted_at` datetime NOT NULL,
  `is_late` tinyint(1) NOT NULL DEFAULT 0,
  `attempt` smallint(5) unsigned NOT NULL DEFAULT 1,
  `marks` decimal(6,2) DEFAULT NULL,
  `feedback` text DEFAULT NULL,
  `graded_at` datetime DEFAULT NULL,
  `graded_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_assignment_submission` (`assignment_id`, `student_id`),
  KEY `idx_assignment_submissions_student` (`student_id`),
  KEY `idx_assignment_submissions_grader` (`graded_by`),
  CONSTRAINT `fk_assignment_submissions_assignment` FOREIGN KEY (`assignment_id`) REFERENCES `course_assignments` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_assignment_submissions_student` FOREIGN KEY (`student_id`) REFERENCES `students` (`student_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_assignment_submissions_grader` FOREIGN KEY (`graded_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `course_materials` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `teacher_course_id` int(11) NOT NULL,
  `title` varchar(180) NOT NULL,
  `description` text DEFAULT NULL,
  `week_no` tinyint(3) unsigned DEFAULT NULL,
  `material_type` enum('Notes','Slides','Resource','Video','Other') NOT NULL DEFAULT 'Notes',
  `file_path` varchar(500) DEFAULT NULL,
  `file_name` varchar(255) DEFAULT NULL,
  `mime_type` varchar(100) DEFAULT NULL,
  `file_size` bigint(20) unsigned DEFAULT NULL,
  `link_url` varchar(500) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `deleted_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_course_materials_offering` (`teacher_course_id`, `deleted_at`),
  KEY `idx_course_materials_creator` (`created_by`),
  CONSTRAINT `fk_course_materials_offering` FOREIGN KEY (`teacher_course_id`) REFERENCES `teacher_courses` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_course_materials_creator` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `course_announcements` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `teacher_course_id` int(11) NOT NULL,
  `title` varchar(180) NOT NULL,
  `body` text NOT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `deleted_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_course_announcements_offering` (`teacher_course_id`, `deleted_at`),
  KEY `idx_course_announcements_creator` (`created_by`),
  CONSTRAINT `fk_course_announcements_offering` FOREIGN KEY (`teacher_course_id`) REFERENCES `teacher_courses` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_course_announcements_creator` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Answers carry no student. course_evaluation_receipts records only that a student has answered
-- for an offering, so a student answers once and nobody can join an answer to its author.
CREATE TABLE IF NOT EXISTS `course_evaluations` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `teacher_course_id` int(11) NOT NULL,
  `rating_clarity` tinyint(3) unsigned NOT NULL,
  `rating_preparation` tinyint(3) unsigned NOT NULL,
  `rating_engagement` tinyint(3) unsigned NOT NULL,
  `rating_fairness` tinyint(3) unsigned NOT NULL,
  `rating_overall` tinyint(3) unsigned NOT NULL,
  `comments` text DEFAULT NULL,
  `submitted_on` date NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_course_evaluations_offering` (`teacher_course_id`),
  CONSTRAINT `fk_course_evaluations_offering` FOREIGN KEY (`teacher_course_id`) REFERENCES `teacher_courses` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `chk_course_evaluations_range` CHECK (
    `rating_clarity` BETWEEN 1 AND 5 AND `rating_preparation` BETWEEN 1 AND 5 AND
    `rating_engagement` BETWEEN 1 AND 5 AND `rating_fairness` BETWEEN 1 AND 5 AND `rating_overall` BETWEEN 1 AND 5
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `course_evaluation_receipts` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `teacher_course_id` int(11) NOT NULL,
  `student_id` varchar(20) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_course_evaluation_receipt` (`teacher_course_id`, `student_id`),
  KEY `idx_course_evaluation_receipts_student` (`student_id`),
  CONSTRAINT `fk_course_evaluation_receipts_offering` FOREIGN KEY (`teacher_course_id`) REFERENCES `teacher_courses` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_course_evaluation_receipts_student` FOREIGN KEY (`student_id`) REFERENCES `students` (`student_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `admit_card_overrides` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `examination_id` int(11) NOT NULL,
  `student_id` varchar(20) NOT NULL,
  `reason` varchar(255) NOT NULL,
  `granted_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_admit_card_override` (`examination_id`, `student_id`),
  KEY `idx_admit_card_overrides_student` (`student_id`),
  KEY `idx_admit_card_overrides_granter` (`granted_by`),
  CONSTRAINT `fk_admit_card_overrides_exam` FOREIGN KEY (`examination_id`) REFERENCES `examinations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_admit_card_overrides_student` FOREIGN KEY (`student_id`) REFERENCES `students` (`student_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_admit_card_overrides_granter` FOREIGN KEY (`granted_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT IGNORE INTO `system_settings` (`setting_key`, `setting_value`, `setting_type`, `setting_group`, `description`, `is_public`)
VALUES
  ('attendance.minimum_percentage', '75', 'number', 'attendance', 'Minimum attendance (percent) for an examination admit card and the low-attendance warning', 1),
  ('evaluation.open', '1', 'boolean', 'evaluation', 'Students may submit the anonymous course evaluation', 1);
