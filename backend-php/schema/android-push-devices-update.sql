CREATE TABLE IF NOT EXISTS android_push_devices (
  device_id CHAR(36) NOT NULL PRIMARY KEY,
  session_token CHAR(64) NOT NULL,
  binding_id CHAR(36) NOT NULL,
  registration_token VARCHAR(1024) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_android_push_session (session_token),
  CONSTRAINT fk_android_push_session FOREIGN KEY (session_token) REFERENCES sessions(token) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
