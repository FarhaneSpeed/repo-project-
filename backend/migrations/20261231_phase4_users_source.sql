-- Phase 4 : users devient la seule source des comptes.
-- Les anciennes tables entites et roles_geolocalises sont conservees, mais plus lues ni ecrites.
DROP TRIGGER IF EXISTS mt_entites_ai;
DROP TRIGGER IF EXISTS mt_entites_au;
DROP TRIGGER IF EXISTS mt_entites_ad;
DROP TRIGGER IF EXISTS mt_roles_ai;
DROP TRIGGER IF EXISTS mt_roles_au;
DROP TRIGGER IF EXISTS mt_roles_ad;
DROP PROCEDURE IF EXISTS mt_sync_account;

ALTER TABLE users
    ADD COLUMN nom_commercial VARCHAR(255) NULL,
    ADD COLUMN horaires VARCHAR(255) NULL DEFAULT 'Lun - Sam : 08h00 - 18h00',
    ADD COLUMN description TEXT NULL,
    ADD COLUMN logo_url VARCHAR(500) NULL,
    ADD COLUMN photo_url TEXT NULL,
    ADD COLUMN is_online TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN last_seen DATETIME NULL;

UPDATE users u
JOIN entites e ON e.id = u.legacy_entite_id
SET u.nom_commercial = e.nom_commercial,
    u.horaires = e.horaires,
    u.description = e.description,
    u.logo_url = e.logo_url,
    u.photo_url = e.photo_url,
    u.last_seen = e.last_seen;

ALTER TABLE tenant_memberships
    MODIFY statut ENUM('ACTIVE','SUSPENDED','REVOKED','ARCHIVED') NOT NULL DEFAULT 'ACTIVE';

UPDATE tenant_memberships m
JOIN users u ON u.id = m.user_id
SET m.statut = 'ARCHIVED'
WHERE u.statut = 'ARCHIVED';
