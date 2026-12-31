const db = require('../config/db');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { recordAgentAction } = require('../utils/agentAudit');
const {
    transitionLeaseStatus,
    transitionLocalStatus,
    transitionProposalStatus
} = require('../services/transitions');
const { getActivityCategoryLabel } = require('../services/localSuitability');

const PRIVATE_UPLOADS_DIR = path.join(__dirname, '../../private_uploads');
const PUBLIC_UPLOADS_DIR = path.join(__dirname, '../../uploads');
const AGENT_NOTICES = Object.freeze({
    DOSSIER_A_JOUR: {
        title: 'Avis municipal — dossier à mettre à jour',
        body: 'La mairie vous invite à prendre contact avec le service municipal afin de mettre à jour votre dossier.'
    },
    VISITE_LOCALE: {
        title: 'Avis municipal — visite du local',
        body: 'Une visite de votre local est à prévoir. Le service municipal vous contactera pour convenir des modalités.'
    }
});

function isAgent(req) {
    return String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
}

function resolveTenantId(req) {
    const tenantId = Number(req.tenant?.id ?? req.user?.tenant_id);
    return Number.isInteger(tenantId) && tenantId > 0 ? tenantId : null;
}

function removeUploadedFiles(files = []) {
    for (const file of files) {
        if (!file.path) continue;
        try {
            fs.unlinkSync(file.path);
        } catch (error) {
            if (error.code !== 'ENOENT') console.error('Erreur suppression fichier temporaire :', error.message);
        }
    }
}

function fail(res, status, message) {
    return res.status(status).json({ success: false, message });
}

async function loadLocal(connection, req, localId, tenantId) {
    const districtFilter = isAgent(req) ? ' AND arrondissement_id = ?' : '';
    const [rows] = await connection.query(
        `SELECT id, tenant_id, arrondissement_id, statut, nom, loyer, description, longueur, largeur, superficie, photos_json
         FROM locaux_municipaux WHERE id = ? AND tenant_id = ?${districtFilter}`,
        isAgent(req) ? [localId, tenantId, req.user.arrondissement_id] : [localId, tenantId]
    );
    const local = rows[0];
    if (!local) return { error: 'Local municipal introuvable.' };
    return { local };
}

async function loadLease(connection, req, bailId, tenantId) {
    const districtFilter = isAgent(req) ? ' AND l.arrondissement_id = ?' : '';
    const [rows] = await connection.query(
        `SELECT b.*, l.arrondissement_id, l.nom AS local_nom
         FROM baux b
         JOIN locaux_municipaux l ON l.id = b.local_id AND l.tenant_id = b.tenant_id
         WHERE b.id = ? AND b.tenant_id = ?${districtFilter}`,
        isAgent(req) ? [bailId, tenantId, req.user.arrondissement_id] : [bailId, tenantId]
    );
    const bail = rows[0];
    if (!bail) return { error: 'Bail introuvable.' };
    return { bail };
}

async function loadDemand(connection, req, demandeId, tenantId) {
    const districtFilter = isAgent(req) ? ' AND l.arrondissement_id = ?' : '';
    const merchantFilter = String(req.user?.role || '').toUpperCase() === 'COMMERCANT'
        ? ' AND d.commercant_id = ?' : '';
    const [rows] = await connection.query(
        `SELECT d.*, l.arrondissement_id, l.nom AS local_nom
         FROM demandes_locaux d
         JOIN locaux_municipaux l ON l.id = d.local_id AND l.tenant_id = d.tenant_id
         WHERE d.id = ? AND d.tenant_id = ?${districtFilter}${merchantFilter}`,
        [
            demandeId,
            tenantId,
            ...(isAgent(req) ? [req.user.arrondissement_id] : []),
            ...(merchantFilter ? [req.user.id] : [])
        ]
    );
    const demande = rows[0];
    if (!demande) return { error: 'Demande introuvable.' };
    demande.reference = `DL-${String(demande.id).padStart(6, '0')}`;
    demande.categorie_activite_label = getActivityCategoryLabel(demande.categorie_activite);
    return { demande };
}

async function saveDocuments(connection, files, parent, uploaderId, tenantId) {
    const ids = [];
    for (const file of files) {
        const [result] = await connection.query(
            `INSERT INTO agent_case_documents
             (tenant_id, demande_local_id, bail_id, local_id, etat_lieux_id, local_proposition_id,
              uploaded_by, original_name, stored_name, mime_type, size_bytes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                tenantId,
                parent.demandeId || null,
                parent.bailId || null,
                parent.localId || null,
                parent.etatLieuxId || null,
                parent.localProposalId || null,
                uploaderId,
                path.basename(file.originalname).slice(0, 255),
                path.basename(file.filename),
                file.mimetype,
                file.size
            ]
        );
        ids.push(result.insertId);
    }
    return ids;
}

async function notifyUsers(connection, req, recipientIds, { title, body, relatedType, relatedId }, tenantId) {
    for (const recipientId of [...new Set(recipientIds.map(Number))]) {
        await connection.query(
            `INSERT INTO agent_notifications
             (tenant_id, recipient_id, sender_id, arrondissement_id, related_type, related_id, title, body)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                tenantId,
                recipientId,
                req.user.id,
                req.user.arrondissement_id,
                relatedType || null,
                relatedId || null,
                title,
                body
            ]
        );
    }
}

async function superAdminIds(connection, tenantId) {
    const [rows] = await connection.query(
        `SELECT DISTINCT u.id
         FROM users u
         INNER JOIN tenant_memberships tm ON tm.user_id = u.id
         WHERE tm.tenant_id = ?
           AND tm.statut = 'ACTIVE'
           AND u.statut = 'ACTIVE'
           AND UPPER(tm.role) = 'TENANT_ADMIN'`,
        [tenantId]
    );
    return rows.map((row) => row.id);
}

async function createMerchantMessage(connection, { senderId, recipientId, bailId, title, body, type = 'MESSAGE' }, tenantId) {
    const [message] = await connection.query(
        `INSERT INTO municipal_messages (tenant_id, sender_id, bail_id, title, body, message_type, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW())`,
        [tenantId, senderId, bailId || null, title, body, type]
    );
    await connection.query(
        `INSERT INTO municipal_message_recipients (tenant_id, message_id, recipient_id)
         VALUES (?, ?, ?)`,
        [tenantId, message.insertId, recipientId]
    );
}

function csvCell(value) {
    let text = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
}

exports.getDashboard = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    const arrondissementId = req.user.arrondissement_id;
    try {
        const [bauxPending] = await db.query(
            `SELECT b.id, b.reference_bail, b.commercant_id, b.date_debut, b.date_fin,
                    b.signature_admin, b.signature_commercant, b.statut, l.id AS local_id,
                    l.nom AS local_nom, e.nom AS commercant_nom, e.prenom AS commercant_prenom
             FROM baux b
             JOIN locaux_municipaux l ON l.id = b.local_id AND l.tenant_id = b.tenant_id
             JOIN users e ON e.id = b.commercant_id
             WHERE b.tenant_id = ? AND l.arrondissement_id = ? AND b.statut = 'EN_ATTENTE'
             ORDER BY b.created_at ASC`,
            [tenantId, arrondissementId]
        );
        const [echeances] = await db.query(
            `SELECT b.id, b.reference_bail, b.date_fin, l.nom AS local_nom,
                    e.nom AS commercant_nom, e.prenom AS commercant_prenom
             FROM baux b
             JOIN locaux_municipaux l ON l.id = b.local_id AND l.tenant_id = b.tenant_id
             JOIN users e ON e.id = b.commercant_id
             WHERE b.tenant_id = ? AND l.arrondissement_id = ? AND b.statut = 'ACTIF'
               AND b.date_fin BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 3 MONTH)
             ORDER BY b.date_fin ASC`,
            [tenantId, arrondissementId]
        );
        const [vacants] = await db.query(
            `SELECT id, nom, adresse, type_local, superficie
             FROM locaux_municipaux
             WHERE tenant_id = ? AND arrondissement_id = ? AND statut = 'DISPONIBLE'
             ORDER BY nom`,
            [tenantId, arrondissementId]
        );
        const [demandes] = await db.query(
            `SELECT COUNT(*) AS count
             FROM demandes_locaux d
             JOIN locaux_municipaux l ON l.id = d.local_id AND l.tenant_id = d.tenant_id
             WHERE d.tenant_id = ? AND l.arrondissement_id = ? AND d.statut = 'EN_ATTENTE'`,
            [tenantId, arrondissementId]
        );
        res.status(200).json({
            success: true,
            data: {
                tenant_id: tenantId,
                arrondissement_id: arrondissementId,
                demandes_en_attente: Number(demandes[0].count),
                baux_en_attente_signature: bauxPending,
                echeances_proches: echeances,
                locaux_vacants: vacants
            }
        });
    } catch (error) {
        console.error('Erreur chargement du tableau de bord agent :', error.message);
        res.status(500).json({ success: false, message: 'Erreur lors du chargement du tableau de bord.' });
    }
};

exports.getDemandDetails = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    try {
        const connection = await db.getConnection();
        try {
            const result = await loadDemand(connection, req, req.params.id, tenantId);
            if (result.forbidden) return fail(res, 403, 'Accès refusé. Ressource hors de votre périmètre.');
            if (result.error) return fail(res, 404, result.error);
            const demandeId = result.demande.id;
            const [avis] = await connection.query(
                `SELECT ai.id, ai.agent_id, ai.avis, ai.motif, ai.created_at, e.nom, e.prenom
                 FROM avis_instruction ai JOIN users e ON e.id = ai.agent_id
                 WHERE ai.demande_local_id = ? AND ai.tenant_id = ? ORDER BY ai.created_at DESC`,
                [demandeId, tenantId]
            );
            const [notes] = await connection.query(
                `SELECT n.id, n.agent_id, n.note, n.created_at, e.nom, e.prenom
                 FROM demande_notes_internes n JOIN users e ON e.id = n.agent_id
                 WHERE n.demande_local_id = ? AND n.tenant_id = ? ORDER BY n.created_at DESC`,
                [demandeId, tenantId]
            );
            const [documents] = await connection.query(
                `SELECT id, original_name, mime_type, size_bytes, verification_status,
                        verification_note, verified_by, verified_at, uploaded_by, created_at
                 FROM agent_case_documents WHERE demande_local_id = ? AND tenant_id = ? ORDER BY created_at DESC`,
                [demandeId, tenantId]
            );
            res.status(200).json({
                success: true,
                data: { demande: result.demande, avis, notes, documents }
            });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error('Erreur chargement du dossier de demande :', error.message);
        res.status(500).json({ success: false, message: 'Erreur lors du chargement du dossier.' });
    }
};

exports.addInstruction = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    const avis = String(req.body.avis || '').toUpperCase();
    const motif = String(req.body.motif || '').trim();
    if (!['FAVORABLE', 'DEFAVORABLE', 'AVEC_RESERVE'].includes(avis) ||
        !motif || motif.length > 5000) {
        return fail(res, 400, 'Un avis valide et un motif (5 000 caractères maximum) sont obligatoires.');
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadDemand(connection, req, req.params.id, tenantId);
        if (result.forbidden) {
            await connection.rollback();
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        if (result.error) {
            await connection.rollback();
            return fail(res, 404, result.error);
        }
        if (result.demande.statut !== 'EN_ATTENTE') {
            await connection.rollback();
            return fail(res, 409, 'L’instruction consultative est réservée aux demandes en attente.');
        }
        const [inserted] = await connection.query(
            `INSERT INTO avis_instruction (tenant_id, demande_local_id, agent_id, avis, motif)
             VALUES (?, ?, ?, ?, ?)`,
            [tenantId, result.demande.id, req.user.id, avis, motif]
        );
        await recordAgentAction(connection, req, {
            action: 'DEMANDE_AVIS_INSTRUCTION',
            entityType: 'DEMANDE',
            entityId: result.demande.id,
            before: { statut: result.demande.statut },
            after: { avis, motif }
        });
        await connection.commit();
        res.status(201).json({ success: true, data: { id: inserted.insertId, avis, motif } });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur enregistrement avis d’instruction :', error.message);
        res.status(500).json({ success: false, message: 'Impossible d’enregistrer l’avis d’instruction.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.addInternalNote = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    const note = String(req.body.note || '').trim();
    if (!note || note.length > 5000) return fail(res, 400, 'La note est obligatoire (5 000 caractères maximum).');
    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadDemand(connection, req, req.params.id, tenantId);
        if (result.forbidden) {
            await connection.rollback();
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        if (result.error) {
            await connection.rollback();
            return fail(res, 404, result.error);
        }
        const [inserted] = await connection.query(
            'INSERT INTO demande_notes_internes (tenant_id, demande_local_id, agent_id, note) VALUES (?, ?, ?, ?)',
            [tenantId, result.demande.id, req.user.id, note]
        );
        await recordAgentAction(connection, req, {
            action: 'DEMANDE_NOTE_INTERNE',
            entityType: 'DEMANDE',
            entityId: result.demande.id,
            before: null,
            after: { note }
        });
        await connection.commit();
        res.status(201).json({ success: true, data: { id: inserted.insertId } });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur enregistrement note interne :', error.message);
        res.status(500).json({ success: false, message: 'Impossible d’enregistrer la note interne.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.requestComplement = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    const note = String(req.body.note || '').trim();
    if (!note || note.length > 3000) return fail(res, 400, 'La demande de complément est obligatoire (3 000 caractères maximum).');
    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadDemand(connection, req, req.params.id, tenantId);
        if (result.forbidden) {
            await connection.rollback();
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        if (result.error) {
            await connection.rollback();
            return fail(res, 404, result.error);
        }
        if (result.demande.statut !== 'EN_ATTENTE') {
            await connection.rollback();
            return fail(res, 409, 'Un complément ne peut être demandé que pour une demande en attente.');
        }
        await connection.query(
            `UPDATE demandes_locaux
             SET complement_requested_at = NOW(), complement_requested_by = ?,
                 complement_request_note = ?, complement_submitted_at = NULL
             WHERE id = ? AND tenant_id = ?`,
            [req.user.id, note, result.demande.id, tenantId]
        );
        await createMerchantMessage(connection, {
            senderId: req.user.id,
            recipientId: result.demande.commercant_id,
            title: 'Complément demandé pour votre demande de local',
            body: `Merci de compléter votre dossier :\n\n${note}`,
            type: 'RAPPEL'
        }, tenantId);
        await recordAgentAction(connection, req, {
            action: 'DEMANDE_COMPLEMENT_DEMANDE',
            entityType: 'DEMANDE',
            entityId: result.demande.id,
            before: { complement_requested_at: result.demande.complement_requested_at || null },
            after: { complement_requested_at: 'NOW', note }
        });
        await connection.commit();
        res.status(200).json({ success: true, message: 'Le commerçant a été invité à compléter son dossier.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur demande de complément :', error.message);
        res.status(500).json({ success: false, message: 'Impossible d’envoyer la demande de complément.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.replyToComplement = async (req, res) => {
    const tenantId = resolveTenantId(req);
    const files = req.files || [];
    if (!tenantId) {
        removeUploadedFiles(files);
        return fail(res, 403, 'Commune non vérifiée.');
    }

    const message = String(req.body.message || '').trim();
    if ((!message && files.length === 0) || message.length > 3000) {
        removeUploadedFiles(files);
        return fail(res, 400, 'Ajoutez une réponse ou au moins une pièce (3 000 caractères maximum).');
    }
    let connection;
    let filesSaved = false;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadDemand(connection, req, req.params.id, tenantId);
        if (result.error) {
            await connection.rollback();
            removeUploadedFiles(files);
            return fail(res, 404, result.error);
        }
        const demand = result.demande;
        if (demand.statut !== 'EN_ATTENTE' || !demand.complement_requested_at ||
            (demand.complement_submitted_at &&
                new Date(demand.complement_submitted_at) >= new Date(demand.complement_requested_at))) {
            await connection.rollback();
            removeUploadedFiles(files);
            return fail(res, 409, 'Aucun complément en attente de réponse pour cette demande.');
        }
        await saveDocuments(connection, files, { demandeId: demand.id }, req.user.id, tenantId);
        await connection.query(
            'UPDATE demandes_locaux SET complement_submitted_at = NOW() WHERE id = ? AND tenant_id = ?',
            [demand.id, tenantId]
        );
        await notifyUsers(connection, req, [demand.complement_requested_by], {
            title: 'Complément reçu',
            body: 'Le commerçant a répondu à la demande de complément.',
            relatedType: 'DEMANDE',
            relatedId: demand.id
        }, tenantId);
        await createMerchantMessage(connection, {
            senderId: req.user.id,
            recipientId: demand.complement_requested_by,
            title: 'Réponse au complément de dossier',
            body: message || 'Le commerçant a transmis les pièces demandées.',
            type: 'MESSAGE'
        }, tenantId);
        await connection.commit();
        filesSaved = true;
        res.status(200).json({ success: true, message: 'Votre complément a été transmis au service municipal.' });
    } catch (error) {
        if (connection) await connection.rollback();
        if (!filesSaved) removeUploadedFiles(files);
        console.error('Erreur réponse au complément :', error.message);
        res.status(500).json({ success: false, message: 'Impossible d’envoyer le complément.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.addDemandDocuments = async (req, res) => {
    const tenantId = resolveTenantId(req);
    const files = req.files || [];
    if (!tenantId) {
        removeUploadedFiles(files);
        return fail(res, 403, 'Commune non vérifiée.');
    }
    if (files.length === 0) return fail(res, 400, 'Sélectionnez au moins un document.');
    let connection;
    let filesSaved = false;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadDemand(connection, req, req.params.id, tenantId);
        if (result.forbidden) {
            await connection.rollback();
            removeUploadedFiles(files);
            return fail(res, 403, 'Accès refusé à ce dossier.');
        }
        if (result.error) {
            await connection.rollback();
            removeUploadedFiles(files);
            return fail(res, 404, result.error);
        }
        if (String(req.user.role).toUpperCase() === 'COMMERCANT' &&
            result.demande.statut !== 'EN_ATTENTE') {
            await connection.rollback();
            removeUploadedFiles(files);
            return fail(res, 409, 'Les pièces ne peuvent être ajoutées qu’à une demande en attente.');
        }
        const ids = await saveDocuments(connection, files, { demandeId: result.demande.id }, req.user.id, tenantId);
        if (isAgent(req)) {
            await recordAgentAction(connection, req, {
                action: 'DEMANDE_PIECES_AJOUTEES',
                entityType: 'DEMANDE',
                entityId: result.demande.id,
                before: null,
                after: { document_ids: ids }
            });
        }
        await connection.commit();
        filesSaved = true;
        res.status(201).json({ success: true, data: { document_ids: ids } });
    } catch (error) {
        if (connection) await connection.rollback();
        if (!filesSaved) removeUploadedFiles(files);
        console.error('Erreur ajout de pièces au dossier :', error.message);
        res.status(500).json({ success: false, message: 'Impossible d’ajouter les pièces au dossier.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.addLeaseDocuments = async (req, res) => {
    const tenantId = resolveTenantId(req);
    const files = req.files || [];
    if (!tenantId) {
        removeUploadedFiles(files);
        return fail(res, 403, 'Commune non vérifiée.');
    }
    if (files.length === 0) return fail(res, 400, 'Sélectionnez au moins un document.');
    let connection;
    let filesSaved = false;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadLease(connection, req, req.params.id, tenantId);
        if (result.forbidden) {
            await connection.rollback();
            removeUploadedFiles(files);
            return fail(res, 403, 'Accès refusé à ce bail.');
        }
        if (result.error) {
            await connection.rollback();
            removeUploadedFiles(files);
            return fail(res, 404, result.error);
        }
        const ids = await saveDocuments(connection, files, { bailId: result.bail.id }, req.user.id, tenantId);
        await recordAgentAction(connection, req, {
            action: 'BAIL_ANNEXES_AJOUTEES',
            entityType: 'BAIL',
            entityId: result.bail.id,
            before: null,
            after: { document_ids: ids, bail_statut: result.bail.statut }
        });
        await connection.commit();
        filesSaved = true;
        res.status(201).json({ success: true, data: { document_ids: ids } });
    } catch (error) {
        if (connection) await connection.rollback();
        if (!filesSaved) removeUploadedFiles(files);
        console.error('Erreur ajout annexe au bail :', error.message);
        res.status(500).json({ success: false, message: 'Impossible de joindre les documents au dossier du bail.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.verifyDocument = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    const status = String(req.body.statut || '').toUpperCase();
    const note = String(req.body.note || '').trim();
    if (!['CONFORME', 'A_COMPLETER'].includes(status) || note.length > 3000) {
        return fail(res, 400, 'Choisissez un statut de vérification valide et une note de 3 000 caractères maximum.');
    }
    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const districtFilter = isAgent(req) ? ' AND l.arrondissement_id = ?' : '';
        const [rows] = await connection.query(
            `SELECT d.*, l.arrondissement_id
             FROM agent_case_documents d
             LEFT JOIN demandes_locaux dem ON dem.id = d.demande_local_id AND dem.tenant_id = d.tenant_id
             LEFT JOIN baux b ON b.id = d.bail_id AND b.tenant_id = d.tenant_id
             LEFT JOIN locaux_municipaux l ON l.id = COALESCE(d.local_id, dem.local_id, b.local_id) AND l.tenant_id = d.tenant_id
             WHERE d.id = ? AND d.tenant_id = ?${districtFilter} FOR UPDATE`,
            isAgent(req) ? [req.params.id, tenantId, req.user.arrondissement_id] : [req.params.id, tenantId]
        );
        const document = rows[0];
        if (!document) {
            await connection.rollback();
            return fail(res, 404, 'Document introuvable.');
        }
        if (isAgent(req) && Number(document.arrondissement_id) !== Number(req.user.arrondissement_id)) {
            await connection.rollback();
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        const before = {
            verification_status: document.verification_status,
            verification_note: document.verification_note
        };
        await connection.query(
            `UPDATE agent_case_documents
             SET verification_status = ?, verification_note = ?, verified_by = ?, verified_at = NOW()
             WHERE id = ? AND tenant_id = ?`,
            [status, note || null, req.user.id, document.id, tenantId]
        );
        await recordAgentAction(connection, req, {
            action: 'PIECE_VERIFIEE',
            entityType: 'DOCUMENT',
            entityId: document.id,
            before,
            after: { verification_status: status, verification_note: note || null }
        });
        await connection.commit();
        res.status(200).json({ success: true, message: 'Vérification enregistrée.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur vérification document :', error.message);
        res.status(500).json({ success: false, message: 'Impossible d’enregistrer la vérification.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.downloadCaseDocument = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    try {
        const role = String(req.user.role || '').toUpperCase();
        const districtFilter = role === 'AGENT_MUNICIPAL' ? ' AND l.arrondissement_id = ?' : '';
        const merchantFilter = role === 'COMMERCANT'
            ? ' AND COALESCE(dem.commercant_id, b.commercant_id) = ?' : '';
        const [rows] = await db.query(
            `SELECT d.*, l.arrondissement_id, dem.commercant_id AS demande_commercant_id,
                    b.commercant_id AS bail_commercant_id
             FROM agent_case_documents d
             LEFT JOIN demandes_locaux dem ON dem.id = d.demande_local_id AND dem.tenant_id = d.tenant_id
             LEFT JOIN baux b ON b.id = d.bail_id AND b.tenant_id = d.tenant_id
             LEFT JOIN locaux_municipaux l ON l.id = COALESCE(d.local_id, dem.local_id, b.local_id) AND l.tenant_id = d.tenant_id
             WHERE d.id = ? AND d.tenant_id = ?${districtFilter}${merchantFilter}`,
            [
                req.params.id,
                tenantId,
                ...(districtFilter ? [req.user.arrondissement_id] : []),
                ...(merchantFilter ? [req.user.id] : [])
            ]
        );
        const document = rows[0];
        if (!document) return fail(res, 404, 'Document introuvable.');
        if (role === 'AGENT_MUNICIPAL' &&
            Number(document.arrondissement_id) !== Number(req.user.arrondissement_id)) {
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        if (role === 'COMMERCANT' &&
            Number(document.demande_commercant_id || document.bail_commercant_id) !== Number(req.user.id)) {
            return fail(res, 403, 'Vous ne pouvez consulter que les pièces de votre dossier.');
        }
        const baseDir = path.resolve(PRIVATE_UPLOADS_DIR);
        const safeName = path.basename(document.stored_name);
        const filePath = path.resolve(baseDir, safeName);
        if (!filePath.startsWith(`${baseDir}${path.sep}`) || !fs.existsSync(filePath)) {
            return fail(res, 404, 'Le fichier associé est introuvable.');
        }
        return res.download(filePath, document.original_name);
    } catch (error) {
        console.error('Erreur téléchargement document de dossier :', error.message);
        res.status(500).json({ success: false, message: 'Impossible de télécharger le document.' });
    }
};

exports.getNotifications = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    try {
        const [rows] = await db.query(
            `SELECT id, sender_id, related_type, related_id, title, body, read_at, created_at
             FROM agent_notifications
             WHERE tenant_id = ? AND recipient_id = ?
             ORDER BY created_at DESC, id DESC
             LIMIT 100`,
            [tenantId, req.user.id]
        );
        res.status(200).json({ success: true, data: rows });
    } catch (error) {
        console.error('Erreur chargement notifications :', error.message);
        res.status(500).json({ success: false, message: 'Impossible de charger les notifications.' });
    }
};

exports.markNotificationRead = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT id, read_at FROM agent_notifications
             WHERE id = ? AND tenant_id = ? AND recipient_id = ? FOR UPDATE`,
            [req.params.id, tenantId, req.user.id]
        );
        if (!rows.length) {
            await connection.rollback();
            return fail(res, 404, 'Notification introuvable.');
        }
        if (rows[0].read_at) {
            await connection.rollback();
            return res.status(200).json({ success: true });
        }
        await connection.query(
            'UPDATE agent_notifications SET read_at = NOW() WHERE id = ? AND tenant_id = ? AND recipient_id = ?',
            [req.params.id, tenantId, req.user.id]
        );
        await recordAgentAction(connection, req, {
            action: 'NOTIFICATION_LUE',
            entityType: 'NOTIFICATION',
            entityId: Number(req.params.id),
            before: { read_at: null },
            after: { read_at: 'NOW' }
        });
        await connection.commit();
        res.status(200).json({ success: true });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur mise à jour notification :', error.message);
        res.status(500).json({ success: false, message: 'Impossible de marquer la notification comme lue.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.remindSignature = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadLease(connection, req, req.params.id, tenantId);
        if (result.forbidden) {
            await connection.rollback();
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        if (result.error) {
            await connection.rollback();
            return fail(res, 404, result.error);
        }
        const bail = result.bail;
        if (bail.statut !== 'EN_ATTENTE') {
            await connection.rollback();
            return fail(res, 409, 'Seul un bail en attente de signature peut faire l’objet d’une relance.');
        }
        if (!bail.signature_admin) {
            const ids = await superAdminIds(connection, tenantId);
            if (!ids.length) {
                await connection.rollback();
                return fail(res, 409, 'Aucun compte administrateur disponible pour recevoir la relance.');
            }
            await notifyUsers(connection, req, ids, {
                title: 'Signature administrative attendue',
                body: `Le bail ${bail.reference_bail || `BAIL-${bail.id}`} pour le local ${bail.local_nom} attend votre signature.`,
                relatedType: 'BAIL',
                relatedId: bail.id
            }, tenantId);
        } else if (!bail.signature_commercant) {
            await createMerchantMessage(connection, {
                senderId: req.user.id,
                recipientId: bail.commercant_id,
                bailId: bail.id,
                title: 'Rappel : votre signature est attendue',
                body: `Le contrat ${bail.reference_bail || `BAIL-${bail.id}`} a été signé par la mairie. Merci de le consulter et de le signer dans votre espace.`,
                type: 'RAPPEL'
            }, tenantId);
        } else {
            await connection.rollback();
            return fail(res, 409, 'Les deux signatures sont déjà enregistrées.');
        }
        await recordAgentAction(connection, req, {
            action: 'BAIL_RELANCE_SIGNATURE',
            entityType: 'BAIL',
            entityId: bail.id,
            before: { signature_admin: Boolean(bail.signature_admin), signature_commercant: Boolean(bail.signature_commercant) },
            after: { destinataire: bail.signature_admin ? 'COMMERCANT' : 'TENANT_ADMIN' }
        });
        await connection.commit();
        res.status(200).json({ success: true, message: 'La relance a été envoyée.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur relance de signature :', error.message);
        res.status(500).json({ success: false, message: 'Impossible d’envoyer la relance.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.createFieldReport = async (req, res) => {
    const tenantId = resolveTenantId(req);
    const files = req.files || [];
    if (!tenantId) {
        removeUploadedFiles(files);
        return fail(res, 403, 'Commune non vérifiée.');
    }

    const type = String(req.body.type || '').toUpperCase();
    const commentaires = String(req.body.commentaires || '').trim();
    if (!['ENTREE', 'SORTIE'].includes(type) || !commentaires || commentaires.length > 10000) {
        removeUploadedFiles(files);
        return fail(res, 400, 'Le type et les commentaires (10 000 caractères maximum) de l’état des lieux sont obligatoires.');
    }
    if (files.some((file) => !String(file.mimetype).startsWith('image/'))) {
        removeUploadedFiles(files);
        return fail(res, 400, 'Les états des lieux acceptent uniquement des photos.');
    }

    let connection;
    let filesSaved = false;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const localResult = await loadLocal(connection, req, req.params.localId, tenantId);
        if (localResult.forbidden) {
            await connection.rollback();
            removeUploadedFiles(files);
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        if (localResult.error) {
            await connection.rollback();
            removeUploadedFiles(files);
            return fail(res, 404, localResult.error);
        }

        let bailId = req.body.bail_id ? Number(req.body.bail_id) : null;
        if (bailId) {
            const leaseResult = await loadLease(connection, req, bailId, tenantId);
            if (leaseResult.forbidden || leaseResult.error ||
                Number(leaseResult.bail.local_id) !== Number(localResult.local.id)) {
                await connection.rollback();
                removeUploadedFiles(files);
                return fail(res, leaseResult.forbidden ? 403 : 400, leaseResult.error || 'Le bail ne correspond pas au local.');
            }
            if (type === 'ENTREE' && leaseResult.bail.statut !== 'ACTIF') {
                await connection.rollback();
                removeUploadedFiles(files);
                return fail(res, 409, 'L’état des lieux d’entrée exige un bail actif.');
            }
        }

        const [inserted] = await connection.query(
            `INSERT INTO agent_etats_lieux (tenant_id, local_id, bail_id, agent_id, type, commentaires)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [tenantId, localResult.local.id, bailId, req.user.id, type, commentaires]
        );
        const documentIds = await saveDocuments(
            connection, files, { localId: localResult.local.id, etatLieuxId: inserted.insertId }, req.user.id, tenantId
        );
        await recordAgentAction(connection, req, {
            action: 'ETAT_DES_LIEUX_CREE',
            entityType: 'LOCAL',
            entityId: localResult.local.id,
            before: null,
            after: { etat_lieux_id: inserted.insertId, bail_id: bailId, type, commentaires, document_ids: documentIds }
        });
        await connection.commit();
        filesSaved = true;
        res.status(201).json({ success: true, data: { id: inserted.insertId, document_ids: documentIds } });
    } catch (error) {
        if (connection) await connection.rollback();
        if (!filesSaved) removeUploadedFiles(files);
        console.error('Erreur création état des lieux :', error.message);
        res.status(500).json({ success: false, message: 'Impossible d’enregistrer l’état des lieux.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.createAnomaly = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    const type = String(req.body.type || '').toUpperCase();
    const description = String(req.body.description || '').trim();
    if (!['OCCUPE_SANS_BAIL', 'USAGE_NON_CONFORME', 'DEGRADATION', 'AUTRE'].includes(type) ||
        !description || description.length > 5000) {
        return fail(res, 400, 'Choisissez un type d’anomalie et décrivez-la (5 000 caractères maximum).');
    }
    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadLocal(connection, req, req.params.localId, tenantId);
        if (result.forbidden) {
            await connection.rollback();
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        if (result.error) {
            await connection.rollback();
            return fail(res, 404, result.error);
        }
        const [inserted] = await connection.query(
            'INSERT INTO agent_signalements_locaux (tenant_id, local_id, agent_id, type, description) VALUES (?, ?, ?, ?, ?)',
            [tenantId, result.local.id, req.user.id, type, description]
        );
        const recipients = await superAdminIds(connection, tenantId);
        await notifyUsers(connection, req, recipients, {
            title: `Anomalie signalée — ${result.local.nom}`,
            body: `${type.replace(/_/g, ' ')} : ${description}`,
            relatedType: 'SIGNALEMENT',
            relatedId: inserted.insertId
        }, tenantId);
        await recordAgentAction(connection, req, {
            action: 'ANOMALIE_SIGNALEE',
            entityType: 'LOCAL',
            entityId: result.local.id,
            before: null,
            after: { signalement_id: inserted.insertId, type, description }
        });
        await connection.commit();
        res.status(201).json({ success: true, data: { id: inserted.insertId } });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur signalement anomalie locale :', error.message);
        res.status(500).json({ success: false, message: 'Impossible d’enregistrer le signalement.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.proposeTermination = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    const motif = String(req.body.motif || '').trim();
    if (motif.length < 10 || motif.length > 2000) {
        return fail(res, 400, 'Le motif doit comporter entre 10 et 2 000 caractères.');
    }
    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadLease(connection, req, req.params.id, tenantId);
        if (result.forbidden) {
            await connection.rollback();
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        if (result.error) {
            await connection.rollback();
            return fail(res, 404, result.error);
        }
        const bail = result.bail;
        if (bail.statut !== 'ACTIF' || !bail.signature_admin || !bail.signature_commercant) {
            await connection.rollback();
            return fail(res, 409, 'Une proposition ne peut concerner qu’un bail actif signé par les deux parties.');
        }
        const [existing] = await connection.query(
            `SELECT id FROM agent_propositions_resiliation
             WHERE bail_id = ? AND tenant_id = ? AND statut = 'EN_ATTENTE' LIMIT 1`,
            [bail.id, tenantId]
        );
        if (existing.length) {
            await connection.rollback();
            return fail(res, 409, 'Une proposition de résiliation est déjà en attente pour ce bail.');
        }
        const [inserted] = await connection.query(
            `INSERT INTO agent_propositions_resiliation (tenant_id, bail_id, agent_id, motif)
             VALUES (?, ?, ?, ?)`,
            [tenantId, bail.id, req.user.id, motif]
        );
        await notifyUsers(connection, req, await superAdminIds(connection, tenantId), {
            title: `Proposition de résiliation — ${bail.reference_bail || `BAIL-${bail.id}`}`,
            body: 'Un agent municipal a soumis une proposition de résiliation à examiner.',
            relatedType: 'PROPOSITION_RESILIATION',
            relatedId: inserted.insertId
        }, tenantId);
        await recordAgentAction(connection, req, {
            action: 'PROPOSITION_RESILIATION_CREE',
            entityType: 'BAIL',
            entityId: bail.id,
            before: { statut: bail.statut },
            after: { proposition_id: inserted.insertId, motif, statut: 'EN_ATTENTE' }
        });
        await connection.commit();
        res.status(201).json({ success: true, data: { id: inserted.insertId, statut: 'EN_ATTENTE' } });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur création proposition de résiliation :', error.message);
        res.status(500).json({ success: false, message: 'Impossible de soumettre la proposition de résiliation.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.createLocalProposal = async (req, res) => {
    const tenantId = resolveTenantId(req);
    const files = req.files || [];
    if (!tenantId) {
        removeUploadedFiles(files);
        return fail(res, 403, 'Commune non vérifiée.');
    }

    const changes = req.body.changements;
    let parsed;
    try {
        parsed = typeof changes === 'string' ? JSON.parse(changes) : changes;
    } catch {
        removeUploadedFiles(files);
        return fail(res, 400, 'Les changements proposés sont invalides.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        removeUploadedFiles(files);
        return fail(res, 400, 'Les changements proposés sont obligatoires.');
    }
    const allowedKeys = new Set(['description', 'longueur', 'largeur', 'superficie']);
    if (Object.keys(parsed).some((key) => !allowedKeys.has(key))) {
        removeUploadedFiles(files);
        return fail(res, 400, 'Seuls la description et les dimensions du local peuvent être proposés.');
    }
    if (parsed.description !== undefined &&
        (typeof parsed.description !== 'string' || parsed.description.length > 5000)) {
        removeUploadedFiles(files);
        return fail(res, 400, 'La description ne doit pas dépasser 5 000 caractères.');
    }
    for (const key of ['longueur', 'largeur', 'superficie']) {
        if (parsed[key] !== undefined &&
            (parsed[key] === null || parsed[key] === '' || !Number.isFinite(Number(parsed[key])) || Number(parsed[key]) < 0)) {
            removeUploadedFiles(files);
            return fail(res, 400, `La valeur proposée pour ${key} est invalide.`);
        }
    }
    if (!Object.keys(parsed).length && !files.length) {
        return fail(res, 400, 'Ajoutez une modification ou au moins une photo au dossier de proposition.');
    }
    if (files.some((file) => !String(file.mimetype).startsWith('image/'))) {
        removeUploadedFiles(files);
        return fail(res, 400, 'Les photos de local doivent être des fichiers image.');
    }

    let connection;
    let filesSaved = false;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadLocal(connection, req, req.params.localId, tenantId);
        if (result.forbidden) {
            await connection.rollback();
            removeUploadedFiles(files);
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        if (result.error) {
            await connection.rollback();
            removeUploadedFiles(files);
            return fail(res, 404, result.error);
        }
        const [inserted] = await connection.query(
            `INSERT INTO agent_propositions_locaux (tenant_id, local_id, agent_id, changements)
             VALUES (?, ?, ?, ?)`,
            [tenantId, result.local.id, req.user.id, JSON.stringify(parsed)]
        );
        const documentIds = await saveDocuments(
            connection, files, { localId: result.local.id, localProposalId: inserted.insertId }, req.user.id, tenantId
        );
        if (documentIds.length) {
            parsed.photo_document_ids = documentIds;
            await connection.query(
                'UPDATE agent_propositions_locaux SET changements = ? WHERE id = ? AND tenant_id = ?',
                [JSON.stringify(parsed), inserted.insertId, tenantId]
            );
        }
        await recordAgentAction(connection, req, {
            action: 'PROPOSITION_MODIFICATION_LOCAL_CREE',
            entityType: 'LOCAL',
            entityId: result.local.id,
            before: null,
            after: { proposition_id: inserted.insertId, changements: parsed, statut: 'EN_ATTENTE' }
        });
        await connection.commit();
        filesSaved = true;
        res.status(201).json({ success: true, data: { id: inserted.insertId } });
    } catch (error) {
        if (connection) await connection.rollback();
        if (!filesSaved) removeUploadedFiles(files);
        console.error('Erreur création proposition de modification du local :', error.message);
        res.status(500).json({ success: false, message: 'Impossible de soumettre la proposition.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.setMaintenance = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    const action = String(req.body.action || '').toUpperCase();
    const nextStatus = action === 'DEMARRER' ? 'MAINTENANCE'
        : action === 'TERMINER' ? 'DISPONIBLE' : null;
    if (!nextStatus) return fail(res, 400, 'Action de maintenance invalide.');

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadLocal(connection, req, req.params.localId, tenantId);
        if (result.forbidden) {
            await connection.rollback();
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        if (result.error) {
            await connection.rollback();
            return fail(res, 404, result.error);
        }
        await transitionLocalStatus(connection, result.local.id, nextStatus);
        await recordAgentAction(connection, req, {
            action: `LOCAL_MAINTENANCE_${action}`,
            entityType: 'LOCAL',
            entityId: result.local.id,
            before: { statut: result.local.statut },
            after: { statut: nextStatus }
        });
        await connection.commit();
        res.status(200).json({ success: true, message: `Statut du local mis à jour : ${nextStatus}.` });
    } catch (error) {
        if (connection) await connection.rollback();
        if (/Transition interdite|Le local/.test(error.message)) {
            return fail(res, 409, error.message);
        }
        console.error('Erreur changement statut maintenance :', error.message);
        res.status(500).json({ success: false, message: 'Impossible de modifier le statut du local.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.reviewTerminationProposal = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    const decision = String(req.body.decision || '').toUpperCase();
    const motif = String(req.body.motif || '').trim();
    const nextStatus = decision === 'APPROUVER' ? 'APPROUVEE'
        : decision === 'REFUSER' ? 'REFUSEE' : null;
    if (!nextStatus || (decision === 'REFUSER' && (!motif || motif.length > 2000))) {
        return fail(res, 400, 'Décision invalide ; un motif est requis en cas de refus.');
    }
    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT p.*, b.local_id, b.commercant_id, b.reference_bail, b.statut AS bail_statut,
                    b.signature_admin, b.signature_commercant, l.arrondissement_id, l.nom AS local_nom
             FROM agent_propositions_resiliation p
             JOIN baux b ON b.id = p.bail_id AND b.tenant_id = p.tenant_id
             JOIN locaux_municipaux l ON l.id = b.local_id AND l.tenant_id = b.tenant_id
             WHERE p.id = ? AND p.tenant_id = ? FOR UPDATE`,
            [req.params.id, tenantId]
        );
        const proposal = rows[0];
        if (!proposal) {
            await connection.rollback();
            return fail(res, 404, 'Proposition introuvable.');
        }
        if (proposal.statut !== 'EN_ATTENTE') {
            await connection.rollback();
            return fail(res, 409, 'Cette proposition a déjà été traitée.');
        }
        if (nextStatus === 'APPROUVEE') {
            if (proposal.bail_statut !== 'ACTIF' ||
                !proposal.signature_admin || !proposal.signature_commercant) {
                await connection.rollback();
                return fail(res, 409, 'Le bail ne peut plus être résilié dans son état actuel.');
            }
            await transitionLeaseStatus(connection, proposal.bail_id, 'RESILIE', {
                date_fin: new Date().toISOString().slice(0, 10),
                motif_resiliation: proposal.motif
            });
            await createMerchantMessage(connection, {
                senderId: req.user.id,
                recipientId: proposal.commercant_id,
                bailId: proposal.bail_id,
                title: `Résiliation du bail — ${proposal.reference_bail || `BAIL-${proposal.bail_id}`}`,
                body: `L’administrateur municipal a accepté la proposition de résiliation.\n\nMotif :\n${proposal.motif}`,
                type: 'MESSAGE'
            }, tenantId);
            const [otherLeases] = await connection.query(
                `SELECT id FROM baux WHERE local_id = ? AND tenant_id = ? AND statut IN ('ACTIF', 'EN_ATTENTE') LIMIT 1`,
                [proposal.local_id, tenantId]
            );
            if (!otherLeases.length) {
                await transitionLocalStatus(connection, proposal.local_id, 'DISPONIBLE');
            }
        }
        await transitionProposalStatus(connection, 'resiliation', proposal.id, nextStatus, {
            motif: nextStatus === 'REFUSEE' ? motif : null,
            decidedBy: req.user.id
        });
        await connection.commit();
        res.status(200).json({ success: true, message: 'Décision enregistrée.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur décision proposition de résiliation :', error.message);
        if (/Transition interdite|Bail introuvable|Le loyer du bail|Local municipal introuvable/.test(error.message)) {
            return fail(res, 409, error.message);
        }
        res.status(500).json({ success: false, message: 'Impossible de traiter la proposition de résiliation.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.reviewLocalProposal = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    const decision = String(req.body.decision || '').toUpperCase();
    const motif = String(req.body.motif || '').trim();
    const nextStatus = decision === 'APPROUVER' ? 'APPROUVEE'
        : decision === 'REFUSER' ? 'REFUSEE' : null;
    if (!nextStatus || (decision === 'REFUSER' && (!motif || motif.length > 2000))) {
        return fail(res, 400, 'Décision invalide ; un motif est requis en cas de refus.');
    }
    let connection;
    const publishedFiles = [];
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT p.*, l.description AS current_description, l.longueur AS current_longueur,
                    l.largeur AS current_largeur, l.superficie AS current_superficie,
                    l.photos_json AS current_photos_json
             FROM agent_propositions_locaux p
             JOIN locaux_municipaux l ON l.id = p.local_id AND l.tenant_id = p.tenant_id
             WHERE p.id = ? AND p.tenant_id = ? FOR UPDATE`,
            [req.params.id, tenantId]
        );
        const proposal = rows[0];
        if (!proposal) {
            await connection.rollback();
            return fail(res, 404, 'Proposition introuvable.');
        }
        if (proposal.statut !== 'EN_ATTENTE') {
            await connection.rollback();
            return fail(res, 409, 'Cette proposition a déjà été traitée.');
        }
        if (nextStatus === 'APPROUVEE') {
            const changes = JSON.parse(proposal.changements);
            const updates = [];
            const values = [];
            for (const key of ['description', 'longueur', 'largeur', 'superficie']) {
                if (Object.prototype.hasOwnProperty.call(changes, key)) {
                    updates.push(`${key} = ?`);
                    values.push(changes[key]);
                }
            }
            if (Array.isArray(changes.photo_document_ids) && changes.photo_document_ids.length) {
                const [documents] = await connection.query(
                    `SELECT id, stored_name FROM agent_case_documents
                     WHERE local_proposition_id = ? AND tenant_id = ? AND id IN (${changes.photo_document_ids.map(() => '?').join(',')})`,
                    [proposal.id, tenantId, ...changes.photo_document_ids]
                );
                if (documents.length !== changes.photo_document_ids.length) {
                    throw new Error('Une ou plusieurs photos de la proposition sont introuvables.');
                }
                const currentPhotos = proposal.current_photos_json ? JSON.parse(proposal.current_photos_json) : [];
                if (!Array.isArray(currentPhotos)) throw new Error('La galerie actuelle du local est invalide.');
                const baseDir = path.resolve(PRIVATE_UPLOADS_DIR);
                const pubDir = path.resolve(PUBLIC_UPLOADS_DIR);
                const newPhotos = [];
                for (const document of documents) {
                    const extension = path.extname(document.stored_name).toLowerCase();
                    const publicName = `local-${proposal.local_id}-${crypto.randomBytes(10).toString('hex')}${extension}`;
                    const privatePath = path.resolve(baseDir, path.basename(document.stored_name));
                    const publicPath = path.resolve(pubDir, publicName);
                    if (!privatePath.startsWith(`${baseDir}${path.sep}`)) {
                        throw new Error('Chemin de document invalide.');
                    }
                    fs.copyFileSync(privatePath, publicPath);
                    publishedFiles.push(publicPath);
                    newPhotos.push(`/uploads/${publicName}`);
                }
                updates.push('photos_json = ?');
                values.push(JSON.stringify([...currentPhotos, ...newPhotos]));
            }
            if (updates.length) {
                values.push(proposal.local_id, tenantId);
                await connection.query(
                    `UPDATE locaux_municipaux SET ${updates.join(', ')} WHERE id = ? AND tenant_id = ?`,
                    values
                );
            }
        }
        await transitionProposalStatus(connection, 'local', proposal.id, nextStatus, {
            motif: nextStatus === 'REFUSEE' ? motif : null,
            decidedBy: req.user.id
        });
        await connection.commit();
        res.status(200).json({ success: true, message: 'Décision enregistrée.' });
    } catch (error) {
        if (connection) await connection.rollback();
        for (const filePath of publishedFiles) {
            try {
                fs.unlinkSync(filePath);
            } catch (unlinkError) {
                if (unlinkError.code !== 'ENOENT') console.error('Erreur nettoyage photo publiée :', unlinkError.message);
            }
        }
        console.error('Erreur décision proposition de modification :', error.message);
        if (/introuvable|Transition interdite|photo/.test(error.message)) {
            return fail(res, 409, error.message);
        }
        res.status(500).json({ success: false, message: 'Impossible de traiter la proposition de modification.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.sendNotice = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    const template = AGENT_NOTICES[String(req.body.modele || '').toUpperCase()];
    const merchantId = Number(req.body.commercant_id);
    const localId = Number(req.body.local_id);
    if (!template || !Number.isInteger(merchantId) || !Number.isInteger(localId)) {
        return fail(res, 400, 'Choisissez un modèle approuvé, un commerçant et un local.');
    }
    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const result = await loadLocal(connection, req, localId, tenantId);
        if (result.forbidden) {
            await connection.rollback();
            return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
        }
        if (result.error) {
            await connection.rollback();
            return fail(res, 404, result.error);
        }
        const [merchants] = await connection.query(
            `SELECT u.id, u.nom, u.prenom
             FROM users u
             INNER JOIN tenant_memberships tm ON tm.user_id = u.id
             WHERE u.id = ? AND tm.tenant_id = ? AND tm.statut = 'ACTIVE' AND u.statut = 'ACTIVE'
               AND (SELECT COUNT(*) FROM baux b WHERE b.commercant_id = u.id AND b.local_id = ? AND b.tenant_id = ?) +
                   (SELECT COUNT(*) FROM demandes_locaux d WHERE d.commercant_id = u.id AND d.local_id = ? AND d.tenant_id = ?) > 0`,
            [merchantId, tenantId, localId, tenantId, localId, tenantId]
        );
        if (!merchants.length) {
            await connection.rollback();
            return fail(res, 404, 'Le commerçant n’est pas lié à ce local.');
        }
        await createMerchantMessage(connection, {
            senderId: req.user.id,
            recipientId: merchantId,
            title: template.title,
            body: `${template.body}\n\nLocal : ${result.local.nom}.`,
            type: 'MESSAGE'
        }, tenantId);
        await recordAgentAction(connection, req, {
            action: 'AVIS_MODELE_ENVOYE',
            entityType: 'LOCAL',
            entityId: localId,
            before: null,
            after: { commercant_id: merchantId, modele: req.body.modele }
        });
        await connection.commit();
        res.status(201).json({ success: true, message: 'L’avis a été envoyé.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur envoi avis au commerçant :', error.message);
        res.status(500).json({ success: false, message: 'Impossible d’envoyer l’avis.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.getLocalDossier = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    try {
        const connection = await db.getConnection();
        try {
            const result = await loadLocal(connection, req, req.params.localId, tenantId);
            if (result.forbidden) return fail(res, 403, 'Accès refusé. Ressource hors de votre arrondissement.');
            if (result.error) return fail(res, 404, result.error);
            const localId = result.local.id;
            const [etats] = await connection.query(
                `SELECT id, bail_id, agent_id, type, commentaires, created_at
                 FROM agent_etats_lieux WHERE local_id = ? AND tenant_id = ? ORDER BY created_at DESC`,
                [localId, tenantId]
            );
            const [signalements] = await connection.query(
                `SELECT id, agent_id, type, description, created_at
                 FROM agent_signalements_locaux WHERE local_id = ? AND tenant_id = ? ORDER BY created_at DESC`,
                [localId, tenantId]
            );
            const [propositions] = await connection.query(
                `SELECT id, agent_id, changements, statut, decision_motif, created_at, decided_at
                 FROM agent_propositions_locaux WHERE local_id = ? AND tenant_id = ? ORDER BY created_at DESC`,
                [localId, tenantId]
            );
            const [documents] = await connection.query(
                `SELECT id, demande_local_id, bail_id, etat_lieux_id, local_proposition_id,
                        original_name, mime_type, size_bytes, verification_status, created_at
                 FROM agent_case_documents WHERE local_id = ? AND tenant_id = ? ORDER BY created_at DESC`,
                [localId, tenantId]
            );
            res.status(200).json({
                success: true,
                data: { local: result.local, etats_lieux: etats, signalements, propositions, documents }
            });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error('Erreur chargement dossier local :', error.message);
        res.status(500).json({ success: false, message: 'Impossible de charger le dossier du local.' });
    }
};

exports.getProposals = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    try {
        const agentFilters = isAgent(req)
            ? ' AND l.arrondissement_id = ? AND p.agent_id = ?' : '';
        const agentParams = isAgent(req)
            ? [tenantId, req.user.arrondissement_id, req.user.id] : [tenantId];
        const [termination] = await db.query(
            `SELECT p.id, p.bail_id, p.agent_id, p.motif, p.statut, p.decision_motif, p.created_at,
                    b.reference_bail, b.local_id, l.nom AS local_nom, l.arrondissement_id,
                    a.nom AS arrondissement_nom, e.nom AS agent_nom, e.prenom AS agent_prenom
             FROM agent_propositions_resiliation p
             JOIN baux b ON b.id = p.bail_id AND b.tenant_id = p.tenant_id
             JOIN locaux_municipaux l ON l.id = b.local_id AND l.tenant_id = b.tenant_id
             JOIN arrondissements a ON a.id = l.arrondissement_id
             JOIN users e ON e.id = p.agent_id
             WHERE p.tenant_id = ? AND p.statut = 'EN_ATTENTE'${agentFilters}
             ORDER BY p.created_at ASC`,
            agentParams
        );
        const [locals] = await db.query(
            `SELECT p.id, p.local_id, p.agent_id, p.changements, p.statut, p.decision_motif, p.created_at,
                    l.nom AS local_nom, l.arrondissement_id, a.nom AS arrondissement_nom,
                    e.nom AS agent_nom, e.prenom AS agent_prenom
             FROM agent_propositions_locaux p
             JOIN locaux_municipaux l ON l.id = p.local_id AND l.tenant_id = p.tenant_id
             JOIN arrondissements a ON a.id = l.arrondissement_id
             JOIN users e ON e.id = p.agent_id
             WHERE p.tenant_id = ? AND p.statut = 'EN_ATTENTE'${agentFilters}
             ORDER BY p.created_at ASC`,
            agentParams
        );
        res.status(200).json({
            success: true,
            data: { resiliations: termination, modifications_locaux: locals }
        });
    } catch (error) {
        console.error('Erreur chargement propositions agents :', error.message);
        res.status(500).json({ success: false, message: 'Impossible de charger les propositions.' });
    }
};

exports.exportReport = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    try {
        const [rows] = await db.query(
            `SELECT 'BAIL' AS type, b.reference_bail AS reference, l.nom AS local_nom,
                    CONCAT_WS(' ', e.prenom, e.nom) AS commercant, b.statut,
                    DATE_FORMAT(b.date_debut, '%Y-%m-%d') AS date_debut,
                    DATE_FORMAT(b.date_fin, '%Y-%m-%d') AS date_fin, b.loyer_mensuel
             FROM baux b
             JOIN locaux_municipaux l ON l.id = b.local_id AND l.tenant_id = b.tenant_id
             JOIN users e ON e.id = b.commercant_id
             WHERE b.tenant_id = ? AND l.arrondissement_id = ?
             UNION ALL
             SELECT 'DEMANDE', CONCAT('DEMANDE-', d.id), l.nom,
                    CONCAT_WS(' ', e.prenom, e.nom), d.statut,
                    DATE_FORMAT(d.created_at, '%Y-%m-%d'), NULL, NULL
             FROM demandes_locaux d
             JOIN locaux_municipaux l ON l.id = d.local_id AND l.tenant_id = d.tenant_id
             JOIN users e ON e.id = d.commercant_id
             WHERE d.tenant_id = ? AND l.arrondissement_id = ?
             ORDER BY type, reference`,
            [tenantId, req.user.arrondissement_id, tenantId, req.user.arrondissement_id]
        );
        const columns = ['type', 'reference', 'local', 'commercant', 'statut', 'date_debut_ou_demande', 'date_fin', 'loyer_mensuel'];
        const csv = [
            columns.map(csvCell).join(';'),
            ...rows.map((row) => [
                row.type, row.reference, row.local_nom, row.commercant, row.statut,
                row.date_debut, row.date_fin, row.loyer_mensuel
            ].map(csvCell).join(';'))
        ].join('\r\n');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="rapport-arrondissement.csv"');
        res.status(200).send(`\uFEFF${csv}`);
    } catch (error) {
        console.error('Erreur export rapport arrondissement :', error.message);
        res.status(500).json({ success: false, message: 'Impossible de générer le rapport.' });
    }
};

exports.getAuditLog = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) return fail(res, 403, 'Commune non vérifiée.');

    try {
        const agentOnly = isAgent(req);
        const params = [tenantId];
        let where = 'WHERE a.tenant_id = ?';
        if (agentOnly) {
            where += ' AND a.arrondissement_id = ?';
            params.push(req.user.arrondissement_id);
        }
        const [rows] = await db.query(
            `SELECT a.id, a.agent_id, a.arrondissement_id, a.action, a.entity_type, a.entity_id,
                    a.before_data, a.after_data, a.created_at, e.nom, e.prenom, r.nom AS arrondissement_nom
             FROM municipal_agent_audit_log a
             JOIN users e ON e.id = a.agent_id
             JOIN arrondissements r ON r.id = a.arrondissement_id
             ${where}
             ORDER BY a.created_at DESC LIMIT 500`,
            params
        );
        res.status(200).json({ success: true, data: rows });
    } catch (error) {
        console.error('Erreur lecture journal d’audit :', error.message);
        res.status(500).json({ success: false, message: 'Impossible de charger le journal d’audit.' });
    }
};