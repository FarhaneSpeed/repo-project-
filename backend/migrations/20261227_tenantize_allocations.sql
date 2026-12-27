ALTER TABLE demandes_locaux ENGINE=InnoDB;
ALTER TABLE demandes_locaux
    ADD COLUMN tenant_id INT NULL;

UPDATE demandes_locaux d
JOIN communes c ON c.slug = 'libreville'
SET d.tenant_id = c.id
WHERE d.tenant_id IS NULL;

ALTER TABLE demandes_locaux
    MODIFY COLUMN tenant_id INT NOT NULL,
    ADD UNIQUE KEY uq_demande_tenant_id (tenant_id, id),
    ADD INDEX idx_demande_tenant_status (tenant_id, statut, created_at),
    ADD CONSTRAINT fk_demande_tenant
        FOREIGN KEY (tenant_id) REFERENCES communes(id) ON DELETE RESTRICT;

ALTER TABLE baux ENGINE=InnoDB;
ALTER TABLE baux
    ADD COLUMN tenant_id INT NULL;

UPDATE baux b
JOIN communes c ON c.slug = 'libreville'
SET b.tenant_id = c.id
WHERE b.tenant_id IS NULL;

ALTER TABLE baux
    MODIFY COLUMN tenant_id INT NOT NULL,
    ADD UNIQUE KEY uq_bail_tenant_id (tenant_id, id),
    ADD INDEX idx_bail_tenant_status (tenant_id, statut, date_fin),
    ADD CONSTRAINT fk_bail_tenant
        FOREIGN KEY (tenant_id) REFERENCES communes(id) ON DELETE RESTRICT;
