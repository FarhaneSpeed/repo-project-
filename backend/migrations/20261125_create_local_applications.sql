CREATE TABLE demandes_locaux (
    id INT AUTO_INCREMENT PRIMARY KEY,
    commercant_id INT NOT NULL,
    local_id INT NOT NULL,
    activite VARCHAR(150) NOT NULL,
    motivation TEXT NOT NULL,
    statut ENUM('EN_ATTENTE', 'APPROUVEE', 'REFUSEE') NOT NULL DEFAULT 'EN_ATTENTE',
    motif_decision TEXT NULL,
    decided_by INT NULL,
    decided_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_demandes_locaux_commercant
        FOREIGN KEY (commercant_id) REFERENCES entites(id) ON DELETE RESTRICT,
    CONSTRAINT fk_demandes_locaux_local
        FOREIGN KEY (local_id) REFERENCES locaux_municipaux(id) ON DELETE RESTRICT,
    CONSTRAINT fk_demandes_locaux_decided_by
        FOREIGN KEY (decided_by) REFERENCES entites(id) ON DELETE SET NULL,
    INDEX idx_demandes_locaux_statut (statut),
    INDEX idx_demandes_locaux_commercant (commercant_id)
) ENGINE=InnoDB;

ALTER TABLE baux
    ADD COLUMN demande_local_id INT NULL,
    ADD UNIQUE KEY uq_baux_demande_local (demande_local_id),
    ADD CONSTRAINT fk_baux_demande_local
        FOREIGN KEY (demande_local_id) REFERENCES demandes_locaux(id) ON DELETE RESTRICT;
