CREATE TABLE IF NOT EXISTS weekly_checkin_settings (
  relation_id CHAR(36) PRIMARY KEY,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  notified_week DATE NULL,
  FOREIGN KEY (relation_id) REFERENCES trainer_athletes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS weekly_checkin_answers (
  relation_id CHAR(36) NOT NULL,
  week_start DATE NOT NULL,
  effort ENUM('light','balanced','hard') NOT NULL,
  note VARCHAR(1000) NOT NULL DEFAULT '',
  PRIMARY KEY (relation_id, week_start),
  FOREIGN KEY (relation_id) REFERENCES weekly_checkin_settings(relation_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
