ALTER TABLE workout_assignments
  ADD COLUMN schedule_mode ENUM('weekly','four_week') NULL;

ALTER TABLE workout_assignments
  ADD COLUMN starts_on DATE NULL;

ALTER TABLE workout_assignments
  ADD COLUMN release_mode ENUM('all','weekly','daily') NOT NULL DEFAULT 'all';
