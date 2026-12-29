const db = require('../config/db');
const {
    transitionLeaseStatus,
    transitionLocalStatus,
    assertApprovedDemand,
    assertRentMatchesLocal,
    assertLeaseDatesEditable
} = require('../services/transitions');
const { recordAgentAction } = require('../utils/agentAudit');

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
            WHERE b.tenant_id = ?
        `;
        const params = [req.user.tenant_id];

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

// Mettre à jour les dates de début / fin d'un bail
exports.updateBailDates = async (req, res) => {
    let connection;
    try {
        const { id } = req.params;
        const { date_debut, date_fin } = req.body;

        if (Object.prototype.hasOwnProperty.call(req.body, 'loyer_mensuel')) {
            return res.status(400).json({
                success: false,
                message: 'Le loyer mensuel fixé pour le local ne peut pas être modifié.'
            });
        }

        if (!date_debut) {
            return res.status(400).json({ success: false, message: 'La date de début est obligatoire.' });
        }
        if (date_fin && new Date(date_fin) < new Date(date_debut)) {
            return res.status(400).json({ success: false, message: 'La date de fin ne peut pas être antérieure à la date de début.' });
        }

        connection = await db.getConnection();
        await connection.beginTransaction();
        const isAgent = String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
        const districtFilter = isAgent ? ' AND l.arrondissement_id = ?' : '';
        const [existingBaux] = await connection.query(
            `SELECT b.signature_admin, b.signature_commercant, b.date_debut, b.date_fin,
                    l.arrondissement_id
             FROM baux b
             LEFT JOIN locaux_municipaux l ON l.id = b.local_id
             WHERE b.id = ? AND b.tenant_id = ?${districtFilter} FOR UPDATE`,
            isAgent ? [id, req.user.tenant_id, req.user.arrondissement_id] : [id, req.user.tenant_id]
        );
        if (existingBaux.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Bail introuvable.' });
        }
        try {
            assertLeaseDatesEditable(existingBaux[0]);
        } catch (error) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: error.message });
        }

        const [result] = await connection.query(
            'UPDATE baux SET date_debut = ?, date_fin = ? WHERE id = ?',
            [date_debut, date_fin || null, id]
        );

        if (result.affectedRows === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Bail introuvable.' });
        }

        await recordAgentAction(connection, req, {
            action: 'BAIL_DATES_MODIFIEES',
            entityType: 'BAIL',
            entityId: Number(id),
            before: { date_debut: existingBaux[0].date_debut, date_fin: existingBaux[0].date_fin },
            after: { date_debut, date_fin: date_fin || null }
        });

        await connection.commit();
        return res.status(200).json({ success: true, message: 'Dates du bail mises à jour avec succès.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur mise à jour dates bail :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur.' });
    } finally {
        if (connection) connection.release();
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

        const isAgent = String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
        const districtFilter = isAgent ? ' AND l.arrondissement_id = ?' : '';
        const [leases] = await connection.query(
            `SELECT b.local_id, b.statut, b.signature_admin, b.signature_commercant,
                    l.arrondissement_id, l.statut AS local_statut
             FROM baux b
             LEFT JOIN locaux_municipaux l ON l.id = b.local_id
             WHERE b.id = ? AND b.tenant_id = ?${districtFilter} FOR UPDATE`,
            isAgent ? [bailId, req.user.tenant_id, req.user.arrondissement_id] : [bailId, req.user.tenant_id]
        );

        if (!leases.length) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Bail introuvable.' });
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
            if (!activeLeases.length && leases[0].local_statut !== 'DISPONIBLE') {
                await transitionLocalStatus(connection, localId, 'DISPONIBLE');
            }
        }

        await recordAgentAction(connection, req, {
            action: 'BAIL_BROUILLON_SUPPRIME',
            entityType: 'BAIL',
            entityId: Number(bailId),
            before: { statut: leases[0].statut, local_id: localId },
            after: null
        });
        await connection.commit();
        return res.status(200).json({ success: true, message: 'Bail supprimé avec succès.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur suppression bail :', error.message);
        if (/Transition interdite|bail en attente ou actif|local introuvable/.test(error.message)) {
            return res.status(409).json({ success: false, message: error.message });
        }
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
    if (Object.prototype.hasOwnProperty.call(req.body, 'loyer_mensuel')) {
        return res.status(400).json({
            success: false,
            message: 'Le loyer mensuel fixé pour le local ne peut pas être modifié.'
        });
    }

    const {
        commercant_id,
        demande_local_id,
        local_id,
        date_debut,
        date_fin,
        contrat_titre,
        contrat_contenu
    } = req.body;

    if (!commercant_id || !demande_local_id || !local_id || !date_debut) {
        return res.status(400).json({ success: false, message: 'Une demande de local approuvée, le commerçant, le local et la date de début sont obligatoires.' });
    }

    if (date_fin && new Date(date_fin) < new Date(date_debut)) {
        return res.status(400).json({ success: false, message: 'La date de fin ne peut pas être antérieure à la date de début.' });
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
             WHERE id = ? AND tenant_id = ? FOR UPDATE`,
            [demande_local_id, req.user.tenant_id]
        );
        const demande = demandes[0];
        try {
            assertApprovedDemand(demande, commercant_id, local_id);
        } catch (error) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: error.message
            });
        }

        const [merchants] = await connection.query(
            `SELECT e.id FROM entites e
             JOIN tenant_memberships m ON m.user_id = e.id
             WHERE e.id = ? AND e.archived_at IS NULL AND m.tenant_id = ?
               AND m.role = 'COMMERCANT' AND m.statut = 'ACTIVE' FOR UPDATE`,
            [commercant_id, req.user.tenant_id]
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

        const agentDistrictFilter = req.user.role === 'AGENT_MUNICIPAL'
            ? ' AND arrondissement_id = ?' : '';
        const [locals] = await connection.query(
            `SELECT arrondissement_id, statut, loyer FROM locaux_municipaux
             WHERE id = ? AND tenant_id = ?${agentDistrictFilter} FOR UPDATE`,
            req.user.role === 'AGENT_MUNICIPAL'
                ? [local_id, req.user.tenant_id, req.user.arrondissement_id] : [local_id, req.user.tenant_id]
        );
        const local = locals[0];

        if (!local) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Local municipal introuvable.' });
        }

        if (local.statut !== 'DISPONIBLE') {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Ce local n’est plus disponible.' });
        }

        if (local.loyer === null || local.loyer === undefined || String(local.loyer).trim() === '') {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Le loyer mensuel doit être défini sur la fiche du local avant la création du bail.'
            });
        }
        const rent = Number(local.loyer);
        if (!Number.isFinite(rent) || rent < 0) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Le loyer mensuel enregistré pour ce local est invalide.'
            });
        }
        try {
            assertRentMatchesLocal(rent, local.loyer);
        } catch (error) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: error.message });
        }

        const reference = `BAIL-${Date.now()}`;
        const [result] = await connection.query(
            `INSERT INTO baux
             (tenant_id, reference_bail, commercant_id, local_id, date_debut, date_fin, loyer_mensuel,
              statut, created_by, contrat_titre, contrat_contenu, demande_local_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                req.user.tenant_id,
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
        await transitionLocalStatus(connection, local_id, 'OCCUPE');
        await recordAgentAction(connection, req, {
            action: 'BAIL_BROUILLON_CREE',
            entityType: 'BAIL',
            entityId: result.insertId,
            before: null,
            after: {
                local_id,
                demande_local_id,
                commercant_id,
                statut: 'EN_ATTENTE',
                loyer_mensuel: rent
            }
        });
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
        if (/Transition interdite|local |Local municipal|loyer du bail/.test(error.message)) {
            return res.status(409).json({ success: false, message: error.message });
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
             FROM baux WHERE id = ? AND tenant_id = ? FOR UPDATE`,
            [req.params.id, req.user.tenant_id]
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

        await transitionLeaseStatus(connection, req.params.id, 'RESILIE', {
            date_fin: new Date().toISOString().slice(0, 10),
            motif_resiliation: motifResiliation
        });

        const referenceBail = leases[0].reference_bail || `BAIL-${req.params.id}`;
        const [messageResult] = await connection.query(
            `INSERT INTO municipal_messages
                (tenant_id, sender_id, bail_id, title, body, message_type, created_at)
             VALUES (?, ?, ?, ?, ?, 'MESSAGE', NOW())`,
            [
                req.user.tenant_id,
req.user.id,
                req.params.id,
                `Résiliation du contrat de bail — ${referenceBail}`,
                `Le Super-Admin a résilié le contrat de bail ${referenceBail}.\n\nMotif de résiliation :\n${motifResiliation}`
            ]
        );
        await connection.query(
            `INSERT INTO municipal_message_recipients (tenant_id, message_id, recipient_id)
             VALUES (?, ?, ?)`,
            [req.user.tenant_id, messageResult.insertId, leases[0].commercant_id]
        );

        const [otherLeases] = await connection.query(
            `SELECT id FROM baux
             WHERE local_id = ? AND statut IN ('ACTIF', 'EN_ATTENTE') AND id <> ?
             LIMIT 1`,
            [leases[0].local_id, req.params.id]
        );
        if (leases[0].local_id && otherLeases.length === 0) {
            await transitionLocalStatus(connection, leases[0].local_id, 'DISPONIBLE');
        }

        await connection.commit();
        return res.status(200).json({
            success: true,
            message: 'Bail résilié. Toute nouvelle attribution nécessite un nouveau contrat signé par les deux parties.'
        });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur mise à jour statut bail :', error.message);
        if (/Transition interdite|Seul un bail/.test(error.message)) {
            return res.status(409).json({ success: false, message: error.message });
        }
        return res.status(500).json({ success: false, message: 'Erreur serveur lors de la mise à jour du bail.' });
    } finally {
        if (connection) connection.release();
    }
};

// --- CONTRATS TYPES ---

exports.getContratsTypes = async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM contrats_types WHERE tenant_id = ? ORDER BY id ASC', [req.user.tenant_id]);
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
            'INSERT INTO contrats_types (tenant_id, titre, type_local, duree_mois_defaut, preavis_mois, contenu_template) VALUES (?, ?, ?, ?, ?, ?)',
            [req.user.tenant_id, titre, type_local || 'TOUS', Number(duree_mois_defaut) || 12, Number(preavis_mois) || 3, contenu_template]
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
            'UPDATE contrats_types SET titre = ?, type_local = ?, duree_mois_defaut = ?, preavis_mois = ?, contenu_template = ? WHERE id = ? AND tenant_id = ?',
            [titre, type_local || 'TOUS', Number(duree_mois_defaut) || 12, Number(preavis_mois) || 3, contenu_template, id, req.user.tenant_id]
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