const db = require('../config/db');

function isPositiveInteger(value) {
    return Number.isInteger(Number(value)) && Number(value) > 0;
}

function getLeaseScope(req, res) {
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
        return { sql: ' AND l.arrondissement_id = ?', params: [arrondissementId] };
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
        return { sql: ' AND b.commercant_id = ?', params: [legacyEntityId] };
    }
    res.status(403).json({ success: false, message: 'Rôle non autorisé pour les baux.' });
    return null;
}

function tenantIdFromRequest(req, res) {
    const tenantId = Number(req.tenant?.id);
    if (!isPositiveInteger(tenantId)) {
        res.status(403).json({ success: false, message: 'Contexte de commune manquant.' });
        return null;
    }
    return tenantId;
}

const LEASE_SELECT = `SELECT b.id, b.tenant_id, b.reference_bail,
                             b.commercant_id, b.local_id, b.date_debut,
                             b.date_fin, b.loyer_mensuel, b.statut,
                             b.signature_admin, b.signature_commercant,
                             b.signe_admin_le, b.signe_commercant_le,
                             b.motif_resiliation, b.contrat_titre, b.created_at,
                             u.nom AS commercant_nom, u.prenom AS commercant_prenom,
                             l.nom AS local_nom, l.type_local AS local_type,
                             l.arrondissement_id, a.nom AS arrondissement_nom
                      FROM baux b
                      LEFT JOIN tenant_memberships tm
                        ON tm.tenant_id = b.tenant_id AND tm.statut = 'ACTIVE'
                      LEFT JOIN users u
                        ON u.id = tm.user_id
                       AND u.legacy_entite_id = b.commercant_id
                       AND u.statut = 'ACTIVE'
                      LEFT JOIN locaux_municipaux l
                        ON l.tenant_id = b.tenant_id AND l.id = b.local_id
                      LEFT JOIN arrondissements a
                        ON a.tenant_id = b.tenant_id AND a.id = l.arrondissement_id`;

exports.getAllBaux = async (req, res) => {
    const tenantId = tenantIdFromRequest(req, res);
    if (!tenantId) return;
    const scope = getLeaseScope(req, res);
    if (!scope) return;

    try {
        let query = `${LEASE_SELECT} WHERE b.tenant_id = ?${scope.sql}`;
        const params = [tenantId, ...scope.params];
        const { statut } = req.query || {};
        if (typeof statut === 'string' && statut && statut !== 'ALL') {
            query += ' AND b.statut = ?';
            params.push(statut);
        }
        query += ' ORDER BY b.date_debut DESC, b.id DESC';

        const [rows] = await db.query(query, params);
        return res.status(200).json({ success: true, data: rows });
    } catch (error) {
        console.error('Erreur de lecture tenantée des baux :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Impossible de charger les baux de cette commune.'
        });
    }
};

exports.getBailById = async (req, res) => {
    const tenantId = tenantIdFromRequest(req, res);
    if (!tenantId) return;
    const bailId = Number(req.params.id);
    if (!isPositiveInteger(bailId)) {
        return res.status(400).json({ success: false, message: 'Identifiant de bail invalide.' });
    }
    const scope = getLeaseScope(req, res);
    if (!scope) return;

    try {
        const [rows] = await db.query(
            `${LEASE_SELECT} WHERE b.tenant_id = ? AND b.id = ?${scope.sql} LIMIT 1`,
            [tenantId, bailId, ...scope.params]
        );
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Bail non trouvé dans votre périmètre.' });
        }
        return res.status(200).json({ success: true, data: rows[0] });
    } catch (error) {
        console.error('Erreur de lecture tenantée du bail :', error.message);
        return res.status(500).json({ success: false, message: 'Impossible de charger ce bail.' });
    }
};
