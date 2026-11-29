-- The system has exactly three roles: admin, teacher and student. Migration 023 removed the
-- superadmin role row; this narrows users.role to match. A read-only precheck confirmed on
-- 2026-11-29 that no user holds any other role, so no row changes.
ALTER TABLE `users` MODIFY COLUMN `role` ENUM('admin','student','teacher') NOT NULL;