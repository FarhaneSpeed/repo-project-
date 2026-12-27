ALTER TABLE demandes_locaux
    ADD COLUMN complement_requested_at DATETIME NULL,
    ADD COLUMN complement_requested_by INT NULL,
    ADD COLUMN complement_request_note TEXT NULL,
    ADD COLUMN complement_submitted_at DATETIME NULL,
    ADD CONSTRAINT fk_demandes_complement_agent
        FOREIGN KEY (complement_requested_by) REFERENCES entites(id) ON DELETE SET NULL;

ALTER TABLE locaux_municipaux
    MODIFY COLUMN statut VARCHAR(30) NULL DEFAULT 'DISPONIBLE';

ALTER TABLE locaux_municipaux
    ADD COLUMN description TEXT NULL,
    ADD COLUMN photos_json LONGTEXT NULL;

CREATE TABLE avis_instruction (
    id INT AUTO_INCREMENT PRIMARY KEY,
    demande_local_id INT NOT NULL,
    agent_id INT NOT NULL,
    avis ENUM('FAVORABLE', 'DEFAVORABLE', 'AVEC_RESERVE') NOT NULL,
    motif TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_avis_instruction_demande
        FOREIGN KEY (demande_local_id) REFERENCES demandes_locaux(id) ON DELETE CASCADE,
    CONSTRAINT fk_avis_instruction_agent
        FOREIGN KEY (agent_id) REFERENCES entites(id) ON DELETE RESTRICT,
    INDEX idx_avis_instruction_demande (demande_local_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE demande_notes_internes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    demande_local_id INT NOT NULL,
    agent_id INT NOT NULL,
    note TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_demande_notes_demande
        FOREIGN KEY (demande_local_id) REFERENCES demandes_locaux(id) ON DELETE CASCADE,
    CONSTRAINT fk_demande_notes_agent
        FOREIGN KEY (agent_id) REFERENCES entites(id) ON DELETE RESTRICT,
    INDEX idx_demande_notes_demande (demande_local_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE agent_etats_lieux (
    id INT AUTO_INCREMENT PRIMARY KEY,
    local_id INT NOT NULL,
    bail_id INT NULL,
    agent_id INT NOT NULL,
    type ENUM('ENTREE', 'SORTIE') NOT NULL,
    commentaires TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_agent_etat_local
        FOREIGN KEY (local_id) REFERENCES locaux_municipaux(id) ON DELETE RESTRICT,
    CONSTRAINT fk_agent_etat_bail
        FOREIGN KEY (bail_id) REFERENCES baux(id) ON DELETE SET NULL,
    CONSTRAINT fk_agent_etat_agent
        FOREIGN KEY (agent_id) REFERENCES entites(id) ON DELETE RESTRICT,
    INDEX idx_agent_etat_local (local_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE agent_case_documents (
    id INT AUTO_INCREMENT PRIMARY KEY,
    demande_local_id INT NULL,
    bail_id INT NULL,
    local_id INT NULL,
    etat_lieux_id INT NULL,
    uploaded_by INT NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    size_bytes BIGINT UNSIGNED NOT NULL,
    verification_status ENUM('A_VERIFIER', 'CONFORME', 'A_COMPLETER') NOT NULL DEFAULT 'A_VERIFIER',
    verification_note TEXT NULL,
    verified_by INT NULL,
    verified_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_agent_doc_demande
        FOREIGN KEY (demande_local_id) REFERENCES demandes_locaux(id) ON DELETE CASCADE,
    CONSTRAINT fk_agent_doc_bail
        FOREIGN KEY (bail_id) REFERENCES baux(id) ON DELETE CASCADE,
    CONSTRAINT fk_agent_doc_local
        FOREIGN KEY (local_id) REFERENCES locaux_municipaux(id) ON DELETE CASCADE,
    CONSTRAINT fk_agent_doc_etat
        FOREIGN KEY (etat_lieux_id) REFERENCES agent_etats_lieux(id) ON DELETE CASCADE,
    CONSTRAINT fk_agent_doc_uploader
        FOREIGN KEY (uploaded_by) REFERENCES entites(id) ON DELETE RESTRICT,
    CONSTRAINT fk_agent_doc_verifier
        FOREIGN KEY (verified_by) REFERENCES entites(id) ON DELETE SET NULL,
    INDEX idx_agent_doc_demande (demande_local_id),
    INDEX idx_agent_doc_bail (bail_id),
    INDEX idx_agent_doc_local (local_id)
) ENGINE=InnoDB;

CREATE TABLE agent_signalements_locaux (
    id INT AUTO_INCREMENT PRIMARY KEY,
    local_id INT NOT NULL,
    agent_id INT NOT NULL,
    type ENUM('OCCUPE_SANS_BAIL', 'USAGE_NON_CONFORME', 'DEGRADATION', 'AUTRE') NOT NULL,
    description TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_agent_signalement_local
        FOREIGN KEY (local_id) REFERENCES locaux_municipaux(id) ON DELETE RESTRICT,
    CONSTRAINT fk_agent_signalement_agent
        FOREIGN KEY (agent_id) REFERENCES entites(id) ON DELETE RESTRICT,
    INDEX idx_agent_signalement_local (local_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE agent_propositions_resiliation (
    id INT AUTO_INCREMENT PRIMARY KEY,
    bail_id INT NOT NULL,
    agent_id INT NOT NULL,
    motif TEXT NOT NULL,
    statut ENUM('EN_ATTENTE', 'APPROUVEE', 'REFUSEE') NOT NULL DEFAULT 'EN_ATTENTE',
    decision_motif TEXT NULL,
    decided_by INT NULL,
    decided_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_agent_resiliation_bail
        FOREIGN KEY (bail_id) REFERENCES baux(id) ON DELETE RESTRICT,
    CONSTRAINT fk_agent_resiliation_agent
        FOREIGN KEY (agent_id) REFERENCES entites(id) ON DELETE RESTRICT,
    CONSTRAINT fk_agent_resiliation_decider
        FOREIGN KEY (decided_by) REFERENCES entites(id) ON DELETE SET NULL,
    INDEX idx_agent_resiliation_statut (statut, created_at)
) ENGINE=InnoDB;

CREATE TABLE agent_propositions_locaux (
    id INT AUTO_INCREMENT PRIMARY KEY,
    local_id INT NOT NULL,
    agent_id INT NOT NULL,
    changements LONGTEXT NOT NULL,
    statut ENUM('EN_ATTENTE', 'APPROUVEE', 'REFUSEE') NOT NULL DEFAULT 'EN_ATTENTE',
    decision_motif TEXT NULL,
    decided_by INT NULL,
    decided_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_agent_proposition_local
        FOREIGN KEY (local_id) REFERENCES locaux_municipaux(id) ON DELETE RESTRICT,
    CONSTRAINT fk_agent_proposition_agent
        FOREIGN KEY (agent_id) REFERENCES entites(id) ON DELETE RESTRICT,
    CONSTRAINT fk_agent_proposition_decider
        FOREIGN KEY (decided_by) REFERENCES entites(id) ON DELETE SET NULL,
    INDEX idx_agent_proposition_statut (statut, created_at)
) ENGINE=InnoDB;

ALTER TABLE agent_case_documents
    ADD COLUMN local_proposition_id INT NULL,
    ADD CONSTRAINT fk_agent_doc_local_proposition
        FOREIGN KEY (local_proposition_id) REFERENCES agent_propositions_locaux(id) ON DELETE CASCADE,
    ADD INDEX idx_agent_doc_local_proposition (local_proposition_id);

CREATE TABLE agent_notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    recipient_id INT NOT NULL,
    sender_id INT NOT NULL,
    arrondissement_id INT NOT NULL,
    related_type VARCHAR(40) NULL,
    related_id INT NULL,
    title VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    read_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_agent_notification_recipient
        FOREIGN KEY (recipient_id) REFERENCES entites(id) ON DELETE CASCADE,
    CONSTRAINT fk_agent_notification_sender
        FOREIGN KEY (sender_id) REFERENCES entites(id) ON DELETE RESTRICT,
    CONSTRAINT fk_agent_notification_arrondissement
        FOREIGN KEY (arrondissement_id) REFERENCES arrondissements(id) ON DELETE RESTRICT,
    INDEX idx_agent_notification_recipient (recipient_id, read_at, created_at)
) ENGINE=InnoDB;

CREATE TABLE municipal_agent_audit_log (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    agent_id INT NOT NULL,
    arrondissement_id INT NOT NULL,
    action VARCHAR(80) NOT NULL,
    entity_type VARCHAR(40) NOT NULL,
    entity_id INT NOT NULL,
    before_data LONGTEXT NULL,
    after_data LONGTEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_agent_audit_agent
        FOREIGN KEY (agent_id) REFERENCES entites(id) ON DELETE RESTRICT,
    CONSTRAINT fk_agent_audit_arrondissement
        FOREIGN KEY (arrondissement_id) REFERENCES arrondissements(id) ON DELETE RESTRICT,
    INDEX idx_agent_audit_entity (entity_type, entity_id, created_at),
    INDEX idx_agent_audit_actor (agent_id, created_at)
) ENGINE=InnoDB;
