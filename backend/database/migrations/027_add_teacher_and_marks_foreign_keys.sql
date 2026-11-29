-- The last four foreign keys from the schema review, confirmed from the code on 2026-11-29.
-- The login token carries teacherId = teachers.id (authController), requireTeacher sets
-- req.teacher.id from it (authMiddleware), and the leave, profile request and timetable code
-- store that id. Every marks controller stores req.user.id in exam_results.entered_by.
-- A read-only scan found no orphan rows.
ALTER TABLE `exam_results`
  ADD CONSTRAINT `fk_exam_results_entered_by` FOREIGN KEY IF NOT EXISTS (`entered_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `leave_requests`
  ADD CONSTRAINT `fk_leave_requests_teacher` FOREIGN KEY IF NOT EXISTS (`teacher_id`) REFERENCES `teachers` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `teacher_profile_requests`
  ADD CONSTRAINT `fk_tpr_teacher` FOREIGN KEY IF NOT EXISTS (`teacher_id`) REFERENCES `teachers` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `timetable_entries`
  ADD CONSTRAINT `fk_timetable_entry_teacher` FOREIGN KEY IF NOT EXISTS (`teacher_id`) REFERENCES `teachers` (`id`) ON UPDATE CASCADE;