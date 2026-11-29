CREATE TABLE IF NOT EXISTS nutrition_meal_logs (
  assignment_id CHAR(36) NOT NULL,
  meal_key VARCHAR(64) NOT NULL,
  logged_on DATE NOT NULL,
  result ENUM('followed','changed','skipped') NOT NULL,
  note VARCHAR(500) NOT NULL DEFAULT '',
  PRIMARY KEY (assignment_id, logged_on, meal_key),
  FOREIGN KEY (assignment_id) REFERENCES nutrition_assignments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS nutrition_meal_reminders (
  assignment_id CHAR(36) NOT NULL,
  meal_key VARCHAR(64) NOT NULL,
  remind_at TIME NULL,
  last_sent_on DATE NULL,
  PRIMARY KEY (assignment_id, meal_key),
  FOREIGN KEY (assignment_id) REFERENCES nutrition_assignments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
