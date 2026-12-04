CREATE TABLE IF NOT EXISTS coach_exercise_media (
  id CHAR(36) NOT NULL PRIMARY KEY,
  exercise_id CHAR(36) NULL,
  plan_exercise_id CHAR(36) NULL,
  assignment_id CHAR(36) NULL,
  move_name VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
  slot ENUM('image', 'video') NOT NULL,
  mime_type VARCHAR(32) NOT NULL,
  file_data MEDIUMBLOB NOT NULL,
  UNIQUE KEY uq_cem_exercise (exercise_id, slot),
  UNIQUE KEY uq_cem_plan_exercise (plan_exercise_id, slot),
  UNIQUE KEY uq_cem_text_move (assignment_id, move_name, slot),
  CONSTRAINT fk_cem_exercise FOREIGN KEY (exercise_id) REFERENCES exercises(id) ON DELETE CASCADE,
  CONSTRAINT fk_cem_plan_exercise FOREIGN KEY (plan_exercise_id) REFERENCES workout_plan_exercises(id) ON DELETE CASCADE,
  CONSTRAINT fk_cem_assignment FOREIGN KEY (assignment_id) REFERENCES workout_assignments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
