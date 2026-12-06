ALTER TABLE entites
    ADD COLUMN archived_at DATETIME NULL,
    ADD INDEX idx_entites_archived_at (archived_at);
