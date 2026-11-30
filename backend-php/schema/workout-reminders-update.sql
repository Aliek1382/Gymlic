CREATE TABLE IF NOT EXISTS workout_reminders (
  athlete_id CHAR(36) NOT NULL PRIMARY KEY,
  remind_at TIME NULL,
  manual_days JSON NOT NULL,
  last_sent_on DATE NULL,
  CONSTRAINT fk_workout_reminder_athlete FOREIGN KEY (athlete_id) REFERENCES profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
