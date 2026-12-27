CREATE TABLE IF NOT EXISTS avis_echeance (
    id INT AUTO_INCREMENT PRIMARY KEY,
    numero VARCHAR(40) NULL UNIQUE,
    bail_id INT NOT NULL,
    commercant_id INT NOT NULL,
    type_facture ENUM('LOYER', 'CHARGES', 'TAXE_OCCUPATION') NOT NULL,
    libelle VARCHAR(200) NOT NULL,
    montant DECIMAL(12, 0) NOT NULL,
    periode_debut DATE NOT NULL,
    periode_fin DATE NOT NULL,
    date_limite DATE NOT NULL,
    statut ENUM('EN_ATTENTE', 'PAYE') NOT NULL DEFAULT 'EN_ATTENTE',
    quittance_pdf_path VARCHAR(255) NULL,
    rappel_envoye_le DATETIME NULL,
    emis_par INT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_avis_echeance_bail FOREIGN KEY (bail_id) REFERENCES baux(id) ON DELETE RESTRICT,
    CONSTRAINT fk_avis_echeance_commercant FOREIGN KEY (commercant_id) REFERENCES entites(id) ON DELETE RESTRICT,
    CONSTRAINT fk_avis_echeance_emis_par FOREIGN KEY (emis_par) REFERENCES entites(id) ON DELETE RESTRICT,
    UNIQUE KEY uq_avis_echeance_bail_type_periode (bail_id, type_facture, periode_debut, periode_fin),
    INDEX idx_avis_echeance_commercant (commercant_id, created_at),
    INDEX idx_avis_echeance_date_limite (statut, date_limite, rappel_envoye_le)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS paiements_en_ligne (
    id INT AUTO_INCREMENT PRIMARY KEY,
    facture_id INT NOT NULL,
    stripe_session_id VARCHAR(190) NULL UNIQUE,
    stripe_payment_intent_id VARCHAR(190) NULL UNIQUE,
    montant DECIMAL(12, 0) NOT NULL,
    devise CHAR(3) NOT NULL DEFAULT 'XAF',
    statut ENUM('EN_ATTENTE', 'PAYE', 'ECHEC') NOT NULL DEFAULT 'EN_ATTENTE',
    paye_le DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_paiements_en_ligne_avis FOREIGN KEY (facture_id) REFERENCES avis_echeance(id) ON DELETE RESTRICT,
    UNIQUE KEY uq_paiements_en_ligne_avis (facture_id)
) ENGINE=InnoDB;
