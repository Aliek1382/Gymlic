CREATE TABLE IF NOT EXISTS club_expenses (
  id CHAR(36) NOT NULL PRIMARY KEY,
  club_id CHAR(36) NOT NULL,
  title VARCHAR(150) NOT NULL,
  category ENUM('rent','payroll','utilities','equipment','other') NOT NULL,
  amount_toman BIGINT UNSIGNED NOT NULL,
  occurred_at DATE NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_club_expenses_date (club_id, occurred_at, created_at),
  CONSTRAINT fk_club_expense_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  CONSTRAINT chk_club_expense_amount CHECK (amount_toman > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
