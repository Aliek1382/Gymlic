CREATE TABLE IF NOT EXISTS club_class_sessions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  club_id CHAR(36) NOT NULL,
  title VARCHAR(100) NOT NULL,
  class_date DATE NOT NULL,
  starts_at TIME NOT NULL,
  cancelled_at DATETIME NULL,
  KEY idx_club_classes_day (club_id, class_date, starts_at),
  CONSTRAINT fk_club_classes_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS club_class_participants (
  session_id CHAR(36) NOT NULL,
  member_id CHAR(36) NOT NULL,
  PRIMARY KEY (session_id, member_id),
  CONSTRAINT fk_class_participant_session FOREIGN KEY (session_id) REFERENCES club_class_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_class_participant_member FOREIGN KEY (member_id) REFERENCES profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE class_attendance_logs
  ADD COLUMN class_session_id CHAR(36) NULL,
  ADD UNIQUE KEY uq_class_attendance_session_member (class_session_id, member_id),
  ADD CONSTRAINT fk_attendance_class_session FOREIGN KEY (class_session_id) REFERENCES club_class_sessions(id) ON DELETE CASCADE;
