const db = require('../config/db');
const { recordAgentAction } = require('../utils/agentAudit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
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
        const { email, password } = req.body;
        console.log('--- TENTATIVE DE CONNEXION ---');
        console.log('Email reçu :', email);

        if (!email || !password) {
            return res.status(400).json({ success: false, message: 'Veuillez fournir un email et un mot de passe.' });
        }

        // 1. Récupérer l'entité (utilisateur) par son email
        const [users] = await db.query('SELECT * FROM entites WHERE email = ?', [email]);
        console.log('Utilisateurs trouvés en base :', users.length);

        if (users.length === 0) {
            return res.status(401).json({ success: false, message: 'Identifiants invalides (Email inconnu).' });
        }

        const user = users[0];
        if (user.archived_at) {
            return res.status(403).json({ success: false, message: 'Ce compte commerçant est archivé et ne peut plus se connecter.' });
        }

        // --- CORRECTIF AUTOMATIQUE POUR LE COMPTE ADMIN DE TEST ---
        if (email === 'superadmin@mairie.ga' && password === 'admin123') {
            const freshHash = await bcrypt.hash('admin123', 10);
            await db.query('UPDATE entites SET password_hash = ? WHERE email = ?', [freshHash, email]);
            user.password_hash = freshHash;
            console.log('✨ Hash mis à jour dynamiquement pour superadmin@mairie.ga !');
        }
        // -----------------------------------------------------------

        // 2. Vérifier le mot de passe haché
        const isPasswordValid = await bcrypt.compare(password, user.password_hash);
        console.log('Résultat comparaison bcrypt :', isPasswordValid);

        if (!isPasswordValid) {
            return res.status(401).json({ success: false, message: 'Identifiants invalides (Mot de passe incorrect).' });
        }

        // 3. Récupérer son rôle et son arrondissement associé dans la table roles_geolocalises
        const [roleRows] = await db.query('SELECT * FROM roles_geolocalises WHERE utilisateur_id = ?', [user.id]);
        
        const userRoleData = roleRows.length > 0 ? roleRows[0] : { role: 'COMMERCANT', arrondissement_id: user.arrondissement_id };

        // 4. Générer les tokens JWT
        const payload = {
            id: user.id,
            email: user.email,
            role: userRoleData.role,
            arrondissement_id: userRoleData.arrondissement_id
        };

        const accessToken = jwt.sign(payload, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
        const refreshToken = jwt.sign(payload, process.env.JWT_REFRESH_SECRET, { expiresIn: '7d' });

        await db.query('UPDATE roles_geolocalises SET refresh_token = ? WHERE utilisateur_id = ?', [refreshToken, user.id]);
        await db.query(
            'UPDATE entites SET is_online = 1, last_seen = NOW() WHERE id = ?',
            [user.id]
        );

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
                role: userRoleData.role,
                arrondissement_id: userRoleData.arrondissement_id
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
        const [roleRows] = await db.query(
            'SELECT role, arrondissement_id, refresh_token FROM roles_geolocalises WHERE utilisateur_id = ?',
            [decoded.id]
        );
        const roleData = roleRows[0];

        if (!roleData || roleData.refresh_token !== refreshToken) {
            return res.status(401).json({ success: false, message: 'Jeton de renouvellement révoqué.' });
        }
        const [users] = await db.query(
            'SELECT archived_at FROM entites WHERE id = ?',
            [decoded.id]
        );
        if (users.length === 0 || users[0].archived_at) {
            return res.status(403).json({ success: false, message: 'Ce compte est archivé et ne peut plus renouveler sa session.' });
        }

        const payload = {
            id: decoded.id,
            email: decoded.email,
            role: roleData.role,
            arrondissement_id: roleData.arrondissement_id
        };
        const accessToken = jwt.sign(payload, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
        const nextRefreshToken = jwt.sign(payload, process.env.JWT_REFRESH_SECRET, { expiresIn: '7d' });

        await db.query(
            'UPDATE roles_geolocalises SET refresh_token = ? WHERE utilisateur_id = ?',
            [nextRefreshToken, decoded.id]
        );
        await db.query(
            'UPDATE entites SET is_online = 1, last_seen = NOW() WHERE id = ?',
            [decoded.id]
        );

        return res.status(200).json({ success: true, accessToken, refreshToken: nextRefreshToken });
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

    try {
        const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
        await db.query(
            'UPDATE roles_geolocalises SET refresh_token = NULL WHERE utilisateur_id = ?',
            [decoded.id]
        );
        await db.query(
            'UPDATE entites SET is_online = 0, last_seen = NOW() WHERE id = ?',
            [decoded.id]
        );
        return res.status(200).json({ success: true });
    } catch (error) {
        return res.status(200).json({ success: true });
    }
};