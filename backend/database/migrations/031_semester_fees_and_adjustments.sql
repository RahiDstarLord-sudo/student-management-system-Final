-- Migration 031: semester fees and authorized fee adjustments (Phase 10).
-- 1. fee_invoices gets an optional academic year and semester, so a semester fee is linked to
--    the semester it charges. Existing invoices keep NULL in both columns.
-- 2. fee_adjustments records a waiver or discount (lowers what the student owes) or a refund
--    (returns money already paid), each with its amount, reason and the administrator who
--    authorized it. Payments are never edited or deleted.
-- Additive and idempotent: two nullable columns with keys, one new table; no row is changed.

ALTER TABLE `fee_invoices`
  ADD COLUMN IF NOT EXISTS `academic_year_id` int(11) DEFAULT NULL AFTER `fee_type_id`,
  ADD COLUMN IF NOT EXISTS `semester_id` int(11) DEFAULT NULL AFTER `academic_year_id`,
  ADD INDEX IF NOT EXISTS `idx_fee_invoices_year_semester` (`academic_year_id`, `semester_id`),
  ADD INDEX IF NOT EXISTS `idx_fee_invoices_semester` (`semester_id`);

ALTER TABLE `fee_invoices`
  ADD CONSTRAINT `fk_fee_invoices_academic_year` FOREIGN KEY IF NOT EXISTS (`academic_year_id`) REFERENCES `academic_years` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_fee_invoices_semester` FOREIGN KEY IF NOT EXISTS (`semester_id`) REFERENCES `semesters` (`id`) ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS `fee_adjustments` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `fee_id` int(11) NOT NULL,
  `adjustment_type` enum('Waiver','Discount','Refund') NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `reason` varchar(500) NOT NULL,
  `adjusted_at` date NOT NULL,
  `authorized_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_fee_adjustments_fee` (`fee_id`),
  KEY `idx_fee_adjustments_authorizer` (`authorized_by`),
  CONSTRAINT `fk_fee_adjustments_fee` FOREIGN KEY (`fee_id`) REFERENCES `fee_invoices` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_fee_adjustments_authorizer` FOREIGN KEY (`authorized_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
