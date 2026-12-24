const db = require('../config/db');
const { transitionLocalStatus } = require('../services/transitions');
const bcrypt = require('bcrypt');
const fs = require('fs');
const path = require('path');

const PUBLIC_UPLOADS_DIR = path.join(__dirname, '../../uploads');
const PRIVATE_UPLOADS_DIR = path.join(__dirname, '../../private_uploads');

function deleteStoredFile(directory, storedPath, allowStoredFilename = false) {
    if (!storedPath) return;
    const normalizedPath = String(storedPath).replace(/\\/g, '/');
    const directoryName = path.basename(directory);
    if (!normalizedPath.includes(`/${directoryName}/`) &&
        !normalizedPath.startsWith(`${directoryName}/`) &&
        !(allowStoredFilename && path.basename(normalizedPath) === normalizedPath)) {
        return;
    }
    const filename = path.basename(normalizedPath);
    if (!filename || filename === '.' || filename === '..') return;
    const resolvedPath = path.resolve(directory, filename);
    if (!resolvedPath.startsWith(`${path.resolve(directory)}${path.sep}`)) return;
    try {
        fs.unlinkSync(resolvedPath);
    } catch (error) {
        if (error.code !== 'ENOENT') {
            console.error('Erreur suppression fichier associé au compte :', error.message);
        }
    }
}

// 1. Récupérer tous les utilisateurs / entités
exports.getAllUsers = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT u.id, u.nom, u.prenom, u.type_entite, u.archived_at, r.role, u.email, u.telephone, u.adresse,
                   u.arrondissement_id, a.nom as arrondissement_nom, u.created_at,
                   (SELECT COUNT(*) FROM baux b WHERE b.commercant_id = u.id) AS lease_count,
                   (SELECT COUNT(*) FROM baux b WHERE b.commercant_id = u.id AND b.statut IN ('ACTIF', 'EN_ATTENTE')) AS open_lease_count,
                   (SELECT COUNT(*) FROM baux b WHERE b.commercant_id = u.id AND b.statut IN ('RESILIE', 'EXPIRE')) AS closed_lease_count,
                   CASE
                       WHEN u.is_online = 1 AND u.last_seen >= (NOW() - INTERVAL 5 MINUTE) THEN 1
                       ELSE 0
                   END AS is_online,
                   u.last_seen
            FROM entites u
            LEFT JOIN arrondissements a ON u.arrondissement_id = a.id
            LEFT JOIN roles_geolocalises r ON r.utilisateur_id = u.id
            ORDER BY u.id ASC
        `);

        res.status(200).json({
            success: true,
            data: rows
        });
    } catch (error) {
        console.error('Erreur lors de la récupération des utilisateurs :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};

// 2. Récupérer un utilisateur par son ID
exports.getUserById = async (req, res) => {
    try {
        const { id } = req.params;
        const [rows] = await db.query(`
            SELECT u.id, u.nom, u.prenom, u.type_entite, u.email, u.telephone, u.adresse, 
                   u.arrondissement_id, a.nom as arrondissement_nom, u.created_at
            FROM entites u
            LEFT JOIN arrondissements a ON u.arrondissement_id = a.id
            WHERE u.id = ?
        `, [id]);

        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Utilisateur non trouvé.' });
        }

        res.status(200).json({
            success: true,
            data: rows[0]
        });
    } catch (error) {
        console.error('Erreur lors de la récupération de l\'utilisateur :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};

// 3. Créer un utilisateur / entité (Réservé SUPER_ADMIN)
exports.createUser = async (req, res) => {
    try {
        const { nom, prenom, email, mot_de_passe, type_entite, telephone, adresse, arrondissement_id } = req.body;
        if (String(type_entite || '').toUpperCase() === 'AGENT_MUNICIPAL') {
            return res.status(400).json({
                success: false,
                message: 'Créez un agent municipal via la route de gestion dédiée afin de lui attribuer son arrondissement.'
            });
        }

        if (!nom || !email || !mot_de_passe) {
            return res.status(400).json({ success: false, message: 'Les champs nom, email et mot_de_passe sont obligatoires.' });
        }

        const [existing] = await db.query('SELECT id FROM entites WHERE email = ?', [email]);
        if (existing.length > 0) {
            return res.status(400).json({ success: false, message: 'Cet email est déjà utilisé.' });
        }

        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(mot_de_passe, salt);

        const [result] = await db.query(
            `INSERT INTO entites (nom, prenom, type_entite, email, telephone, adresse, password_hash, arrondissement_id) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                nom,
                prenom || '',
                type_entite || 'COMMERCANT',
                email,
                telephone || null,
                adresse || null,
                password_hash,
                arrondissement_id || null
            ]
        );

        res.status(201).json({
            success: true,
            message: 'Utilisateur créé avec succès !',
            data: { id: result.insertId, nom, email, type_entite }
        });
    } catch (error) {
        console.error('Erreur lors de la création de l\'utilisateur :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};

exports.createMunicipalAgent = async (req, res) => {
    const nom = String(req.body.nom || '').trim();
    const prenom = String(req.body.prenom || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = req.body.mot_de_passe || req.body.password;
    const telephone = String(req.body.telephone || '').trim();
    const adresse = String(req.body.adresse || '').trim();
    const arrondissementId = Number(req.body.arrondissement_id);

    if (!nom || !email || typeof password !== 'string' || password.length < 8 ||
        !Number.isInteger(arrondissementId)) {
        return res.status(400).json({
            success: false,
            message: 'Le nom, l’email, un mot de passe de 8 caractères minimum et l’arrondissement sont obligatoires.'
        });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [arrondissements] = await connection.query(
            'SELECT id FROM arrondissements WHERE id = ?',
            [arrondissementId]
        );
        if (!arrondissements.length) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: 'Arrondissement invalide.' });
        }

        const [existing] = await connection.query(
            'SELECT id FROM entites WHERE email = ?',
            [email]
        );
        if (existing.length) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Cet email est déjà utilisé.' });
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const [result] = await connection.query(
            `INSERT INTO entites
             (nom, prenom, type_entite, email, telephone, adresse, password_hash, arrondissement_id)
             VALUES (?, ?, 'AGENT_MUNICIPAL', ?, ?, ?, ?, ?)`,
            [nom, prenom, email, telephone, adresse, passwordHash, arrondissementId]
        );
        await connection.query(
            `INSERT INTO roles_geolocalises (utilisateur_id, role, arrondissement_id)
             VALUES (?, 'AGENT_MUNICIPAL', ?)`,
            [result.insertId, arrondissementId]
        );

        await connection.commit();
        return res.status(201).json({
            success: true,
            message: 'Compte agent municipal créé.',
            data: {
                id: result.insertId,
                nom,
                prenom,
                email,
                role: 'AGENT_MUNICIPAL',
                arrondissement_id: arrondissementId
            }
        });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur création agent municipal :', error.message);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'Cet email est déjà utilisé.' });
        }
        return res.status(500).json({ success: false, message: 'Erreur serveur lors de la création de l’agent.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.updateMunicipalAgent = async (req, res) => {
    const agentId = Number(req.params.id);
    const nom = String(req.body.nom || '').trim();
    const prenom = String(req.body.prenom || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const telephone = String(req.body.telephone || '').trim();
    const adresse = String(req.body.adresse || '').trim();
    const arrondissementId = Number(req.body.arrondissement_id);

    if (!Number.isInteger(agentId) || agentId <= 0 ||
        !nom || !email || !Number.isInteger(arrondissementId)) {
        return res.status(400).json({ success: false, message: 'Informations de l’agent invalides ou incomplètes.' });
    }
    if (Number(req.user.id) === agentId) {
        return res.status(409).json({ success: false, message: 'Vous ne pouvez pas modifier votre propre affectation.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [agents] = await connection.query(
            `SELECT e.id, e.arrondissement_id, r.role
             FROM entites e
             JOIN roles_geolocalises r ON r.utilisateur_id = e.id
             WHERE e.id = ? FOR UPDATE`,
            [agentId]
        );
        if (agents.length !== 1 || agents[0].role !== 'AGENT_MUNICIPAL') {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Agent municipal introuvable.' });
        }

        const [arrondissements] = await connection.query(
            'SELECT id FROM arrondissements WHERE id = ?',
            [arrondissementId]
        );
        if (!arrondissements.length) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: 'Arrondissement invalide.' });
        }

        const [emailOwner] = await connection.query(
            'SELECT id FROM entites WHERE email = ? AND id <> ?',
            [email, agentId]
        );
        if (emailOwner.length) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Cet email est déjà utilisé.' });
        }

        await connection.query(
            `UPDATE entites
             SET nom = ?, prenom = ?, email = ?, telephone = ?, adresse = ?, arrondissement_id = ?
             WHERE id = ?`,
            [nom, prenom, email, telephone, adresse, arrondissementId, agentId]
        );
        if (Number(agents[0].arrondissement_id) === arrondissementId) {
            await connection.query(
                `UPDATE roles_geolocalises
                 SET arrondissement_id = ?
                 WHERE utilisateur_id = ? AND role = 'AGENT_MUNICIPAL'`,
                [arrondissementId, agentId]
            );
        } else {
            await connection.query(
                `UPDATE roles_geolocalises
                 SET arrondissement_id = ?, refresh_token = NULL
                 WHERE utilisateur_id = ? AND role = 'AGENT_MUNICIPAL'`,
                [arrondissementId, agentId]
            );
        }

        await connection.commit();
        return res.status(200).json({ success: true, message: 'Profil et arrondissement de l’agent mis à jour.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur mise à jour agent municipal :', error.message);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'Cet email est déjà utilisé.' });
        }
        return res.status(500).json({ success: false, message: 'Erreur serveur lors de la mise à jour de l’agent.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.deleteMunicipalAgent = async (req, res) => {
    const agentId = Number(req.params.id);
    if (!Number.isInteger(agentId) || agentId <= 0) {
        return res.status(400).json({ success: false, message: 'Identifiant agent invalide.' });
    }
    if (Number(req.user.id) === agentId) {
        return res.status(409).json({ success: false, message: 'Vous ne pouvez pas supprimer votre propre compte.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [agents] = await connection.query(
            `SELECT e.id, r.role
             FROM entites e
             JOIN roles_geolocalises r ON r.utilisateur_id = e.id
             WHERE e.id = ? FOR UPDATE`,
            [agentId]
        );
        if (agents.length !== 1 || agents[0].role !== 'AGENT_MUNICIPAL') {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Agent municipal introuvable.' });
        }

        const [leaseHistory] = await connection.query(
            'SELECT id FROM baux WHERE created_by = ? OR signature_admin_par = ? LIMIT 1',
            [agentId, agentId]
        );
        const [messageHistory] = await connection.query(
            'SELECT id FROM municipal_messages WHERE sender_id = ? LIMIT 1',
            [agentId]
        );
        const [decisionHistory] = await connection.query(
            'SELECT id FROM demandes_locaux WHERE decided_by = ? LIMIT 1',
            [agentId]
        );
        if (leaseHistory.length || messageHistory.length || decisionHistory.length) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Suppression refusée : cet agent est associé à des dossiers, contrats ou messages historiques. Son historique doit être préservé.'
            });
        }

        await connection.query('DELETE FROM roles_geolocalises WHERE utilisateur_id = ?', [agentId]);
        await connection.query('DELETE FROM entites WHERE id = ?', [agentId]);
        await connection.commit();
        return res.status(200).json({ success: true, message: 'Compte agent municipal supprimé.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur suppression agent municipal :', error.message);
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                success: false,
                message: 'Suppression refusée : cet agent est rattaché à un dossier ou à une autre donnée historique.'
            });
        }
        return res.status(500).json({ success: false, message: 'Erreur serveur lors de la suppression de l’agent.' });
    } finally {
        if (connection) connection.release();
    }
};

// 4. Mettre à jour un utilisateur
exports.updateUser = async (req, res) => {
    try {
        const { id } = req.params;
        const { nom, prenom, email, type_entite, telephone, adresse, arrondissement_id } = req.body;

        const [result] = await db.query(
            `UPDATE entites 
             SET nom = ?, prenom = ?, email = ?, type_entite = ?, telephone = ?, adresse = ?, arrondissement_id = ? 
             WHERE id = ?`,
            [nom, prenom, email, type_entite, telephone || null, adresse || null, arrondissement_id || null, id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Utilisateur non trouvé.' });
        }

        res.status(200).json({
            success: true,
            message: 'Utilisateur mis à jour avec succès !'
        });
    } catch (error) {
        console.error('Erreur lors de la mise à jour de l\'utilisateur :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};

// 5. Supprimer un utilisateur
exports.deleteUser = async (req, res) => {
    const userId = Number(req.params.id);

    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({ success: false, message: 'Identifiant utilisateur invalide.' });
    }
    if (Number(req.user.id) === userId) {
        return res.status(409).json({ success: false, message: 'Vous ne pouvez pas supprimer votre propre compte connecté.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [existing] = await connection.query(
            'SELECT id, type_entite FROM entites WHERE id = ? FOR UPDATE',
            [userId]
        );

        if (!existing.length) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Utilisateur non trouvé.' });
        }

        const [roles] = await connection.query(
            'SELECT role FROM roles_geolocalises WHERE utilisateur_id = ?',
            [userId]
        );
        const isAgent = String(existing[0].type_entite || '').toUpperCase() === 'AGENT_MUNICIPAL' ||
            roles.some((row) => String(row.role || '').toUpperCase() === 'AGENT_MUNICIPAL');
        const isMerchant = String(existing[0].type_entite || '').toUpperCase() === 'COMMERCANT' ||
            roles.some((row) => String(row.role || '').toUpperCase() === 'COMMERCANT');
        if (isMerchant) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Un compte commerçant ne peut pas être supprimé définitivement. Archivez-le après la clôture de ses baux.'
            });
        }
        if (isAgent) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Utilisez l’action dédiée aux agents municipaux afin de préserver les références historiques.'
            });
        }

        await connection.query('DELETE FROM roles_geolocalises WHERE utilisateur_id = ?', [userId]);

        const [result] = await connection.query('DELETE FROM entites WHERE id = ?', [userId]);

        if (result.affectedRows === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Utilisateur non trouvé.' });
        }

        await connection.commit();
        return res.status(200).json({
            success: true,
            message: 'Utilisateur supprimé avec succès !'
        });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur lors de la suppression de l\'utilisateur :', error.message);
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                success: false,
                message: 'Impossible de supprimer cet utilisateur car il est rattaché à un bail ou un dossier existant.'
            });
        }
        return res.status(500).json({ success: false, message: 'Erreur serveur' });
    } finally {
        if (connection) connection.release();
    }
};

exports.archiveMerchant = async (req, res) => {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({ success: false, message: 'Identifiant utilisateur invalide.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [users] = await connection.query(
            'SELECT id, type_entite, archived_at FROM entites WHERE id = ? FOR UPDATE',
            [userId]
        );
        if (!users.length) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Utilisateur non trouvé.' });
        }

        const [roles] = await connection.query(
            'SELECT role FROM roles_geolocalises WHERE utilisateur_id = ?',
            [userId]
        );
        const isMerchant = String(users[0].type_entite || '').toUpperCase() === 'COMMERCANT' ||
            roles.some((row) => String(row.role || '').toUpperCase() === 'COMMERCANT');
        if (!isMerchant) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: 'Seul un compte commerçant peut être archivé avec cette action.' });
        }
        if (users[0].archived_at) {
            await connection.rollback();
            return res.status(200).json({ success: true, message: 'Ce compte commerçant est déjà archivé.' });
        }

        const [openLeases] = await connection.query(
            `SELECT id, reference_bail, local_id, statut, date_fin,
                    signature_admin, signature_commercant
             FROM baux
             WHERE commercant_id = ? AND statut IN ('ACTIF', 'EN_ATTENTE')
             ORDER BY date_fin ASC, id ASC
             FOR UPDATE`,
            [userId]
        );
        const activeLeases = openLeases.filter((lease) => lease.statut === 'ACTIF');
        if (activeLeases.length > 0) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Impossible de supprimer ou d’archiver ce compte tant qu’un bail est actif. Attendez son échéance ou résiliez-le officiellement.',
                data: { baux: activeLeases }
            });
        }

        const unsignedDrafts = openLeases.filter((lease) => lease.statut === 'EN_ATTENTE');
        const signedDraftIds = unsignedDrafts
            .filter((draft) => draft.signature_admin || draft.signature_commercant)
            .map((draft) => draft.id);
        if (signedDraftIds.length > 0) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Impossible de supprimer ou d’archiver ce compte : un bail en attente porte déjà une signature. Le contrat doit être traité officiellement.',
                data: { bail_ids: signedDraftIds }
            });
        }

        for (const draft of unsignedDrafts) {
            await connection.query(
                'UPDATE municipal_messages SET bail_id = NULL WHERE bail_id = ?',
                [draft.id]
            );
            await connection.query(
                'DELETE FROM bail_expiry_alerts WHERE bail_id = ?',
                [draft.id]
            );
            await connection.query('DELETE FROM baux WHERE id = ?', [draft.id]);
            if (draft.local_id) {
                const [otherOpenLeases] = await connection.query(
                    `SELECT id FROM baux
                     WHERE local_id = ? AND statut IN ('ACTIF', 'EN_ATTENTE')
                     LIMIT 1`,
                    [draft.local_id]
                );
                if (otherOpenLeases.length === 0) {
                    const [locals] = await connection.query(
                        'SELECT statut FROM locaux_municipaux WHERE id = ? FOR UPDATE',
                        [draft.local_id]
                    );
                    if (locals[0]?.statut === 'OCCUPE') {
                        await transitionLocalStatus(connection, draft.local_id, 'DISPONIBLE');
                    }
                }
            }
        }

        const [history] = await connection.query(
            `SELECT
                (SELECT COUNT(*) FROM baux WHERE commercant_id = ?) AS baux_count,
                (SELECT COUNT(*) FROM demandes_locaux WHERE commercant_id = ?) AS demandes_count,
                (SELECT COUNT(*) FROM municipal_message_recipients WHERE recipient_id = ?) AS municipal_recipients_count,
                (SELECT COUNT(*) FROM municipal_messages WHERE sender_id = ?) AS sent_messages_count,
                (SELECT COUNT(*) FROM messages_municipaux WHERE destinataire_id = ?) AS legacy_messages_count,
                (SELECT COUNT(*) FROM dossiers_administratifs WHERE entite_id = ?) AS dossiers_count,
                (SELECT COUNT(*) FROM parc_locaux WHERE attributaire_actuel_id = ?) AS parc_locaux_count`,
            [userId, userId, userId, userId, userId, userId, userId]
        );
        const hasHistory = Object.values(history[0]).some((count) => Number(count) > 0);

        if (!hasHistory) {
            await connection.query('DELETE FROM roles_geolocalises WHERE utilisateur_id = ?', [userId]);
            await connection.query('DELETE FROM entites WHERE id = ?', [userId]);
            await connection.commit();
            return res.status(200).json({
                success: true,
                message: 'Compte commerçant supprimé : aucun historique n’était à conserver.',
                data: { action: 'deleted', cancelled_unsigned_drafts: unsignedDrafts.length }
            });
        }

        await connection.query(
            'UPDATE entites SET archived_at = NOW(), is_online = 0, last_seen = NOW() WHERE id = ?',
            [userId]
        );
        await connection.query(
            'UPDATE roles_geolocalises SET refresh_token = NULL WHERE utilisateur_id = ?',
            [userId]
        );

        await connection.commit();
        return res.status(200).json({
            success: true,
            message: 'Compte commerçant archivé. Les contrats, demandes, messages et dossiers sont conservés.',
            data: { action: 'archived', cancelled_unsigned_drafts: unsignedDrafts.length }
        });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur lors de l’archivage du commerçant :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur lors de l’archivage du commerçant.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.purgeClosedMerchantLeases = async (req, res) => {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({ success: false, message: 'Identifiant utilisateur invalide.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [users] = await connection.query(
            'SELECT id, archived_at FROM entites WHERE id = ? FOR UPDATE',
            [userId]
        );
        if (!users.length) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Utilisateur non trouvé.' });
        }
        if (!users[0].archived_at) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Seul un commerçant archivé peut purger ses baux clôturés.' });
        }

        const [leases] = await connection.query(
            `SELECT id, statut
             FROM baux
             WHERE commercant_id = ?
             FOR UPDATE`,
            [userId]
        );
        const openLeases = leases.filter((lease) => ['ACTIF', 'EN_ATTENTE'].includes(lease.statut));
        if (openLeases.length > 0) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'La purge est bloquée tant qu’un bail est actif ou en attente.',
                data: { baux: openLeases.map(({ id, statut }) => ({ id, statut })) }
            });
        }

        const unsupportedLeases = leases.filter((lease) => !['RESILIE', 'EXPIRE'].includes(lease.statut));
        if (unsupportedLeases.length > 0) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'La purge ne concerne que les baux résiliés ou expirés.' });
        }
        if (leases.length === 0) {
            await connection.rollback();
            return res.status(200).json({ success: true, message: 'Aucun bail clôturé à purger.', data: { purged_count: 0 } });
        }

        const leaseIds = leases.map((lease) => lease.id);
        const placeholders = leaseIds.map(() => '?').join(', ');
        await connection.query(
            `UPDATE municipal_messages
             SET bail_id = NULL
             WHERE bail_id IN (${placeholders})`,
            leaseIds
        );
        await connection.query(
            `DELETE FROM bail_expiry_alerts
             WHERE bail_id IN (${placeholders})`,
            leaseIds
        );
        await connection.query(
            `DELETE FROM baux
             WHERE id IN (${placeholders})`,
            leaseIds
        );

        await connection.commit();
        return res.status(200).json({
            success: true,
            message: `${leases.length} bail${leases.length === 1 ? '' : 's'} clôturé${leases.length === 1 ? '' : 's'} supprimé${leases.length === 1 ? '' : 's'}. Les messages associés sont conservés.`,
            data: { purged_count: leases.length }
        });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur lors de la purge des baux clôturés :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur lors de la purge des baux clôturés.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.restoreMerchant = async (req, res) => {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({ success: false, message: 'Identifiant utilisateur invalide.' });
    }

    try {
        const [users] = await db.query(
            `SELECT id, type_entite, archived_at
             FROM entites
             WHERE id = ?`,
            [userId]
        );
        if (!users.length) {
            return res.status(404).json({ success: false, message: 'Utilisateur non trouvé.' });
        }

        const [roles] = await db.query(
            'SELECT role FROM roles_geolocalises WHERE utilisateur_id = ?',
            [userId]
        );
        const isMerchant = String(users[0].type_entite || '').toUpperCase() === 'COMMERCANT' ||
            roles.some((row) => String(row.role || '').toUpperCase() === 'COMMERCANT');
        if (!isMerchant) {
            return res.status(400).json({ success: false, message: 'Seul un compte commerçant archivé peut être réactivé par cette action.' });
        }
        if (!users[0].archived_at) {
            return res.status(409).json({ success: false, message: 'Ce compte commerçant n’est pas archivé.' });
        }

        await db.query('UPDATE entites SET archived_at = NULL WHERE id = ?', [userId]);
        return res.status(200).json({
            success: true,
            message: 'Compte commerçant désarchivé. Il peut de nouveau se connecter.'
        });
    } catch (error) {
        console.error('Erreur lors du désarchivage du commerçant :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur lors du désarchivage du commerçant.' });
    }
};

exports.permanentlyDeleteArchivedMerchant = async (req, res) => {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({ success: false, message: 'Identifiant utilisateur invalide.' });
    }

    let connection;
    let publicFiles = [];
    let privateFiles = [];
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [users] = await connection.query(
            `SELECT id, type_entite, archived_at, logo_url, photo_url, profile_photo_url
             FROM entites
             WHERE id = ?
             FOR UPDATE`,
            [userId]
        );
        if (!users.length) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Utilisateur non trouvé.' });
        }
        if (!users[0].archived_at) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Seul un compte commerçant archivé peut être supprimé définitivement.' });
        }

        const [roles] = await connection.query(
            'SELECT role FROM roles_geolocalises WHERE utilisateur_id = ?',
            [userId]
        );
        const isMerchant = String(users[0].type_entite || '').toUpperCase() === 'COMMERCANT' ||
            roles.some((row) => String(row.role || '').toUpperCase() === 'COMMERCANT');
        if (!isMerchant) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: 'Cette action est réservée aux comptes commerçants archivés.' });
        }

        const [leases] = await connection.query(
            'SELECT id FROM baux WHERE commercant_id = ? LIMIT 1 FOR UPDATE',
            [userId]
        );
        if (leases.length > 0) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Suppression définitive impossible : supprimez d’abord tous les contrats de bail de ce commerçant.'
            });
        }

        const [dossierFiles] = await connection.query(
            `SELECT d.contrat_pdf_path, f.quittance_pdf_path
             FROM dossiers_administratifs d
             LEFT JOIN factures f ON f.dossier_id = d.id
             WHERE d.entite_id = ?`,
            [userId]
        );
        publicFiles = [
            users[0].logo_url,
            users[0].profile_photo_url,
            ...(() => {
                try {
                    const photos = JSON.parse(users[0].photo_url || '[]');
                    return Array.isArray(photos) ? photos : [users[0].photo_url];
                } catch {
                    return users[0].photo_url ? [users[0].photo_url] : [];
                }
            })(),
            ...dossierFiles.flatMap((file) => [file.contrat_pdf_path, file.quittance_pdf_path])
        ].filter(Boolean);

        const [sentMessages] = await connection.query(
            'SELECT id FROM municipal_messages WHERE sender_id = ?',
            [userId]
        );
        const sentMessageIds = sentMessages.map((message) => message.id);
        if (sentMessageIds.length > 0) {
            const placeholders = sentMessageIds.map(() => '?').join(', ');
            const [attachments] = await connection.query(
                `SELECT stored_name FROM municipal_message_attachments WHERE message_id IN (${placeholders})`,
                sentMessageIds
            );
            privateFiles = attachments.map((attachment) => attachment.stored_name);
            await connection.query(
                `DELETE FROM municipal_message_attachments WHERE message_id IN (${placeholders})`,
                sentMessageIds
            );
            await connection.query(
                `DELETE FROM municipal_message_recipients WHERE message_id IN (${placeholders})`,
                sentMessageIds
            );
            await connection.query(
                `DELETE FROM bail_expiry_alerts WHERE message_id IN (${placeholders})`,
                sentMessageIds
            );
            await connection.query(
                `DELETE FROM municipal_messages WHERE id IN (${placeholders})`,
                sentMessageIds
            );
        }

        const [receivedMessages] = await connection.query(
            'SELECT message_id FROM municipal_message_recipients WHERE recipient_id = ?',
            [userId]
        );
        const relatedMessageIds = receivedMessages.map((message) => message.message_id);
        await connection.query(
            'DELETE FROM municipal_message_recipients WHERE recipient_id = ?',
            [userId]
        );
        const [legacyMessages] = await connection.query(
            'SELECT document_url FROM messages_municipaux WHERE destinataire_id = ? AND document_url IS NOT NULL',
            [userId]
        );
        publicFiles.push(...legacyMessages.map((message) => message.document_url));
        await connection.query(
            'DELETE FROM messages_municipaux WHERE destinataire_id = ?',
            [userId]
        );

        const [orphanedMessages] = relatedMessageIds.length > 0
            ? await connection.query(
                `SELECT m.id
                 FROM municipal_messages m
                 LEFT JOIN municipal_message_recipients r ON r.message_id = m.id
                 WHERE m.id IN (${relatedMessageIds.map(() => '?').join(', ')})
                   AND r.message_id IS NULL`,
                relatedMessageIds
            )
            : [[]];
        if (orphanedMessages.length > 0) {
            const orphanIds = orphanedMessages.map((message) => message.id);
            const placeholders = orphanIds.map(() => '?').join(', ');
            const [attachments] = await connection.query(
                `SELECT stored_name FROM municipal_message_attachments WHERE message_id IN (${placeholders})`,
                orphanIds
            );
            privateFiles.push(...attachments.map((attachment) => attachment.stored_name));
            await connection.query(
                `DELETE FROM municipal_message_attachments WHERE message_id IN (${placeholders})`,
                orphanIds
            );
            await connection.query(
                `DELETE FROM municipal_messages WHERE id IN (${placeholders})`,
                orphanIds
            );
            await connection.query(
                `DELETE FROM bail_expiry_alerts WHERE message_id IN (${placeholders})`,
                orphanIds
            );
        }

        await connection.query('DELETE FROM demandes_locaux WHERE commercant_id = ?', [userId]);
        await connection.query('DELETE FROM roles_geolocalises WHERE utilisateur_id = ?', [userId]);

        const [result] = await connection.query('DELETE FROM entites WHERE id = ?', [userId]);
        if (result.affectedRows === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Utilisateur non trouvé.' });
        }

        await connection.commit();
        publicFiles.forEach((file) => deleteStoredFile(PUBLIC_UPLOADS_DIR, file));
        privateFiles.forEach((file) => deleteStoredFile(PRIVATE_UPLOADS_DIR, file, true));
        return res.status(200).json({
            success: true,
            message: 'Compte commerçant et données associées supprimés définitivement.'
        });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur lors de la suppression définitive du commerçant :', error.message);
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                success: false,
                message: 'Suppression impossible : des données liées empêchent la suppression définitive. Vérifiez les dossiers administratifs et les locaux attribués.'
            });
        }
        return res.status(500).json({ success: false, message: 'Erreur serveur lors de la suppression définitive du commerçant.' });
    } finally {
        if (connection) connection.release();
    }
};