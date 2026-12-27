const db = require('../config/db');

function isPositiveInteger(value) {
    return Number.isInteger(Number(value)) && Number(value) > 0;
}

function getDemandScope(req, res, localAlias) {
    const role = String(req.user?.role || '').toUpperCase();
    if (role === 'TENANT_ADMIN') return { sql: '', params: [] };
    if (role === 'AGENT_MUNICIPAL') {
        const arrondissementId = Number(req.user.arrondissement_id);
        if (!isPositiveInteger(arrondissementId)) {
            res.status(403).json({
                success: false,
                message: 'Aucun arrondissement actif n’est associé à ce compte agent.'
            });
            return null;
        }
        return {
            sql: ` AND ${localAlias}.arrondissement_id = ?`,
            params: [arrondissementId]
        };
    }
    if (role === 'COMMERCANT') {
        const legacyEntityId = Number(req.user.legacy_entite_id);
        if (!isPositiveInteger(legacyEntityId)) {
            res.status(403).json({
                success: false,
                message: 'Le compte commerçant ne possède pas de correspondance métier active.'
            });
            return null;
        }
        return {
            sql: ' AND d.commercant_id = ?',
            params: [legacyEntityId]
        };
    }

    res.status(403).json({ success: false, message: 'Rôle non autorisé pour les demandes.' });
    return null;
}

function validTenantId(req, res) {
    const tenantId = Number(req.tenant?.id);
    if (!isPositiveInteger(tenantId)) {
        res.status(403).json({ success: false, message: 'Contexte de commune manquant.' });
        return null;
    }
    return tenantId;
}

exports.getAllDemandes = async (req, res) => {
    const tenantId = validTenantId(req, res);
    if (!tenantId) return;
    const scope = getDemandScope(req, res, 'l');
    if (!scope) return;

    try {
        const [rows] = await db.query(
            `SELECT d.id, d.tenant_id, d.commercant_id, d.local_id,
                    d.activite, d.motivation, d.statut, d.motif_decision,
                    d.decided_by, d.decided_at, d.created_at, d.updated_at,
                    l.nom AS local_nom, l.arrondissement_id
             FROM demandes_locaux d
             LEFT JOIN locaux_municipaux l
               ON l.tenant_id = d.tenant_id AND l.id = d.local_id
             WHERE d.tenant_id = ?${scope.sql}
             ORDER BY d.created_at DESC, d.id DESC`,
            [tenantId, ...scope.params]
        );
        return res.status(200).json({ success: true, data: rows });
    } catch (error) {
        console.error('Erreur de lecture tenantée des demandes :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Impossible de charger les demandes de cette commune.'
        });
    }
};

exports.getDemandeById = async (req, res) => {
    const tenantId = validTenantId(req, res);
    if (!tenantId) return;
    const demandeId = Number(req.params.id);
    if (!isPositiveInteger(demandeId)) {
        return res.status(400).json({ success: false, message: 'Identifiant de demande invalide.' });
    }
    const scope = getDemandScope(req, res, 'l');
    if (!scope) return;

    try {
        const [rows] = await db.query(
            `SELECT d.id, d.tenant_id, d.commercant_id, d.local_id,
                    d.activite, d.motivation, d.statut, d.motif_decision,
                    d.decided_by, d.decided_at, d.created_at, d.updated_at,
                    l.nom AS local_nom, l.arrondissement_id
             FROM demandes_locaux d
             LEFT JOIN locaux_municipaux l
               ON l.tenant_id = d.tenant_id AND l.id = d.local_id
             WHERE d.tenant_id = ? AND d.id = ?${scope.sql}
             LIMIT 1`,
            [tenantId, demandeId, ...scope.params]
        );
        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Demande non trouvée dans votre périmètre.'
            });
        }
        return res.status(200).json({ success: true, data: rows[0] });
    } catch (error) {
        console.error('Erreur de lecture tenantée de la demande :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Impossible de charger cette demande.'
        });
    }
};
