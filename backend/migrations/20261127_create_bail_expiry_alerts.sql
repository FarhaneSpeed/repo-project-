CREATE TABLE bail_expiry_alerts (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    bail_id INT NOT NULL,
    date_fin DATE NOT NULL,
    message_id INT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_bail_expiry_alerts_bail_date (bail_id, date_fin)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
