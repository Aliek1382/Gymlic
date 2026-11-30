CREATE TABLE IF NOT EXISTS learning_articles (
  id CHAR(36) NOT NULL PRIMARY KEY,
  title VARCHAR(150) NOT NULL,
  summary VARCHAR(300) NOT NULL DEFAULT '',
  category ENUM('training','nutrition','video','tips') NOT NULL,
  audiences TINYINT UNSIGNED NOT NULL DEFAULT 7,
  document JSON NOT NULL,
  cover_id CHAR(36) NULL,
  cover_alt VARCHAR(250) NOT NULL DEFAULT '',
  wordpress_url VARCHAR(1000) NULL,
  seo JSON NOT NULL,
  featured TINYINT(1) NOT NULL DEFAULT 0,
  published_at DATETIME NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  KEY idx_learning_feed (published_at, category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS learning_assets (
  id CHAR(36) NOT NULL PRIMARY KEY,
  article_id CHAR(36) NOT NULL,
  filename VARCHAR(150) NOT NULL,
  image_data MEDIUMBLOB NOT NULL,
  KEY idx_learning_assets_article (article_id),
  CONSTRAINT fk_learning_assets_article FOREIGN KEY (article_id) REFERENCES learning_articles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
