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

// ==========================================
// INSCRIPTION
// ==========================================
exports.register = async (req, res) => {
    try {
        const { nom, prenom, email, mot_de_passe, password, telephone, adresse, arrondissement_id } = req.body;
        
        // On accepte soit 'mot_de_passe' soit 'password' selon le formulaire
        const userPassword = mot_de_passe || password;

        if (!email || !userPassword) {
            return res.status(400).json({ success: false, message: 'Veuillez fournir un email et un mot de passe.' });
        }

        // Vérifier si l'entité existe déjà
        const [existingUsers] = await db.query('SELECT * FROM entites WHERE email = ?', [email]);
        if (existingUsers.length > 0) {
            return res.status(400).json({ success: false, message: 'Cet email est déjà utilisé.' });
        }

        // Hachage du mot de passe
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(userPassword, salt);

        // Insertion dans la table entites
        const [result] = await db.query(
            `INSERT INTO entites (nom, prenom, email, password_hash, telephone, adresse, type_entite, arrondissement_id, created_at) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [nom || '', prenom || '', email, passwordHash, telephone || '', adresse || '', 'COMMERCANT', arrondissement_id || 1]
        );

        const newUserId = result.insertId;

        // Insertion dans roles_geolocalises pour le rôle initial (Harmonisé sur SUPER_ADMIN)
        await db.query(
            `INSERT INTO roles_geolocalises (utilisateur_id, role, arrondissement_id) VALUES (?, ?, ?)`,
            [newUserId, 'COMMERCANT', arrondissement_id || 1]
        );

        res.status(201).json({
            success: true,
            message: 'Compte créé avec succès !'
        });

    } catch (error) {
        console.error('Erreur lors de l\'inscription :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur lors de l\'inscription' });
    }
};

exports.getProfile = async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT e.id, e.nom, e.prenom, e.email, e.telephone, e.adresse,
                    e.profile_photo_url,
                    COALESCE(r.role, e.type_entite) AS role,
                    COALESCE(r.arrondissement_id, e.arrondissement_id) AS arrondissement_id,
                    a.nom AS arrondissement_nom
             FROM entites e
             LEFT JOIN roles_geolocalises r ON r.utilisateur_id = e.id
             LEFT JOIN arrondissements a ON a.id = COALESCE(r.arrondissement_id, e.arrondissement_id)
             WHERE e.id = ?`,
            [req.user.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Profil introuvable.' });
        }
        res.status(200).json({ success: true, data: rows[0] });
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
            `SELECT id FROM entites
             WHERE email = ? AND id <> ?`,
            [email, req.user.id]
        );
        if (existingUsers.length > 0) {
            removeProfilePhoto(uploadedPhotoPath);
            return res.status(409).json({ success: false, message: 'Cette adresse e-mail est déjà utilisée.' });
        }

        const [currentRows] = await db.query(
            `SELECT nom, prenom, email, telephone, adresse, profile_photo_url FROM entites
             WHERE id = ?`,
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
                `UPDATE entites
                 SET nom = ?, prenom = ?, email = ?, telephone = ?, adresse = ?, profile_photo_url = ?
                 WHERE id = ?`,
                [nom, prenom, email, telephone || null, adresse || null, photoUrl, req.user.id]
            );
            await recordAgentAction(connection, req, {
                action: 'PROFIL_AGENT_MODIFIE',
                entityType: 'ENTITE',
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

        const [updatedRows] = await db.query(
            `SELECT e.id, e.nom, e.prenom, e.email, e.telephone, e.adresse,
                    e.profile_photo_url,
                    COALESCE(r.role, e.type_entite) AS role,
                    COALESCE(r.arrondissement_id, e.arrondissement_id) AS arrondissement_id,
                    a.nom AS arrondissement_nom
             FROM entites e
             LEFT JOIN roles_geolocalises r ON r.utilisateur_id = e.id
             LEFT JOIN arrondissements a ON a.id = COALESCE(r.arrondissement_id, e.arrondissement_id)
             WHERE e.id = ?`,
            [req.user.id]
        );
        res.status(200).json({
            success: true,
            message: 'Profil mis à jour avec succès.',
            data: updatedRows[0]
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
        const email = String(req.body.email || '').trim();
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
        await db.query('UPDATE entites SET is_online = 1, last_seen = NOW() WHERE id = ?', [user.id]);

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
                type_entite: user.type_entite,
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
        // Remplace l'empreinte seulement si le jeton présenté est encore le bon.
        const rotated = await session.rotateRefreshToken(membership.id, refreshToken, tokens.refreshToken);
        if (!rotated) {
            return res.status(401).json({ success: false, message: 'Jeton de renouvellement révoqué.' });
        }
        await db.query('UPDATE entites SET is_online = 1, last_seen = NOW() WHERE id = ?', [decoded.id]);

        return res.status(200).json({ success: true, ...tokens });
    } catch (error) {
        console.error('Erreur lors du renouvellement du jeton :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur lors du renouvellement du jeton.' });
    }
};

exports.heartbeat = async (req, res) => {
    try {
        await db.query(
            'UPDATE entites SET is_online = 1, last_seen = NOW() WHERE id = ?',
            [req.user.id]
        );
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
            await db.query('UPDATE entites SET is_online = 0, last_seen = NOW() WHERE id = ?', [decoded.id]);
        }
        return res.status(200).json({ success: true });
    } catch (error) {
        console.error('Erreur lors de la déconnexion :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};
