-- Correctif du declencheur de la phase 3.
DROP PROCEDURE IF EXISTS mt_sync_account;
CREATE PROCEDURE mt_sync_account(IN p_id INT)
BEGIN
    INSERT INTO users (id, legacy_entite_id, email, password_hash, nom, prenom,
                       telephone, adresse, profile_photo_url, statut)
    SELECT e.id, e.id, e.email, e.password_hash, e.nom, COALESCE(e.prenom, ''),
           e.telephone, e.adresse, e.profile_photo_url,
           IF(e.archived_at IS NULL, 'ACTIVE', 'ARCHIVED')
    FROM entites e WHERE e.id = p_id
    ON DUPLICATE KEY UPDATE
        email = e.email, password_hash = e.password_hash, nom = e.nom,
        prenom = COALESCE(e.prenom, ''), telephone = e.telephone, adresse = e.adresse,
        profile_photo_url = e.profile_photo_url,
        statut = IF(e.archived_at IS NULL, 'ACTIVE', 'ARCHIVED');

    -- L'application actuelle ne gere que Libreville (commune 1).
    INSERT INTO tenant_memberships (tenant_id, user_id, role, arrondissement_id, statut)
    SELECT 1, e.id,
           CASE COALESCE(r.role, e.type_entite)
               WHEN 'SUPER_ADMIN' THEN 'TENANT_ADMIN'
               WHEN 'AGENT_MUNICIPAL' THEN 'AGENT_MUNICIPAL'
               ELSE 'COMMERCANT'
           END,
           COALESCE(r.arrondissement_id, e.arrondissement_id),
           IF(e.archived_at IS NULL, 'ACTIVE', 'REVOKED')
    FROM entites e
    LEFT JOIN roles_geolocalises r
           ON r.id = (SELECT MIN(x.id) FROM roles_geolocalises x WHERE x.utilisateur_id = e.id)
    WHERE e.id = p_id
      -- Ne pas rattacher a Libreville un compte qui appartient seulement a une autre commune.
      AND (EXISTS (SELECT 1 FROM tenant_memberships m WHERE m.user_id = e.id AND m.tenant_id = 1)
           OR NOT EXISTS (SELECT 1 FROM tenant_memberships m WHERE m.user_id = e.id))
    ON DUPLICATE KEY UPDATE
        role = VALUES(role),
        arrondissement_id = VALUES(arrondissement_id),
        refresh_token_hash = IF(VALUES(statut) = 'ACTIVE', tenant_memberships.refresh_token_hash, NULL),
        statut = VALUES(statut);
END;

