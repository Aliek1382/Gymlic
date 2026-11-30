CREATE TABLE IF NOT EXISTS progress_goals (
  id CHAR(36) NOT NULL PRIMARY KEY,
  athlete_id CHAR(36) NOT NULL,
  metric ENUM('weight','waist','chest','performance') NOT NULL,
  exercise_key VARCHAR(200) NULL,
  exercise_name VARCHAR(200) NULL,
  reps SMALLINT UNSIGNED NULL,
  baseline DECIMAL(7,2) NULL,
  baseline_measurement_id CHAR(36) NULL,
  target DECIMAL(7,2) NOT NULL,
  due_on DATE NULL,
  started_on DATE NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_progress_goals_athlete (athlete_id, created_at),
  CONSTRAINT fk_progress_goals_athlete FOREIGN KEY (athlete_id) REFERENCES profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
