CREATE TABLE IF NOT EXISTS exercise_history_links (
  athlete_id CHAR(36) NOT NULL,
  legacy_key VARBINARY(800) NOT NULL,
  exercise_id CHAR(36) NOT NULL,
  PRIMARY KEY (athlete_id, legacy_key),
  CONSTRAINT fk_history_link_athlete FOREIGN KEY (athlete_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_history_link_exercise FOREIGN KEY (exercise_id) REFERENCES exercises(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
