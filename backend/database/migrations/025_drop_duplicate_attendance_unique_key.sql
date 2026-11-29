-- attendance_records had two identical unique keys on (attendance_session_id, student_id):
-- unique_student_session and unique_attendance_session_student. backend/server.js checks for
-- unique_student_session at startup and re-adds it if missing, so that one stays and the
-- duplicate is dropped. Duplicate attendance rows are still rejected.
ALTER TABLE `attendance_records` DROP INDEX IF EXISTS `unique_attendance_session_student`;