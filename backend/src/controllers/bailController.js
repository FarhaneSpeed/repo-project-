const db = require('../config/db');

// Récupérer la liste des baux + historique enrichi (locataire, local, dates début/fin)
exports.getAllBaux = async (req, res) => {
    try {
        const { local_id, commercant_id, statut } = req.query;
        const isAgent = String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';

        let query = `
            SELECT 
                b.id,
                b.reference_bail,
                b.commercant_id,
                b.local_id,
                b.date_debut,
                b.date_fin,
                b.loyer_mensuel,
                b.statut,
                b.signature_admin,
                b.signature_commercant,
                b.signe_admin_le,
                b.signe_commercant_le,
                b.signature_admin_par,
                b.motif_resiliation,
                b.contrat_titre,
                b.contrat_contenu,
                b.created_by,
                b.created_at,
                e.nom AS commercant_nom,
                e.prenom AS commercant_prenom,
                e.email AS commercant_email,
                e.telephone AS commercant_telephone,
                e.nom_commercial AS commercant_enseigne,
                admin_signer.nom AS admin_signature_nom,
                admin_signer.prenom AS admin_signature_prenom,
                l.nom AS local_nom,
                l.type_local AS local_type,
                l.statut AS local_statut,
                l.arrondissement_id AS arrondissement_id,
                a.nom AS arrondissement_nom
            FROM baux b
            LEFT JOIN entites e ON b.commercant_id = e.id
            LEFT JOIN entites admin_signer ON b.signature_admin_par = admin_signer.id
            LEFT JOIN locaux_municipaux l ON b.local_id = l.id
            LEFT JOIN arrondissements a ON l.arrondissement_id = a.id
            WHERE 1 = 1
        `;
        const params = [];

        if (local_id) {
            query += ' AND b.local_id = ?';
            params.push(local_id);
        }
        if (commercant_id) {
            query += ' AND b.commercant_id = ?';
            params.push(commercant_id);
        }
        if (statut && statut !== 'ALL') {
            query += ' AND b.statut = ?';
            params.push(statut);
        }
        if (isAgent) {
            query += ' AND l.arrondissement_id = ?';
            params.push(req.user.arrondissement_id);
        }

        query += ' ORDER BY b.date_debut DESC, b.id DESC';

        const [rows] = await db.query(query, params);
        res.status(200).json({ success: true, data: rows, baux: rows });
    } catch (error) {
        console.error('Erreur récupération baux :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur : ' + error.message });
    }
};

// Mettre à jour les dates de début / fin et le loyer d'un bail
exports.updateBailDates = async (req, res) => {
    try {
        const { id } = req.params;
        const { date_debut, date_fin, loyer_mensuel } = req.body;

        if (!date_debut) {
            return res.status(400).json({ success: false, message: 'La date de début est obligatoire.' });
        }
        if (date_fin && new Date(date_fin) < new Date(date_debut)) {
            return res.status(400).json({ success: false, message: 'La date de fin ne peut pas être antérieure à la date de début.' });
        }

        const [existingBaux] = await db.query(
            `SELECT b.signature_admin, b.signature_commercant, l.arrondissement_id
             FROM baux b
             LEFT JOIN locaux_municipaux l ON l.id = b.local_id
             WHERE b.id = ?`,
            [id]
        );
        if (existingBaux.length === 0) {
            return res.status(404).json({ success: false, message: 'Bail introuvable.' });
        }
        if (String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL' &&
            Number(existingBaux[0].arrondissement_id) !== Number(req.user.arrondissement_id)) {
            return res.status(403).json({ success: false, message: 'Accès refusé. Ressource hors de votre arrondissement.' });
        }
        if (existingBaux[0].signature_admin || existingBaux[0].signature_commercant) {
            return res.status(409).json({
                success: false,
                message: 'Les dates ne peuvent pas être modifiées après la signature du contrat.'
            });
        }

        const updates = ['date_debut = ?', 'date_fin = ?'];
        const params = [date_debut, date_fin || null];

        if (loyer_mensuel !== undefined && loyer_mensuel !== '') {
            const rent = Number(loyer_mensuel);
            if (!Number.isFinite(rent) || rent < 0) {
                return res.status(400).json({ success: false, message: 'Le loyer mensuel doit être un nombre positif.' });
            }
            updates.push('loyer_mensuel = ?');
            params.push(rent);
        }

        params.push(id);

        const [result] = await db.query(
            `UPDATE baux SET ${updates.join(', ')} WHERE id = ?`,
            params
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Bail introuvable.' });
        }

        return res.status(200).json({ success: true, message: 'Dates du bail mises à jour avec succès.' });
    } catch (error) {
        console.error('Erreur mise à jour dates bail :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur.' });
    }
};

// Supprimer un bail par son ID (et libérer le local si aucun autre bail ACTIF n'y est rattaché)
exports.deleteBail = async (req, res) => {
    const bailId = req.params.id;

    if (!bailId) {
        return res.status(400).json({ success: false, message: 'Identifiant du bail manquant.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [leases] = await connection.query(
            `SELECT b.local_id, b.statut, b.signature_admin, b.signature_commercant,
                    l.arrondissement_id
             FROM baux b
             LEFT JOIN locaux_municipaux l ON l.id = b.local_id
             WHERE b.id = ? FOR UPDATE`,
            [bailId]
        );

        if (!leases.length) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Bail introuvable.' });
        }
        if (String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL' &&
            Number(leases[0].arrondissement_id) !== Number(req.user.arrondissement_id)) {
            await connection.rollback();
            return res.status(403).json({ success: false, message: 'Accès refusé. Ressource hors de votre arrondissement.' });
        }

        if (leases[0].statut === 'ACTIF' || leases[0].statut === 'RESILIE' ||
            leases[0].signature_admin || leases[0].signature_commercant) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Un bail signé ou déjà attribué ne peut pas être supprimé. Résiliez-le avec un motif pour conserver son historique.'
            });
        }

        const localId = leases[0].local_id;

        const [result] = await connection.query('DELETE FROM baux WHERE id = ?', [bailId]);

        if (result.affectedRows === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Bail introuvable.' });
        }

        if (localId) {
            const [activeLeases] = await connection.query(
                `SELECT id FROM baux
                 WHERE local_id = ? AND statut IN ('ACTIF', 'EN_ATTENTE')
                 LIMIT 1`,
                [localId]
            );
            if (!activeLeases.length) {
                await connection.query(
                    'UPDATE locaux_municipaux SET statut = ? WHERE id = ?',
                    ['DISPONIBLE', localId]
                );
            }
        }

        await connection.commit();
        return res.status(200).json({ success: true, message: 'Bail supprimé avec succès.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur suppression bail :', error.message);
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                success: false,
                message: 'Impossible de supprimer ce bail car d’autres enregistrements y sont liés.'
            });
        }
        return res.status(500).json({ success: false, message: 'Erreur serveur : ' + error.message });
    } finally {
        if (connection) connection.release();
    }
};

exports.createBail = async (req, res) => {
    const {
        commercant_id,
        demande_local_id,
        local_id,
        date_debut,
        date_fin,
        loyer_mensuel,
        contrat_titre,
        contrat_contenu
    } = req.body;

    if (!commercant_id || !demande_local_id || !local_id || !date_debut || loyer_mensuel === undefined || loyer_mensuel === '') {
        return res.status(400).json({ success: false, message: 'Une demande de local approuvée, le commerçant, le local, la date de début et le loyer sont obligatoires.' });
    }

    if (date_fin && new Date(date_fin) < new Date(date_debut)) {
        return res.status(400).json({ success: false, message: 'La date de fin ne peut pas être antérieure à la date de début.' });
    }

    const rent = Number(loyer_mensuel);
    if (!Number.isFinite(rent) || rent < 0) {
        return res.status(400).json({ success: false, message: 'Le loyer mensuel doit être un nombre positif.' });
    }
    if ((contrat_titre && String(contrat_titre).length > 200) ||
        (contrat_contenu && String(contrat_contenu).length > 50000)) {
        return res.status(400).json({ success: false, message: 'Le titre ou le contenu du contrat dépasse la limite autorisée.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [demandes] = await connection.query(
            `SELECT id, commercant_id, local_id, statut
             FROM demandes_locaux
             WHERE id = ? FOR UPDATE`,
            [demande_local_id]
        );
        const demande = demandes[0];
        if (!demande || demande.statut !== 'APPROUVEE' ||
            Number(demande.commercant_id) !== Number(commercant_id) ||
            Number(demande.local_id) !== Number(local_id)) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Un bail ne peut être créé que pour le commerçant et le local d’une demande approuvée.'
            });
        }

        const [merchants] = await connection.query(
            'SELECT id FROM entites WHERE id = ? AND archived_at IS NULL FOR UPDATE',
            [commercant_id]
        );
        if (merchants.length === 0) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Impossible de créer un bail pour un compte commerçant archivé.'
            });
        }

        const [existingBaux] = await connection.query(
            'SELECT id FROM baux WHERE demande_local_id = ? LIMIT 1',
            [demande_local_id]
        );
        if (existingBaux.length) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Cette demande a déjà été utilisée pour créer un bail.' });
        }

        const [locals] = await connection.query(
            'SELECT arrondissement_id, statut FROM locaux_municipaux WHERE id = ? FOR UPDATE',
            [local_id]
        );
        const local = locals[0];

        if (!local) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Local municipal introuvable.' });
        }

        if (req.user.role === 'AGENT_MUNICIPAL' && Number(local.arrondissement_id) !== Number(req.user.arrondissement_id)) {
            await connection.rollback();
            return res.status(403).json({ success: false, message: 'Accès refusé. Ressource hors de votre arrondissement.' });
        }

        if (local.statut !== 'DISPONIBLE') {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Ce local n’est plus disponible.' });
        }

        const reference = `BAIL-${Date.now()}`;
        const [result] = await connection.query(
            `INSERT INTO baux
             (reference_bail, commercant_id, local_id, date_debut, date_fin, loyer_mensuel,
              statut, created_by, contrat_titre, contrat_contenu, demande_local_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                reference,
                commercant_id,
                local_id,
                date_debut,
                date_fin || null,
                rent,
                'EN_ATTENTE',
                req.user.id,
                contrat_titre ? String(contrat_titre).trim() : null,
                contrat_contenu ? String(contrat_contenu).trim() : null,
                demande_local_id
            ]
        );
        await connection.query(
            'UPDATE locaux_municipaux SET statut = ? WHERE id = ?',
            ['OCCUPE', local_id]
        );
        await connection.commit();

        return res.status(201).json({
            success: true,
            message: 'Contrat créé. Il doit être signé par le Super-Admin puis par le commerçant avant que le local soit officiellement attribué.',
            data: { id: result.insertId, reference_bail: reference }
        });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur création bail :', error.message);
        if (error.code === 'ER_NO_REFERENCED_ROW_2') {
            return res.status(400).json({ success: false, message: 'Le commerçant ou le local spécifié n’existe pas.' });
        }
        return res.status(500).json({ success: false, message: 'Erreur serveur lors de la création du bail.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.updateBailStatus = async (req, res) => {
    const { statut } = req.body;
    const motifResiliation = String(req.body.motif_resiliation || '').trim();

    if (statut !== 'RESILIE') {
        return res.status(400).json({ success: false, message: 'Le statut du bail est déterminé par les signatures et ne peut pas être modifié manuellement.' });
    }
    if (motifResiliation.length < 10 || motifResiliation.length > 2000) {
        return res.status(400).json({ success: false, message: 'La raison de résiliation doit comporter entre 10 et 2 000 caractères.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [leases] = await connection.query(
            `SELECT local_id, commercant_id, reference_bail, statut,
                    signature_admin, signature_commercant
             FROM baux WHERE id = ? FOR UPDATE`,
            [req.params.id]
        );
        if (!leases.length) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Bail introuvable.' });
        }

        if (leases[0].statut !== 'ACTIF' ||
            !leases[0].signature_admin ||
            !leases[0].signature_commercant) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Seul un bail actif signé par les deux parties peut être résilié.'
            });
        }

        await connection.query(
            `UPDATE baux
             SET statut = 'RESILIE', date_fin = CURDATE(), motif_resiliation = ?
             WHERE id = ?`,
            [motifResiliation, req.params.id]
        );

        const referenceBail = leases[0].reference_bail || `BAIL-${req.params.id}`;
        const [messageResult] = await connection.query(
            `INSERT INTO municipal_messages
             (sender_id, bail_id, title, body, message_type, created_at)
             VALUES (?, ?, ?, ?, 'MESSAGE', NOW())`,
            [
                req.user.id,
                req.params.id,
                `Résiliation du contrat de bail — ${referenceBail}`,
                `Le Super-Admin a résilié le contrat de bail ${referenceBail}.\n\nMotif de résiliation :\n${motifResiliation}`
            ]
        );
        await connection.query(
            `INSERT INTO municipal_message_recipients (message_id, recipient_id)
             VALUES (?, ?)`,
            [messageResult.insertId, leases[0].commercant_id]
        );

        const [otherLeases] = await connection.query(
            `SELECT id FROM baux
             WHERE local_id = ? AND statut IN ('ACTIF', 'EN_ATTENTE') AND id <> ?
             LIMIT 1`,
            [leases[0].local_id, req.params.id]
        );
        if (leases[0].local_id && otherLeases.length === 0) {
            await connection.query(
                'UPDATE locaux_municipaux SET statut = ? WHERE id = ?',
                ['DISPONIBLE', leases[0].local_id]
            );
        }

        await connection.commit();
        return res.status(200).json({
            success: true,
            message: 'Bail résilié. Toute nouvelle attribution nécessite un nouveau contrat signé par les deux parties.'
        });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur mise à jour statut bail :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur lors de la mise à jour du bail.' });
    } finally {
        if (connection) connection.release();
    }
};

// --- CONTRATS TYPES ---

exports.getContratsTypes = async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM contrats_types ORDER BY id ASC');
        return res.status(200).json({ success: true, data: rows });
    } catch (error) {
        console.error('Erreur récupération contrats types :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur.' });
    }
};

exports.createContratType = async (req, res) => {
    try {
        const { titre, type_local, duree_mois_defaut, preavis_mois, contenu_template } = req.body;
        if (!titre || !contenu_template) {
            return res.status(400).json({ success: false, message: 'Le titre et le contenu du modèle sont obligatoires.' });
        }
        const [result] = await db.query(
            'INSERT INTO contrats_types (titre, type_local, duree_mois_defaut, preavis_mois, contenu_template) VALUES (?, ?, ?, ?, ?)',
            [titre, type_local || 'TOUS', Number(duree_mois_defaut) || 12, Number(preavis_mois) || 3, contenu_template]
        );
        return res.status(201).json({
            success: true,
            message: 'Modèle de contrat type créé.',
            data: { id: result.insertId }
        });
    } catch (error) {
        console.error('Erreur création contrat type :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur.' });
    }
};

exports.updateContratType = async (req, res) => {
    try {
        const { id } = req.params;
        const { titre, type_local, duree_mois_defaut, preavis_mois, contenu_template } = req.body;
        if (!titre || !contenu_template) {
            return res.status(400).json({ success: false, message: 'Le titre et le contenu du modèle sont obligatoires.' });
        }
        const [result] = await db.query(
            'UPDATE contrats_types SET titre = ?, type_local = ?, duree_mois_defaut = ?, preavis_mois = ?, contenu_template = ? WHERE id = ?',
            [titre, type_local || 'TOUS', Number(duree_mois_defaut) || 12, Number(preavis_mois) || 3, contenu_template, id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Modèle de contrat introuvable.' });
        }
        return res.status(200).json({ success: true, message: 'Modèle de contrat type mis à jour.' });
    } catch (error) {
        console.error('Erreur mise à jour contrat type :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur.' });
    }
};