-- Migration 038: the administrator sets a student's current semester.
-- When students.current_semester_id is set, the student sees and registers for that semester only;
-- when it is empty the semester follows the student's results (first semester not completed).
-- Additive and idempotent: one nullable column with its key; no existing row is changed.

ALTER TABLE `students`
  ADD COLUMN IF NOT EXISTS `current_semester_id` int(11) DEFAULT NULL AFTER `section_name`,
  ADD INDEX IF NOT EXISTS `idx_students_current_semester` (`current_semester_id`);

ALTER TABLE `students`
  ADD CONSTRAINT `fk_students_current_semester` FOREIGN KEY IF NOT EXISTS (`current_semester_id`) REFERENCES `semesters` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
