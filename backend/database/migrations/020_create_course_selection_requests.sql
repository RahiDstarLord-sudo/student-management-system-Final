-- Create student course selection request workflow tables.
-- Matches the verified existing Live MariaDB schema.
-- IF NOT EXISTS preserves existing records and table definitions.

CREATE TABLE IF NOT EXISTS course_selection_requests (
  id BIGINT(20) NOT NULL AUTO_INCREMENT,
  student_id VARCHAR(20) NOT NULL,
  academic_year_id INT(11) NOT NULL,
  semester_id INT(11) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Pending',
  remarks TEXT DEFAULT NULL,
  reviewed_by INT(11) DEFAULT NULL,
  reviewed_at DATETIME DEFAULT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_csr_student (student_id),
  KEY idx_csr_status (status),
  KEY idx_csr_year_semester (academic_year_id, semester_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS course_selection_request_items (
  id BIGINT(20) NOT NULL AUTO_INCREMENT,
  request_id BIGINT(20) NOT NULL,
  course_id INT(11) NOT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY unique_request_course (request_id, course_id),
  KEY idx_csri_course (course_id),
  CONSTRAINT fk_csri_request
    FOREIGN KEY (request_id)
    REFERENCES course_selection_requests (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
