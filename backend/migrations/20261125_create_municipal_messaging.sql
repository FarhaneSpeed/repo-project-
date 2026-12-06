CREATE TABLE municipal_messages (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    sender_id INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    message_type ENUM('MESSAGE', 'RAPPEL', 'DOCUMENT') NOT NULL DEFAULT 'MESSAGE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_municipal_messages_sender_created (sender_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE municipal_message_recipients (
    message_id INT UNSIGNED NOT NULL,
    recipient_id INT NOT NULL,
    read_at DATETIME NULL,
    PRIMARY KEY (message_id, recipient_id),
    INDEX idx_municipal_message_recipients_recipient (recipient_id, message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE municipal_message_attachments (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    message_id INT UNSIGNED NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(127) NOT NULL,
    size_bytes BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_municipal_message_attachments_message (message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
