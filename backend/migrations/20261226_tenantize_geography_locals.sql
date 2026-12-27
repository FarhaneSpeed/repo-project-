ALTER TABLE arrondissements ENGINE=InnoDB;
ALTER TABLE arrondissements
    ADD COLUMN tenant_id INT NULL;

UPDATE arrondissements a
JOIN communes c ON c.slug = 'libreville'
SET a.tenant_id = c.id
WHERE a.tenant_id IS NULL;

ALTER TABLE arrondissements
    MODIFY COLUMN tenant_id INT NOT NULL,
    ADD UNIQUE KEY uq_arrondissement_tenant_id (tenant_id, id),
    ADD UNIQUE KEY uq_arrondissement_tenant_nom (tenant_id, nom),
    ADD CONSTRAINT fk_arrondissement_tenant
        FOREIGN KEY (tenant_id) REFERENCES communes(id) ON DELETE RESTRICT;

ALTER TABLE locaux_municipaux ENGINE=InnoDB;
ALTER TABLE locaux_municipaux
    ADD COLUMN tenant_id INT NULL;

UPDATE locaux_municipaux l
JOIN arrondissements a ON a.id = l.arrondissement_id
SET l.tenant_id = a.tenant_id
WHERE l.tenant_id IS NULL;

ALTER TABLE locaux_municipaux
    MODIFY COLUMN tenant_id INT NOT NULL,
    ADD UNIQUE KEY uq_local_tenant_id (tenant_id, id),
    ADD INDEX idx_local_tenant_arrondissement (tenant_id, arrondissement_id),
    ADD CONSTRAINT fk_local_tenant
        FOREIGN KEY (tenant_id) REFERENCES communes(id) ON DELETE RESTRICT,
    ADD CONSTRAINT fk_local_tenant_arrondissement
        FOREIGN KEY (tenant_id, arrondissement_id)
        REFERENCES arrondissements(tenant_id, id) ON DELETE RESTRICT;
