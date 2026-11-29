-- Migration 030: result approval for each examination course (Phase 9).
-- A course's results move Draft (no row) -> Submitted -> Approved, or back to Returned with a
-- note. Results of an examination are published only when every course is Approved.
-- Additive and idempotent: one new table, no existing table or row is changed.

CREATE TABLE IF NOT EXISTS `exam_result_approvals` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `exam_course_id` bigint(20) NOT NULL,
  `status` enum('Submitted','Approved','Returned') NOT NULL,
  `submitted_by` int(11) DEFAULT NULL,
  `submitted_at` datetime DEFAULT NULL,
  `reviewed_by` int(11) DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `review_note` varchar(500) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_exam_result_approval_course` (`exam_course_id`),
  KEY `idx_exam_result_approvals_submitter` (`submitted_by`),
  KEY `idx_exam_result_approvals_reviewer` (`reviewed_by`),
  CONSTRAINT `fk_exam_result_approvals_course` FOREIGN KEY (`exam_course_id`) REFERENCES `exam_courses` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_exam_result_approvals_submitter` FOREIGN KEY (`submitted_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_exam_result_approvals_reviewer` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
