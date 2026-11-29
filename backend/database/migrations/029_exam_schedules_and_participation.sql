-- Migration 029: examination schedule and participation (Phase 8).
-- exam_schedules: the date, time, room and section of one examination course. A row with
--   section_id NULL schedules the course for all its students; the application keeps either
--   one such row or one row per section.
-- exam_participations: whether an eligible student sat the examination of a course.
-- Additive and idempotent: two new tables, no existing table or row is changed.

CREATE TABLE IF NOT EXISTS `exam_schedules` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `exam_course_id` bigint(20) NOT NULL,
  `section_id` int(11) DEFAULT NULL,
  `exam_date` date NOT NULL,
  `start_time` time NOT NULL,
  `end_time` time NOT NULL,
  `room_id` int(11) DEFAULT NULL,
  `notes` varchar(255) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_exam_schedules_course` (`exam_course_id`),
  KEY `idx_exam_schedules_section` (`section_id`),
  KEY `idx_exam_schedules_room_date` (`room_id`, `exam_date`),
  KEY `idx_exam_schedules_creator` (`created_by`),
  CONSTRAINT `fk_exam_schedules_course` FOREIGN KEY (`exam_course_id`) REFERENCES `exam_courses` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_exam_schedules_section` FOREIGN KEY (`section_id`) REFERENCES `sections` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_exam_schedules_room` FOREIGN KEY (`room_id`) REFERENCES `rooms` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_exam_schedules_creator` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `exam_participations` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `exam_course_id` bigint(20) NOT NULL,
  `student_id` varchar(50) NOT NULL,
  `status` enum('Present','Absent','Exempted') NOT NULL,
  `remarks` varchar(255) DEFAULT NULL,
  `recorded_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_exam_participation` (`exam_course_id`, `student_id`),
  KEY `idx_exam_participations_student` (`student_id`),
  KEY `idx_exam_participations_recorder` (`recorded_by`),
  CONSTRAINT `fk_exam_participations_course` FOREIGN KEY (`exam_course_id`) REFERENCES `exam_courses` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_exam_participations_recorder` FOREIGN KEY (`recorded_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
