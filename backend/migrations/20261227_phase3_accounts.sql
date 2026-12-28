-- Phase 3 : comptes (users) et adhesions aux communes.
-- Les declencheurs sont un pont temporaire : l'application ecrit encore dans
-- entites et roles_geolocalises. Ils seront retires en phase 4.
CREATE TABLE IF NOT EXISTS users (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(254) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    legacy_entite_id INT NULL,
    nom VARCHAR(150) NOT NULL,
    prenom VARCHAR(150) NOT NULL DEFAULT '',
    telephone VARCHAR(30) NULL,
    adresse TEXT NULL,
    profile_photo_url VARCHAR(500) NULL,
    statut ENUM('ACTIVE','SUSPENDED','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_legacy_entite (legacy_entite_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tenant_memberships (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id INT NOT NULL,
    user_id INT NOT NULL,
    role ENUM('TENANT_ADMIN','AGENT_MUNICIPAL','COMMERCANT') NOT NULL,
    arrondissement_id INT NULL,
    statut ENUM('ACTIVE','SUSPENDED','REVOKED') NOT NULL DEFAULT 'ACTIVE',
    refresh_token_hash VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_membership_tenant_user (tenant_id, user_id),
    KEY idx_membership_user (user_id),
    CONSTRAINT fk_membership_tenant FOREIGN KEY (tenant_id) REFERENCES communes(id),
    CONSTRAINT fk_membership_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
    ON DUPLICATE KEY UPDATE
        role = VALUES(role),
        arrondissement_id = VALUES(arrondissement_id),
        refresh_token_hash = IF(VALUES(statut) = 'ACTIVE', tenant_memberships.refresh_token_hash, NULL),
        statut = VALUES(statut);
END;

DROP TRIGGER IF EXISTS mt_entites_ai;
CREATE TRIGGER mt_entites_ai AFTER INSERT ON entites FOR EACH ROW CALL mt_sync_account(NEW.id);
DROP TRIGGER IF EXISTS mt_entites_au;
CREATE TRIGGER mt_entites_au AFTER UPDATE ON entites FOR EACH ROW CALL mt_sync_account(NEW.id);
DROP TRIGGER IF EXISTS mt_entites_ad;
CREATE TRIGGER mt_entites_ad AFTER DELETE ON entites FOR EACH ROW
BEGIN
    DELETE FROM tenant_memberships WHERE user_id = OLD.id;
    DELETE FROM users WHERE id = OLD.id;
END;
DROP TRIGGER IF EXISTS mt_roles_ai;
CREATE TRIGGER mt_roles_ai AFTER INSERT ON roles_geolocalises FOR EACH ROW CALL mt_sync_account(NEW.utilisateur_id);
DROP TRIGGER IF EXISTS mt_roles_au;
CREATE TRIGGER mt_roles_au AFTER UPDATE ON roles_geolocalises FOR EACH ROW CALL mt_sync_account(NEW.utilisateur_id);
DROP TRIGGER IF EXISTS mt_roles_ad;
CREATE TRIGGER mt_roles_ad AFTER DELETE ON roles_geolocalises FOR EACH ROW CALL mt_sync_account(OLD.utilisateur_id);

-- Copie des comptes existants, avec les memes identifiants.
DROP PROCEDURE IF EXISTS mt_copy_accounts;
CREATE PROCEDURE mt_copy_accounts()
BEGIN
    DECLARE done INT DEFAULT 0;
    DECLARE v_id INT;
    DECLARE c CURSOR FOR SELECT id FROM entites;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = 1;
    OPEN c;
    boucle: LOOP
        FETCH c INTO v_id;
        IF done THEN LEAVE boucle; END IF;
        CALL mt_sync_account(v_id);
    END LOOP;
    CLOSE c;
END;
CALL mt_copy_accounts();
DROP PROCEDURE mt_copy_accounts;
