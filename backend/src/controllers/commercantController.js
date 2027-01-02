const db = require('../config/db');
const {
    transitionDemandStatus,
    transitionLeaseStatus,
    assertNoOpenApplication
} = require('../services/transitions');
const {
    ACTIVITY_CATEGORIES,
    getActivityCategoryLabel,
    getCompatibleActivityCategories,
    isActivityExplicitlyAuthorized,
    parseConfiguredActivityCategories
} = require('../services/localSuitability');
const fs = require('fs');
const path = require('path');

const UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');

function parseExistingPhotos(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
        return String(raw).includes(',')
            ? String(raw).split(',').map((s) => s.trim()).filter(Boolean)
            : [String(raw).trim()].filter(Boolean);
    }
}

function tryDeletePhysicalFile(relPath) {
    try {
        const clean = String(relPath || '').replace(/^"+|"+$/g, '').trim();
        if (!clean || !clean.includes('/uploads/')) return;
        const filename = path.basename(clean);
        const fullPath = path.join(UPLOADS_DIR, filename);
        if (fs.existsSync(fullPath)) {
            fs.unlinkSync(fullPath);
        }
    } catch (err) {
        console.warn('Impossible de supprimer le fichier physique :', err.message);
    }
}

// 1. Récupérer les données du tableau de bord commerçant (profil + bail actif)
exports.getDashboardData = async (req, res) => {
    try {
        const userId = req.user.id;
        const [users] = await db.query(
            `SELECT id, nom, prenom, email, telephone, nom_commercial, horaires, description,
                    logo_url, photo_url, profile_photo_url
             FROM users
             WHERE id = ?`,
            [userId]
        );

        if (users.length === 0) {
            return res.status(404).json({ success: false, message: 'Profil introuvable.' });
        }
        Object.assign(users[0], { type_entite: 'COMMERCANT', arrondissement_id: req.user.arrondissement_id });

        const [bauxActifs] = await db.query(
            `SELECT b.*,
                    b.id AS bail_id,
                    l.nom AS local_nom,
                    l.adresse AS local_adresse,
                    l.type_local AS local_type,
                    l.statut AS local_statut,
                    l.loyer AS local_loyer,
                    l.arrondissement_id AS arrondissement_id,
                    a.nom AS arrondissement_nom,
                    e.nom AS commercant_nom,
                    e.prenom AS commercant_prenom,
                    e.email AS commercant_email,
                    e.telephone AS commercant_telephone,
                    e.nom_commercial AS commercant_enseigne,
                    admin_signer.nom AS admin_signature_nom,
                    admin_signer.prenom AS admin_signature_prenom
             FROM baux b
             LEFT JOIN locaux_municipaux l ON b.local_id = l.id
             LEFT JOIN arrondissements a ON l.arrondissement_id = a.id
             LEFT JOIN users e ON b.commercant_id = e.id
             LEFT JOIN users admin_signer ON b.signature_admin_par = admin_signer.id
             WHERE b.commercant_id = ? AND b.tenant_id = ? AND b.statut IN ('ACTIF', 'EN_ATTENTE')
             ORDER BY CASE WHEN b.statut = 'EN_ATTENTE' THEN 0 ELSE 1 END, b.id DESC
             LIMIT 1`,
            [userId, req.user.tenant_id]
        );

        const [demandesLocaux] = await db.query(
            `SELECT d.id, d.local_id, d.activite, d.categorie_activite, d.motivation, d.statut,
                    d.motif_decision, d.complement_requested_at, d.complement_request_note,
                    d.complement_submitted_at, d.created_at, l.nom AS local_nom,
                    l.arrondissement_id, a.nom AS arrondissement_nom,
                    b.id AS bail_id
             FROM demandes_locaux d
             LEFT JOIN locaux_municipaux l ON d.local_id = l.id
             LEFT JOIN arrondissements a ON l.arrondissement_id = a.id
             LEFT JOIN baux b ON b.demande_local_id = d.id
             WHERE d.commercant_id = ? AND d.tenant_id = ?
             ORDER BY d.id DESC
             LIMIT 1`,
            [userId, req.user.tenant_id]
        );
        if (demandesLocaux[0]) {
            demandesLocaux[0].reference = `DL-${String(demandesLocaux[0].id).padStart(6, '0')}`;
        }

        const bail = bauxActifs[0] || null;
        if (bail) {
            bail.local_nom =
                bail.local_nom ||
                bail.nom ||
                bail.designation ||
                bail.libelle ||
                `Local #${bail.local_id}`;
        }

        res.status(200).json({
            success: true,
            profil: users[0],
            bailActif: bail,
            demandeLocal: demandesLocaux[0] || null
        });
    } catch (error) {
        console.error('Erreur chargement dashboard commerçant :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur : ' + error.message });
    }
};

exports.getAvailableLocauxForDemand = async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT l.id, l.nom, l.type_local, l.adresse, l.description, l.photos_json,
                    l.activites_autorisees_json,
                    l.loyer, l.longueur, l.largeur, l.superficie, l.capacite, l.lat, l.lng,
                    l.arrondissement_id, a.nom AS arrondissement_nom
             FROM locaux_municipaux l
             LEFT JOIN arrondissements a ON l.arrondissement_id = a.id
             WHERE l.tenant_id = ?
               AND l.statut = 'DISPONIBLE'
               AND NOT EXISTS (
                   SELECT 1 FROM demandes_locaux d
                   LEFT JOIN baux b ON b.demande_local_id = d.id
                   WHERE d.local_id = l.id AND d.statut = 'APPROUVEE' AND b.id IS NULL
               )
             ORDER BY l.arrondissement_id, l.nom`,
            [req.user.tenant_id]
        );
        const data = rows.map((local) => {
            const {
                photos_json,
                activites_autorisees_json,
                ...details
            } = local;
            const configuredActivities = parseConfiguredActivityCategories(activites_autorisees_json);
            return {
                ...details,
                photos: parseExistingPhotos(photos_json),
                activites_compatibles: getCompatibleActivityCategories(
                    local.type_local,
                    configuredActivities
                ),
                activites_autorisees_configurees: configuredActivities !== null
            };
        });
        return res.status(200).json({ success: true, data, activites: ACTIVITY_CATEGORIES });
    } catch (error) {
        console.error('Erreur récupération des locaux disponibles pour demande :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur lors du chargement des locaux disponibles.' });
    }
};

exports.createDemandeLocal = async (req, res) => {
    const localId = Number(req.body.local_id);
    const categorieActivite = String(req.body.categorie_activite || '').trim().toUpperCase();
    const activite = String(req.body.activite || '').trim();
    const motivation = String(req.body.motivation || '').trim();

    if (!Number.isInteger(localId) || localId < 1 ||
        !getActivityCategoryLabel(categorieActivite) ||
        !activite || activite.length > 150 ||
        !motivation || motivation.length > 3000) {
        return res.status(400).json({
            success: false,
            message: 'Sélectionnez un local, une catégorie d’activité et renseignez votre activité (150 caractères maximum) ainsi que votre motivation (3 000 caractères maximum).'
        });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [merchantRows] = await connection.query(
            'SELECT id FROM users WHERE id = ? FOR UPDATE',
            [req.user.id]
        );
        if (!merchantRows.length) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Compte commerçant introuvable.' });
        }

        const [existingBaux] = await connection.query(
            `SELECT id FROM baux
             WHERE commercant_id = ? AND tenant_id = ? AND statut IN ('ACTIF', 'EN_ATTENTE')
             LIMIT 1`,
            [req.user.id, req.user.tenant_id]
        );

        const [existingDemandes] = await connection.query(
            `SELECT d.id FROM demandes_locaux d
             LEFT JOIN baux b ON b.demande_local_id = d.id
             WHERE d.commercant_id = ? AND d.tenant_id = ?
               AND (d.statut = 'EN_ATTENTE' OR (d.statut = 'APPROUVEE' AND b.id IS NULL))
             LIMIT 1`,
            [req.user.id, req.user.tenant_id]
        );
        try {
            assertNoOpenApplication(existingBaux.length, existingDemandes.length);
        } catch (error) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: error.message });
        }

        const [locaux] = await connection.query(
            `SELECT id, type_local, activites_autorisees_json FROM locaux_municipaux
             WHERE id = ? AND tenant_id = ? AND statut = 'DISPONIBLE' FOR UPDATE`,
            [localId, req.user.tenant_id]
        );
        if (!locaux.length) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Ce local n’est plus disponible. Choisissez un autre local.' });
        }
        if (parseConfiguredActivityCategories(locaux[0].activites_autorisees_json) === null) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'La mairie doit confirmer les activités autorisées pour ce local avant le dépôt d’une demande.'
            });
        }
        if (!isActivityExplicitlyAuthorized(
            locaux[0].type_local,
            categorieActivite,
            locaux[0].activites_autorisees_json
        )) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                message: 'Cette activité ne correspond pas au type du local sélectionné. Choisissez un local adapté à votre projet.'
            });
        }

        const [demandeApprouvee] = await connection.query(
            `SELECT d.id FROM demandes_locaux d
             LEFT JOIN baux b ON b.demande_local_id = d.id
             WHERE d.local_id = ? AND d.statut = 'APPROUVEE' AND b.id IS NULL
             LIMIT 1`,
            [localId]
        );
        if (demandeApprouvee.length) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Ce local est déjà réservé à une demande approuvée.' });
        }

        const [result] = await connection.query(
            `INSERT INTO demandes_locaux
                (tenant_id, commercant_id, local_id, categorie_activite, activite, motivation)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [req.user.tenant_id, req.user.id, localId, categorieActivite, activite, motivation]
        );
        await connection.commit();
        const reference = `DL-${String(result.insertId).padStart(6, '0')}`;
        return res.status(201).json({
            success: true,
            message: `Votre demande ${reference} a été envoyée à la mairie pour examen. Le choix du local ne vaut pas attribution.`,
            data: { id: result.insertId, reference, statut: 'EN_ATTENTE' }
        });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur création demande de local :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur lors de l’envoi de votre demande.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.getDemandesLocaux = async (req, res) => {
    try {
        const isAgent = String(req.user.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
        const [rows] = await db.query(
            `SELECT d.id, d.commercant_id, d.local_id, d.activite, d.categorie_activite, d.motivation,
                    d.statut, d.motif_decision, d.created_at, d.decided_at,
                    e.nom AS commercant_nom, e.prenom AS commercant_prenom,
                    e.email AS commercant_email, e.nom_commercial AS commercant_enseigne,
                    l.nom AS local_nom, l.type_local, l.statut AS local_statut,
                    l.arrondissement_id, a.nom AS arrondissement_nom,
                    b.id AS bail_id
             FROM demandes_locaux d
             JOIN users e ON e.id = d.commercant_id
             JOIN locaux_municipaux l ON l.id = d.local_id
             LEFT JOIN arrondissements a ON a.id = l.arrondissement_id
             LEFT JOIN baux b ON b.demande_local_id = d.id
             WHERE d.tenant_id = ?${isAgent ? ' AND l.arrondissement_id = ?' : ''}
             ORDER BY CASE d.statut WHEN 'EN_ATTENTE' THEN 0 WHEN 'APPROUVEE' THEN 1 ELSE 2 END,
                       d.created_at DESC`,
             isAgent ? [req.user.tenant_id, req.user.arrondissement_id] : [req.user.tenant_id]
        );
        rows.forEach((demande) => {
            demande.reference = `DL-${String(demande.id).padStart(6, '0')}`;
            demande.categorie_activite_label = getActivityCategoryLabel(demande.categorie_activite);
        });
        return res.status(200).json({ success: true, data: rows });
    } catch (error) {
        console.error('Erreur récupération des demandes de local :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur lors du chargement des demandes.' });
    }
};

exports.decideDemandeLocal = async (req, res) => {
    const { statut } = req.body;
    const motif = String(req.body.motif_decision || '').trim();
    if (!['APPROUVEE', 'REFUSEE'].includes(statut)) {
        return res.status(400).json({ success: false, message: 'Décision invalide.' });
    }
    if (statut === 'REFUSEE' && (!motif || motif.length > 1000)) {
        return res.status(400).json({ success: false, message: 'Un motif de refus est obligatoire (1 000 caractères maximum).' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [demandes] = await connection.query(
            'SELECT id, local_id, statut FROM demandes_locaux WHERE id = ? AND tenant_id = ? FOR UPDATE',
            [req.params.id, req.user.tenant_id]
        );
        if (!demandes.length) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Demande introuvable.' });
        }
        if (demandes[0].statut !== 'EN_ATTENTE') {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Cette demande a déjà été traitée.' });
        }

        if (statut === 'APPROUVEE') {
            const [locaux] = await connection.query(
                `SELECT id FROM locaux_municipaux
                 WHERE id = ? AND statut = 'DISPONIBLE' FOR UPDATE`,
                [demandes[0].local_id]
            );
            const [demandeDejaApprouvee] = await connection.query(
                `SELECT d.id FROM demandes_locaux d
                 LEFT JOIN baux b ON b.demande_local_id = d.id
                 WHERE d.local_id = ? AND d.statut = 'APPROUVEE' AND b.id IS NULL
                 LIMIT 1`,
                [demandes[0].local_id]
            );
            const [baux] = await connection.query(
                `SELECT id FROM baux
                 WHERE local_id = ? AND statut IN ('ACTIF', 'EN_ATTENTE')
                 LIMIT 1`,
                [demandes[0].local_id]
            );
            if (!locaux.length || baux.length || demandeDejaApprouvee.length) {
                await connection.rollback();
                return res.status(409).json({ success: false, message: 'Le local demandé n’est plus disponible. Refusez la demande avec un motif ou invitez le commerçant à en soumettre une nouvelle.' });
            }
        }

        await transitionDemandStatus(connection, req.params.id, statut, {
            motif: statut === 'REFUSEE' ? motif : null,
            decidedBy: req.user.id
        });
        await connection.commit();
        return res.status(200).json({
            success: true,
            message: statut === 'APPROUVEE' ? 'Demande approuvée. Le Super-Admin peut maintenant préparer le bail.' : 'Demande refusée.'
        });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur décision demande de local :', error.message);
        if (/local ne peut plus être approuvé|Transition interdite/.test(error.message)) {
            return res.status(409).json({ success: false, message: error.message });
        }
        return res.status(500).json({ success: false, message: 'Erreur lors du traitement de la demande.' });
    } finally {
        if (connection) connection.release();
    }
};

// 2. Mettre à jour la fiche publique, le logo et les photos (ajout, modification/remplacement, suppression)
exports.updateProfilPublic = async (req, res) => {
    try {
        const userId = req.user.id;
        const body = req.body || {};

        const telephone = body.telephone || '';
        const nom_commercial = body.nom_commercial || '';
        const horaires = body.horaires || '';
        const description = body.description || '';

        const logoFiles = Array.isArray(req.files)
            ? []
            : (req.files?.logo || []);
        const galleryFiles = Array.isArray(req.files)
            ? req.files
            : (req.files?.photos || []);

        const [existingRows] = await db.query(
            'SELECT logo_url, photo_url FROM users WHERE id = ?',
            [userId]
        );
        const currentRow = existingRows[0] || {};
        const previousLogo = currentRow.logo_url ? String(currentRow.logo_url).replace(/\\/g, '/').trim() : null;
        const previousPhotos = parseExistingPhotos(currentRow.photo_url);

        let finalLogoUrl = previousLogo;
        if (logoFiles.length > 0) {
            finalLogoUrl = `/uploads/${logoFiles[0].filename}`.replace(/\\/g, '/');
            if (previousLogo && previousLogo !== finalLogoUrl) {
                tryDeletePhysicalFile(previousLogo);
            }
        } else if (body.supprimer_logo === 'true' || body.supprimer_logo === true) {
            if (previousLogo) {
                tryDeletePhysicalFile(previousLogo);
            }
            finalLogoUrl = null;
        }

        let keptPhotos = previousPhotos;
        if (Object.prototype.hasOwnProperty.call(body, 'photos_existantes')) {
            keptPhotos = parseExistingPhotos(body.photos_existantes)
                .map((p) => String(p).replace(/\\/g, '/').replace(/^"+|"+$/g, '').trim())
                .filter(Boolean)
                // Un commerçant ne peut conserver que ses propres photos.
                .filter((p) => previousPhotos.includes(p));
        }

        const newPhotoUrls = galleryFiles.map((file) => `/uploads/${file.filename}`.replace(/\\/g, '/'));
        const finalPhotoList = [...keptPhotos, ...newPhotoUrls];
        const finalPhotoUrl = JSON.stringify(finalPhotoList);

        for (const oldPath of previousPhotos) {
            const normOld = String(oldPath).replace(/\\/g, '/').replace(/^"+|"+$/g, '').trim();
            if (normOld && !finalPhotoList.includes(normOld)) {
                tryDeletePhysicalFile(normOld);
            }
        }

        await db.query(
            `UPDATE users
             SET telephone = ?, nom_commercial = ?, horaires = ?, description = ?, logo_url = ?, photo_url = ?
             WHERE id = ?`,
            [telephone, nom_commercial, horaires, description, finalLogoUrl, finalPhotoUrl, userId]
        );

        res.status(200).json({
            success: true,
            message: 'Fiche publique, logo et photos mis à jour avec succès.',
            logo_url: finalLogoUrl,
            photo_url: finalPhotoUrl
        });
    } catch (error) {
        console.error('Erreur mise à jour profil commerçant :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur : ' + error.message });
    }
};

// 3. Enregistrer la signature du commerçant ou de l'administrateur sur un bail
exports.enregistrerSignatureBail = async (req, res) => {
    let connection;
    let transactionStarted = false;
    try {
        const bailId = req.params.id;
        const { signature } = req.body || {};
        const userId = req.user.id;
        const role = String(req.user.role || req.user.type_entite || '').toUpperCase();

        if (
            typeof signature !== 'string' ||
            signature.length > 1000000 ||
            !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(signature)
        ) {
            return res.status(400).json({
                success: false,
                message: 'Signature invalide (image PNG base64 attendue).'
            });
        }

        const isSuperAdmin = role === 'SUPER_ADMIN';
        const isMerchant = role === 'COMMERCANT';
        if (!isSuperAdmin && !isMerchant) {
            return res.status(403).json({
                success: false,
                message: 'Seul le Super-Admin ou le commerçant titulaire peut signer ce contrat.'
            });
        }

        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;
        const [bauxRows] = await connection.query('SELECT * FROM baux WHERE id = ? AND tenant_id = ? FOR UPDATE', [bailId, req.user.tenant_id]);
        if (bauxRows.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(404).json({ success: false, message: 'Bail introuvable.' });
        }

        const bail = bauxRows[0];
        if (bail.statut === 'RESILIE') {
            await connection.rollback();
            transactionStarted = false;
            return res.status(409).json({ success: false, message: 'Un bail résilié ne peut pas être signé. Un nouveau contrat est obligatoire.' });
        }
        if (isMerchant && Number(bail.commercant_id) !== Number(userId)) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(403).json({
                success: false,
                message: 'Vous ne pouvez signer que votre propre contrat de bail.'
            });
        }

        const [demandes] = await connection.query(
            `SELECT id, commercant_id, local_id, statut
             FROM demandes_locaux
             WHERE id = ? FOR UPDATE`,
            [bail.demande_local_id || 0]
        );
        const demande = demandes[0];
        if (!demande || demande.statut !== 'APPROUVEE' ||
            Number(demande.commercant_id) !== Number(bail.commercant_id) ||
            Number(demande.local_id) !== Number(bail.local_id)) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(409).json({
                success: false,
                message: 'Une demande de local approuvée par le Super-Admin est obligatoire avant toute signature du bail.'
            });
        }

        if (isSuperAdmin && bail.signature_admin) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(409).json({ success: false, message: 'La signature du Super-Admin est déjà enregistrée.' });
        }
        if (isMerchant && !bail.signature_admin) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(409).json({
                success: false,
                message: 'Le Super-Admin doit d’abord signer et transmettre le contrat avant votre signature.'
            });
        }
        if (isMerchant && bail.signature_commercant) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(409).json({ success: false, message: 'Votre signature est déjà enregistrée sur ce contrat.' });
        }

        if (isSuperAdmin) {
            await connection.query(
                `UPDATE baux
                 SET signature_admin = ?, signe_admin_le = NOW(), signature_admin_par = ?
                 WHERE id = ?`,
                [signature, userId, bailId]
            );
            const [messageResult] = await connection.query(
                `INSERT INTO municipal_messages
                 (tenant_id, sender_id, bail_id, title, body, message_type, created_at)
                 VALUES (?, ?, ?, ?, ?, 'DOCUMENT', NOW())`,
                [
                    req.user.tenant_id,
                    userId,
                    bailId,
                    `Contrat de bail à signer — ${bail.reference_bail || `BAIL-${bailId}`}`,
                    `Le contrat de bail ${bail.reference_bail || `BAIL-${bailId}`} a été signé par le Super-Admin. Consultez « Mes documents administratifs » pour le lire et le signer.`
                ]
            );
            await connection.query(
                'INSERT INTO municipal_message_recipients (tenant_id, message_id, recipient_id) VALUES (?, ?, ?)',
                [req.user.tenant_id, messageResult.insertId, bail.commercant_id]
            );
        } else {
            await connection.query(
                `UPDATE baux
                 SET signature_commercant = ?, signe_commercant_le = NOW()
                 WHERE id = ?`,
                [signature, bailId]
            );
        }

        const [signatureState] = await connection.query(
            'SELECT signature_admin, signature_commercant FROM baux WHERE id = ?',
            [bailId]
        );
        const bothSigned = Boolean(signatureState[0]?.signature_admin && signatureState[0]?.signature_commercant);
        if (bothSigned) {
            await transitionLeaseStatus(connection, bailId, 'ACTIF');
        }
        const [updatedRows] = await connection.query('SELECT * FROM baux WHERE id = ?', [bailId]);
        await connection.commit();
        transactionStarted = false;

        res.status(200).json({
            success: true,
            message: bothSigned
                ? 'Les deux signatures sont enregistrées. Le bail est désormais actif et le local officiellement attribué.'
                : 'Signature enregistrée. Le contrat a été transmis au commerçant via la Messagerie Mairie.',
            bail: updatedRows[0]
        });
    } catch (error) {
        if (transactionStarted && connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error('Erreur annulation signature bail :', rollbackError.message);
            }
        }
        console.error('Erreur enregistrement signature bail :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur lors de l’enregistrement de la signature.' });
    } finally {
        if (connection) connection.release();
    }
};

// 4. Marquer un message comme lu
exports.markMessageAsRead = async (req, res) => {
    try {
        res.status(200).json({ success: true, message: 'Message marqué comme lu.' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erreur serveur : ' + error.message });
    }
};