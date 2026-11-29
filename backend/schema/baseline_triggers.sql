-- Triggers (DEFINER removed) captured from the live Greenfield database on 2026-11-29 (migrations 001-024 applied).
-- Loaded by `node scripts/migrate.js fresh-install`. Each statement starts after a '-- @@statement' line.
-- @@statement
DROP TRIGGER IF EXISTS `trg_teacher_courses_normalize_insert`

-- @@statement
CREATE TRIGGER trg_teacher_courses_normalize_insert
BEFORE INSERT ON teacher_courses
FOR EACH ROW
SET
    NEW.normalized_academic_year_id = COALESCE(NEW.academic_year_id, 0),
    NEW.normalized_semester_id = COALESCE(NEW.semester_id, 0),
    NEW.normalized_section = COALESCE(NULLIF(TRIM(NEW.section), ''), '')

-- @@statement
DROP TRIGGER IF EXISTS `trg_teacher_courses_normalize_update`

-- @@statement
CREATE TRIGGER trg_teacher_courses_normalize_update
BEFORE UPDATE ON teacher_courses
FOR EACH ROW
SET
    NEW.normalized_academic_year_id = COALESCE(NEW.academic_year_id, 0),
    NEW.normalized_semester_id = COALESCE(NEW.semester_id, 0),
    NEW.normalized_section = COALESCE(NULLIF(TRIM(NEW.section), ''), '')
