CREATE TABLE progress_photos (
  athlete_id CHAR(36) NOT NULL,
  photo_kind ENUM('before', 'after') NOT NULL,
  image_data MEDIUMBLOB NOT NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (athlete_id, photo_kind),
  CONSTRAINT fk_progress_photos_athlete FOREIGN KEY (athlete_id) REFERENCES profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
