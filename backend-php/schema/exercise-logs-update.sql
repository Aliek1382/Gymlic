CREATE TABLE exercise_logs (
  athlete_id CHAR(36) NOT NULL,
  assignment_id CHAR(36) NOT NULL,
  performed_on DATE NOT NULL,
  slot_key VARCHAR(255) NOT NULL,
  exercise_key VARCHAR(200) NOT NULL,
  exercise_name VARCHAR(200) NOT NULL,
  actual_sets JSON NOT NULL,
  PRIMARY KEY (athlete_id, performed_on, assignment_id, slot_key),
  FOREIGN KEY (athlete_id) REFERENCES profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (assignment_id) REFERENCES workout_assignments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
