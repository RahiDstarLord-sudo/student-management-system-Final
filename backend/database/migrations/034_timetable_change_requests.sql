-- Migration 034: teacher requests to move a class (Phase 6, timetable reschedule requests).
-- timetable_change_requests was created by migration 018 (requested day, times and room, reason,
-- status, reviewer) but never used. A teacher now asks to move one class of a published timetable
-- to another day, time or room; the administrator approves (the class moves after the usual
-- timetable checks) or rejects with a note. This migration adds what the workflow keeps:
-- the timetable version, the teacher, and the class's day, times and room before the change.
-- Additive and idempotent: seven nullable columns with keys; no existing row is changed.

ALTER TABLE `timetable_change_requests`
  ADD COLUMN IF NOT EXISTS `version_id` bigint(20) DEFAULT NULL AFTER `timetable_entry_id`,
  ADD COLUMN IF NOT EXISTS `teacher_id` int(11) DEFAULT NULL AFTER `requested_by`,
  ADD COLUMN IF NOT EXISTS `current_day` enum('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday') DEFAULT NULL AFTER `teacher_id`,
  ADD COLUMN IF NOT EXISTS `current_start_time` time DEFAULT NULL AFTER `current_day`,
  ADD COLUMN IF NOT EXISTS `current_end_time` time DEFAULT NULL AFTER `current_start_time`,
  ADD COLUMN IF NOT EXISTS `current_room_id` int(11) DEFAULT NULL AFTER `current_end_time`,
  ADD COLUMN IF NOT EXISTS `current_room` varchar(60) DEFAULT NULL AFTER `current_room_id`,
  ADD INDEX IF NOT EXISTS `idx_change_request_version` (`version_id`),
  ADD INDEX IF NOT EXISTS `idx_change_request_teacher` (`teacher_id`, `status`),
  ADD INDEX IF NOT EXISTS `idx_change_request_current_room` (`current_room_id`);

ALTER TABLE `timetable_change_requests`
  ADD CONSTRAINT `fk_change_request_version` FOREIGN KEY IF NOT EXISTS (`version_id`) REFERENCES `timetable_versions` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_change_request_teacher` FOREIGN KEY IF NOT EXISTS (`teacher_id`) REFERENCES `teachers` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_change_request_current_room` FOREIGN KEY IF NOT EXISTS (`current_room_id`) REFERENCES `rooms` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
