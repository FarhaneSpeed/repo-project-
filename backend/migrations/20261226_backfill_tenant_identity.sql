START TRANSACTION;

INSERT INTO users (
    email, password_hash, legacy_entite_id, nom, prenom,
    telephone, adresse, profile_photo_url, statut
)
SELECT e.email, e.password_hash, e.id, e.nom, e.prenom,
       e.telephone, e.adresse, e.profile_photo_url,
       CASE WHEN e.archived_at IS NULL THEN 'ACTIVE' ELSE 'ARCHIVED' END
FROM entites e
WHERE NOT EXISTS (
    SELECT 1
    FROM users existing_user
    WHERE existing_user.legacy_entite_id = e.id
);

INSERT INTO tenant_memberships (
    tenant_id, user_id, role, arrondissement_id, statut
)
SELECT c.id, u.id,
       CASE UPPER(COALESCE(NULLIF(TRIM(r.role), ''), NULLIF(TRIM(e.type_entite), '')))
           WHEN 'SUPER_ADMIN' THEN 'TENANT_ADMIN'
           WHEN 'TENANT_ADMIN' THEN 'TENANT_ADMIN'
           WHEN 'AGENT_MUNICIPAL' THEN 'AGENT_MUNICIPAL'
           WHEN 'COMMERCANT' THEN 'COMMERCANT'
           ELSE NULL
       END,
       COALESCE(r.arrondissement_id, e.arrondissement_id),
       CASE WHEN e.archived_at IS NULL THEN 'ACTIVE' ELSE 'REVOKED' END
FROM entites e
JOIN users u ON u.legacy_entite_id = e.id
JOIN communes c ON c.slug = 'libreville'
LEFT JOIN roles_geolocalises r ON r.utilisateur_id = e.id
WHERE NOT EXISTS (
    SELECT 1
    FROM tenant_memberships existing_membership
    WHERE existing_membership.tenant_id = c.id
      AND existing_membership.user_id = u.id
);

COMMIT;
