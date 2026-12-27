CREATE TABLE IF NOT EXISTS communes (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(80) NOT NULL,
    nom VARCHAR(150) NOT NULL,
    pays_code CHAR(2) NOT NULL DEFAULT 'GA',
    fuseau_horaire VARCHAR(64) NOT NULL DEFAULT 'Africa/Libreville',
    devise CHAR(3) NOT NULL DEFAULT 'XAF',
    statut ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_communes_slug (slug)
) ENGINE=InnoDB;

INSERT INTO communes (slug, nom, pays_code, fuseau_horaire, devise, statut)
VALUES ('libreville', 'Libreville', 'GA', 'Africa/Libreville', 'XAF', 'ACTIVE')
ON DUPLICATE KEY UPDATE slug = 'libreville';

CREATE TABLE IF NOT EXISTS users (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(254) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    legacy_entite_id INT NULL,
    nom VARCHAR(100) NOT NULL,
    prenom VARCHAR(100) NOT NULL,
    telephone VARCHAR(30) NULL,
    adresse VARCHAR(255) NULL,
    profile_photo_url VARCHAR(255) NULL,
    statut ENUM('ACTIVE', 'SUSPENDED', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_legacy_entite (legacy_entite_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tenant_memberships (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id INT NOT NULL,
    user_id INT NOT NULL,
    role ENUM('TENANT_ADMIN', 'AGENT_MUNICIPAL', 'COMMERCANT') NOT NULL,
    arrondissement_id INT NULL,
    statut ENUM('ACTIVE', 'SUSPENDED', 'REVOKED') NOT NULL DEFAULT 'ACTIVE',
    refresh_token_hash VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_membership_tenant_user (tenant_id, user_id),
    UNIQUE KEY uq_membership_tenant_id (tenant_id, id),
    INDEX idx_membership_user_status (user_id, statut),
    CONSTRAINT fk_membership_tenant
        FOREIGN KEY (tenant_id) REFERENCES communes(id) ON DELETE RESTRICT,
    CONSTRAINT fk_membership_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT chk_membership_agent_arrondissement
        CHECK (role <> 'AGENT_MUNICIPAL' OR arrondissement_id IS NOT NULL)
) ENGINE=InnoDB;
