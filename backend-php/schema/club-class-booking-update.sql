CREATE TABLE IF NOT EXISTS club_class_booking_options (
  session_id CHAR(36) NOT NULL PRIMARY KEY,
  capacity SMALLINT UNSIGNED NOT NULL,
  CONSTRAINT fk_ccbo_session FOREIGN KEY (session_id) REFERENCES club_class_sessions(id) ON DELETE CASCADE,
  CONSTRAINT chk_ccbo_capacity CHECK (capacity BETWEEN 1 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
