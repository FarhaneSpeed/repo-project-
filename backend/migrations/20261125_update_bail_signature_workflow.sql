ALTER TABLE baux
    ADD COLUMN signature_admin_par INT NULL,
    ADD COLUMN motif_resiliation TEXT NULL,
    ADD COLUMN contrat_titre VARCHAR(200) NULL,
    ADD COLUMN contrat_contenu MEDIUMTEXT NULL;

ALTER TABLE municipal_messages
    ADD COLUMN bail_id INT NULL;

UPDATE baux
SET statut = 'EN_ATTENTE'
WHERE statut = 'ACTIF'
  AND (signature_admin IS NULL OR signature_commercant IS NULL);
