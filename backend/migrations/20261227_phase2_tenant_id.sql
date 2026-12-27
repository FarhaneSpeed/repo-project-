-- Phase 2 : commune Libreville et tenant_id sur les tables metier.
-- DEFAULT 1 est temporaire : il permet a l'application actuelle de continuer a ecrire.
CREATE TABLE communes (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(80) NOT NULL,
    nom VARCHAR(150) NOT NULL,
    pays_code CHAR(2) NOT NULL DEFAULT 'GA',
    fuseau_horaire VARCHAR(64) NOT NULL DEFAULT 'Africa/Libreville',
    devise CHAR(3) NOT NULL DEFAULT 'XAF',
    statut ENUM('ACTIVE','INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_communes_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO communes (id, slug, nom) VALUES (1, 'libreville', 'Libreville');

ALTER TABLE arrondissements
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_01 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE locaux_municipaux
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_02 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE demandes_locaux
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_03 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE baux
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_04 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE contrats_types
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_05 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE avis_instruction
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_06 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE demande_notes_internes
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_07 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE avis_echeance
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_08 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE paiements_en_ligne
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_09 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE bail_expiry_alerts
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_10 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE municipal_messages
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_11 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE municipal_message_recipients
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_12 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE municipal_message_attachments
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_13 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE agent_case_documents
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_14 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE agent_etats_lieux
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_15 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE agent_notifications
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_16 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE agent_propositions_locaux
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_17 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE agent_propositions_resiliation
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_18 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE agent_signalements_locaux
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_19 FOREIGN KEY (tenant_id) REFERENCES communes(id);
ALTER TABLE municipal_agent_audit_log
    ADD COLUMN tenant_id INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT mt_tenant_20 FOREIGN KEY (tenant_id) REFERENCES communes(id);

ALTER TABLE arrondissements ADD UNIQUE KEY uq_arr_tenant_nom (tenant_id, nom);

-- Un enregistrement ne peut pas pointer vers une autre commune.
ALTER TABLE arrondissements ADD UNIQUE KEY uq_arrondissements_tenant_id (tenant_id, id);
ALTER TABLE locaux_municipaux ADD UNIQUE KEY uq_locaux_municipaux_tenant_id (tenant_id, id);
ALTER TABLE demandes_locaux ADD UNIQUE KEY uq_demandes_locaux_tenant_id (tenant_id, id);
ALTER TABLE baux ADD UNIQUE KEY uq_baux_tenant_id (tenant_id, id);
ALTER TABLE avis_echeance ADD UNIQUE KEY uq_avis_echeance_tenant_id (tenant_id, id);
ALTER TABLE locaux_municipaux ADD CONSTRAINT mt_same_1 FOREIGN KEY (tenant_id, arrondissement_id) REFERENCES arrondissements(tenant_id, id);
ALTER TABLE demandes_locaux ADD CONSTRAINT mt_same_2 FOREIGN KEY (tenant_id, local_id) REFERENCES locaux_municipaux(tenant_id, id);
ALTER TABLE baux ADD CONSTRAINT mt_same_3 FOREIGN KEY (tenant_id, local_id) REFERENCES locaux_municipaux(tenant_id, id);
ALTER TABLE baux ADD CONSTRAINT mt_same_4 FOREIGN KEY (tenant_id, demande_local_id) REFERENCES demandes_locaux(tenant_id, id);
ALTER TABLE avis_echeance ADD CONSTRAINT mt_same_5 FOREIGN KEY (tenant_id, bail_id) REFERENCES baux(tenant_id, id);
ALTER TABLE paiements_en_ligne ADD CONSTRAINT mt_same_6 FOREIGN KEY (tenant_id, facture_id) REFERENCES avis_echeance(tenant_id, id);
