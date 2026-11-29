-- Migration 032: leave review details and cancellation history (Phase 11).
-- leave_requests gets who reviewed a request, when, and the reviewer's note, plus the time a
-- requester cancelled a pending request. A cancelled request now stays in the history with
-- status 'Cancelled' instead of being deleted.
-- Additive and idempotent: four nullable columns, two keys and one foreign key; no row is changed.

ALTER TABLE `leave_requests`
  ADD COLUMN IF NOT EXISTS `reviewed_by` int(11) DEFAULT NULL AFTER `status`,
  ADD COLUMN IF NOT EXISTS `reviewed_at` datetime DEFAULT NULL AFTER `reviewed_by`,
  ADD COLUMN IF NOT EXISTS `review_note` varchar(500) DEFAULT NULL AFTER `reviewed_at`,
  ADD COLUMN IF NOT EXISTS `cancelled_at` datetime DEFAULT NULL AFTER `review_note`,
  ADD INDEX IF NOT EXISTS `idx_leave_requests_reviewer` (`reviewed_by`),
  ADD INDEX IF NOT EXISTS `idx_leave_requests_status` (`status`);

ALTER TABLE `leave_requests`
  ADD CONSTRAINT `fk_leave_requests_reviewer` FOREIGN KEY IF NOT EXISTS (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
