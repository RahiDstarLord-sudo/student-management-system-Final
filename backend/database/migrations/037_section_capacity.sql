-- Migration 037: seats per section for automatic section allocation.
-- When the administrator approves a course registration the student is placed in the first
-- section of that semester with a free seat; when every section is full the next section
-- (A, B, C ...) is opened with this many seats. A section's own capacity, when set, wins.
-- Additive and idempotent: one settings row.

INSERT IGNORE INTO `system_settings` (`setting_key`, `setting_value`, `setting_type`, `setting_group`, `description`, `is_public`)
VALUES ('registration.section_capacity', '40', 'number', 'registration', 'Seats in a new section opened automatically when the others are full', 1);
