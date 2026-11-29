-- Migration 022: Fee invoice status, so invoices can be cancelled instead of deleted.
-- Additive and idempotent. Existing invoices become 'Active'. No rows are deleted
-- and no payment history is touched.

ALTER TABLE fee_invoices
    ADD COLUMN IF NOT EXISTS status ENUM('Active','Cancelled') NOT NULL DEFAULT 'Active' AFTER notes,
    ADD COLUMN IF NOT EXISTS cancelled_at DATETIME NULL AFTER status,
    ADD COLUMN IF NOT EXISTS cancel_reason VARCHAR(255) NULL AFTER cancelled_at;