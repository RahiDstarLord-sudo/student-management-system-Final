-- Foreign keys that were missing. A read-only scan of the live database found no orphan rows
-- for any of them on 2026-11-29. Owner columns cascade on delete; reviewer columns become NULL;
-- reference data (courses, semesters, academic years) cannot be deleted while still referenced.
-- users.student_id becomes NULL when the student is deleted, so deleting a student is never
-- blocked by the user's notifications.
ALTER TABLE `messages`
  ADD CONSTRAINT `fk_messages_sender` FOREIGN KEY IF NOT EXISTS (`sender_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_messages_recipient` FOREIGN KEY IF NOT EXISTS (`recipient_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `course_selection_requests`
  ADD CONSTRAINT `fk_csr_student` FOREIGN KEY IF NOT EXISTS (`student_id`) REFERENCES `students` (`student_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_csr_academic_year` FOREIGN KEY IF NOT EXISTS (`academic_year_id`) REFERENCES `academic_years` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_csr_semester` FOREIGN KEY IF NOT EXISTS (`semester_id`) REFERENCES `semesters` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_csr_reviewer` FOREIGN KEY IF NOT EXISTS (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `course_selection_request_items`
  ADD CONSTRAINT `fk_csri_course` FOREIGN KEY IF NOT EXISTS (`course_id`) REFERENCES `courses` (`id`) ON UPDATE CASCADE;

ALTER TABLE `teacher_profile_requests`
  ADD CONSTRAINT `fk_tpr_reviewer` FOREIGN KEY IF NOT EXISTS (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `exam_results`
  ADD CONSTRAINT `fk_exam_results_student` FOREIGN KEY IF NOT EXISTS (`student_id`) REFERENCES `students` (`student_id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `users`
  ADD CONSTRAINT `fk_users_student` FOREIGN KEY IF NOT EXISTS (`student_id`) REFERENCES `students` (`student_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `leave_requests`
  ADD CONSTRAINT `fk_leave_requests_student` FOREIGN KEY IF NOT EXISTS (`student_id`) REFERENCES `students` (`student_id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `timetable_entries`
  ADD CONSTRAINT `fk_timetable_entry_course` FOREIGN KEY IF NOT EXISTS (`course_id`) REFERENCES `courses` (`id`) ON UPDATE CASCADE;