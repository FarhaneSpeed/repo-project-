const db = require('../config/db');
const { recordAgentAction } = require('../utils/agentAudit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const session = require('../services/sessionService');
const fs = require('fs');
const path = require('path');

const PROFILE_UPLOADS_DIR = path.join(__dirname, '../../uploads');

function removeProfilePhoto(filePath) {
    if (!filePath) return;
    const filename = path.basename(String(filePath));
    const resolvedPath = path.join(PROFILE_UPLOADS_DIR, filename);
    if (!resolvedPath.startsWith(PROFILE_UPLOADS_DIR + path.sep)) return;
    try {
        fs.unlinkSync(resolvedPath);
    } catch (error) {
        if (error.code !== 'ENOENT') {
            console.error('Erreur suppression photo de profil :', error.message);
        }
    }
}

function legacyEntityTypeFromRole(role) {
    if (!role) return null;
    return role === 'COMMERCANT' ? 'COMMERCANT' : 'AGENT';
}

async function touchPresence(userId, isOnline) {
    try {
        await db.query(
            'UPDATE users SET is_online = ?, last_seen = NOW() WHERE id = ?',
            [isOnline ? 1 : 0, userId]
        );
    } catch (error) {
        if (error.code !== 'ER_BAD_FIELD_ERROR') {
            throw error;
        }
    }
}

async function fetchUserProfile(userId, tenantId) {
    const params = [];
    let tenantFilter = '';
    if (tenantId) {
        tenantFilter = ' AND m.tenant_id = ?';
        params.push(tenantId);
    }

    const [rows] = await db.query(
        `SELECT u.id, u.nom, u.prenom, u.email, u.telephone, u.adresse,
                u.profile_photo_url,
                m.tenant_id,
                c.nom AS commune,
                m.role,
                m.arrondissement_id,
                a.nom AS arrondissement_nom
         FROM users u
         LEFT JOIN tenant_memberships m
           ON m.user_id = u.id AND m.statut = 'ACTIVE'${tenantFilter}
         LEFT JOIN communes c ON c.id = m.tenant_id
         LEFT JOIN arrondissements a ON a.id = m.arrondissement_id
         WHERE u.id = ?
         ORDER BY m.id ASC
         LIMIT 1`,
        [...params, userId]
    );

    if (rows.length === 0) return null;
    const row = rows[0];
    return {
        ...row,
        role: row.role ? session.apiRole(row.role) : null
    };
}

// ==========================================
// INSCRIPTION
// ==========================================
exports.register = async (req, res) => {
    const connection = await db.getConnection();
    try {
        const {
            nom,
            prenom,
            email,
            mot_de_passe,
            password,
            telephone,
            adresse,
            arrondissement_id,
            tenant_slug
        } = req.body;

        const normalizedEmail = String(email || '').trim().toLowerCase();
        const userPassword = mot_de_passe || password;

        if (!normalizedEmail || !userPassword) {
            return res.status(400).json({ success: false, message: 'Veuillez fournir un email et un mot de passe.' });
        }

        const [existingUsers] = await connection.query(
            'SELECT id FROM users WHERE email = ?',
            [normalizedEmail]
        );
        if (existingUsers.length > 0) {
            return res.status(400).json({ success: false, message: 'Cet email est déjà utilisé.' });
        }

        // La commune vient de l'arrondissement choisi, jamais d'un identifiant envoyé par le client.
        let resolvedArrondissementId = arrondissement_id ? Number(arrondissement_id) : null;
        const slug = tenant_slug ? String(tenant_slug).trim() : 'libreville';
        const [targets] = await connection.query(
            resolvedArrondissementId
                ? `SELECT a.id, a.tenant_id, c.slug FROM arrondissements a
                   JOIN communes c ON c.id = a.tenant_id AND c.statut = 'ACTIVE'
                   WHERE a.id = ? LIMIT 1`
                : `SELECT a.id, a.tenant_id, c.slug FROM arrondissements a
                   JOIN communes c ON c.id = a.tenant_id AND c.statut = 'ACTIVE'
                   WHERE c.slug = ? ORDER BY a.id LIMIT 1`,
            [resolvedArrondissementId || slug]
        );
        if (!targets.length || (tenant_slug && targets[0].slug !== slug)) {
            return res.status(400).json({ success: false, message: 'Arrondissement invalide pour cette commune.' });
        }
        resolvedArrondissementId = targets[0].id;
        const resolvedTenantId = targets[0].tenant_id;

        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(userPassword, salt);

        await connection.beginTransaction();

        const [userResult] = await connection.query(
            `INSERT INTO users (nom, prenom, email, password_hash, telephone, adresse, statut, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', NOW())`,
            [nom || '', prenom || '', normalizedEmail, passwordHash, telephone || null, adresse || null]
        );
        const newUserId = userResult.insertId;

        await connection.query(
            `INSERT INTO tenant_memberships (user_id, tenant_id, role, arrondissement_id, statut, created_at)
             VALUES (?, ?, 'COMMERCANT', ?, 'ACTIVE', NOW())`,
            [newUserId, resolvedTenantId, resolvedArrondissementId]
        );

        await connection.commit();

        res.status(201).json({
            success: true,
            message: 'Compte créé avec succès !'
        });
    } catch (error) {
        await connection.rollback();
        console.error("Erreur lors de l'inscription :", error.message);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'Cet email est déjà utilisé.' });
        }
        res.status(500).json({ success: false, message: "Erreur serveur lors de l'inscription" });
    } finally {
        connection.release();
    }
};

exports.getProfile = async (req, res) => {
    try {
        const profile = await fetchUserProfile(req.user.id, req.user.tenant_id);
        if (!profile) {
            return res.status(404).json({ success: false, message: 'Profil introuvable.' });
        }
        res.status(200).json({ success: true, data: profile });
    } catch (error) {
        console.error('Erreur chargement profil :', error.message);
        res.status(500).json({ success: false, message: 'Erreur lors du chargement du profil.' });
    }
};

exports.updateProfile = async (req, res) => {
    const uploadedPhotoPath = req.file?.path;
    let profileUpdated = false;
    try {
        const nom = String(req.body.nom || '').trim();
        const prenom = String(req.body.prenom || '').trim();
        const email = String(req.body.email || '').trim().toLowerCase();
        const telephone = String(req.body.telephone || '').trim();
        const adresse = String(req.body.adresse || '').trim();
        const removePhoto = req.body.remove_photo === 'true';

        if (!nom || nom.length > 100 || !prenom || prenom.length > 100) {
            removeProfilePhoto(uploadedPhotoPath);
            return res.status(400).json({ success: false, message: 'Le prénom et le nom sont obligatoires (100 caractères maximum chacun).' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
            removeProfilePhoto(uploadedPhotoPath);
            return res.status(400).json({ success: false, message: 'Veuillez fournir une adresse e-mail valide.' });
        }
        if (telephone.length > 30 || adresse.length > 255) {
            removeProfilePhoto(uploadedPhotoPath);
            return res.status(400).json({ success: false, message: 'Le téléphone ou l’adresse dépasse la longueur autorisée.' });
        }

        const [existingUsers] = await db.query(
            'SELECT id FROM users WHERE email = ? AND id <> ?',
            [email, req.user.id]
        );
        if (existingUsers.length > 0) {
            removeProfilePhoto(uploadedPhotoPath);
            return res.status(409).json({ success: false, message: 'Cette adresse e-mail est déjà utilisée.' });
        }

        const [currentRows] = await db.query(
            'SELECT nom, prenom, email, telephone, adresse, profile_photo_url FROM users WHERE id = ?',
            [req.user.id]
        );
        if (currentRows.length === 0) {
            removeProfilePhoto(uploadedPhotoPath);
            return res.status(404).json({ success: false, message: 'Profil introuvable.' });
        }

        let photoUrl = currentRows[0].profile_photo_url;
        if (uploadedPhotoPath) {
            photoUrl = `/uploads/${path.basename(uploadedPhotoPath)}`;
        } else if (removePhoto) {
            photoUrl = null;
        }

        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            await connection.query(
                `UPDATE users
                 SET nom = ?, prenom = ?, email = ?, telephone = ?, adresse = ?, profile_photo_url = ?
                 WHERE id = ?`,
                [nom, prenom, email, telephone || null, adresse || null, photoUrl, req.user.id]
            );
            await recordAgentAction(connection, req, {
                action: 'PROFIL_AGENT_MODIFIE',
                entityType: 'USER',
                entityId: req.user.id,
                before: currentRows[0],
                after: { nom, prenom, email, telephone: telephone || null, adresse: adresse || null, profile_photo_url: photoUrl }
            });
            await connection.commit();
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
        profileUpdated = true;

        if ((uploadedPhotoPath || removePhoto) && currentRows[0].profile_photo_url) {
            removeProfilePhoto(currentRows[0].profile_photo_url);
        }

        const updatedProfile = await fetchUserProfile(req.user.id, req.user.tenant_id);
        res.status(200).json({
            success: true,
            message: 'Profil mis à jour avec succès.',
            data: updatedProfile
        });
    } catch (error) {
        if (uploadedPhotoPath && !profileUpdated) removeProfilePhoto(uploadedPhotoPath);
        console.error('Erreur mise à jour profil :', error.message);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'Cette adresse e-mail est déjà utilisée.' });
        }
        res.status(500).json({ success: false, message: 'Erreur lors de la mise à jour du profil.' });
    }
};

// ==========================================
// CONNEXION
// ==========================================
exports.login = async (req, res) => {
    try {
        const email = String(req.body.email || '').trim().toLowerCase();
        const { password, tenant_slug: slug } = req.body;

        if (!email || !password) {
            return res.status(400).json({ success: false, message: 'Veuillez fournir un email et un mot de passe.' });
        }

        const user = await session.findUserByEmail(email);
        if (!user || !(await bcrypt.compare(password, user.password_hash))) {
            return res.status(401).json({ success: false, message: 'Identifiants invalides.' });
        }
        if (user.statut !== 'ACTIVE') {
            return res.status(403).json({ success: false, message: 'Ce compte est archivé ou suspendu.' });
        }

        const memberships = await session.findMemberships(user.id);
        const matches = slug ? memberships.filter((m) => m.slug === slug) : memberships;
        if (matches.length === 0) {
            return res.status(403).json({ success: false, message: 'Aucun accès actif à cette commune.' });
        }
        if (matches.length > 1) {
            return res.status(409).json({
                success: false,
                needCommune: true,
                message: 'Choisissez votre commune.',
                communes: matches.map(({ slug: code, nom }) => ({ slug: code, nom }))
            });
        }

        const membership = matches[0];
        const { accessToken, refreshToken } = session.signTokens(user, membership);
        await session.storeRefreshToken(membership.id, refreshToken);
        await touchPresence(user.id, true);

        const role = session.apiRole(membership.role);
        res.status(200).json({
            success: true,
            message: 'Connexion réussie !',
            accessToken,
            refreshToken,
            user: {
                id: user.id,
                nom: user.nom,
                prenom: user.prenom,
                email: user.email,
                type_entite: legacyEntityTypeFromRole(membership.role),
                profile_photo_url: user.profile_photo_url || null,
                role,
                arrondissement_id: membership.arrondissement_id,
                tenant_id: membership.tenant_id,
                commune: membership.nom
            }
        });
    } catch (error) {
        console.error('Erreur lors de la connexion :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};

exports.refresh = async (req, res) => {
    const { refreshToken } = req.body;

    if (!refreshToken) {
        return res.status(401).json({ success: false, message: 'Jeton de renouvellement manquant.' });
    }

    let decoded;
    try {
        decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch (error) {
        return res.status(401).json({ success: false, message: 'Jeton de renouvellement invalide ou expiré.' });
    }

    try {
        const membership = await session.findActiveMembership(decoded.id, decoded.tenant_id);
        if (!membership) {
            return res.status(403).json({ success: false, message: 'Ce compte ne peut plus renouveler sa session.' });
        }

        const tokens = session.signTokens({ id: decoded.id, email: decoded.email }, membership);
        const rotated = await session.rotateRefreshToken(membership.id, refreshToken, tokens.refreshToken);
        if (!rotated) {
            return res.status(401).json({ success: false, message: 'Jeton de renouvellement révoqué.' });
        }
        await touchPresence(decoded.id, true);

        return res.status(200).json({ success: true, ...tokens });
    } catch (error) {
        console.error('Erreur lors du renouvellement du jeton :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur lors du renouvellement du jeton.' });
    }
};

exports.heartbeat = async (req, res) => {
    try {
        await touchPresence(req.user.id, true);
        return res.status(200).json({ success: true });
    } catch (error) {
        console.error('Erreur lors de la mise à jour de la présence :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};

exports.logout = async (req, res) => {
    const { refreshToken } = req.body;

    if (!refreshToken) {
        return res.status(200).json({ success: true });
    }

    let decoded;
    try {
        decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch {
        return res.status(200).json({ success: true });
    }

    try {
        if (await session.revokeRefreshToken(refreshToken)) {
            await touchPresence(decoded.id, false);
        }
        return res.status(200).json({ success: true });
    } catch (error) {
        console.error('Erreur lors de la déconnexion :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};