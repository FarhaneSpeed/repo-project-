const db = require('../config/db');

function isPositiveInteger(value) {
    return Number.isInteger(Number(value)) && Number(value) > 0;
}

function getAgentDistrict(req, res) {
    if (String(req.user?.role || '').toUpperCase() !== 'AGENT_MUNICIPAL') return null;
    const arrondissementId = Number(req.user.arrondissement_id);
    if (!isPositiveInteger(arrondissementId)) {
        res.status(403).json({
            success: false,
            message: 'Aucun arrondissement actif n’est associé à ce compte agent.'
        });
        return undefined;
    }
    return arrondissementId;
}

exports.getAllArrondissements = async (req, res) => {
    const tenantId = Number(req.tenant?.id);
    if (!isPositiveInteger(tenantId)) {
        return res.status(403).json({ success: false, message: 'Contexte de commune manquant.' });
    }
    const districtId = getAgentDistrict(req, res);
    if (districtId === undefined) return;

    try {
        const [rows] = await db.query(
            `SELECT id, tenant_id, nom, code_postal, description
             FROM arrondissements
             WHERE tenant_id = ?${districtId ? ' AND id = ?' : ''}
             ORDER BY id ASC`,
            districtId ? [tenantId, districtId] : [tenantId]
        );
        return res.status(200).json({ success: true, data: rows });
    } catch (error) {
        console.error('Erreur de lecture tenantée des arrondissements :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Impossible de charger les arrondissements de cette commune.'
        });
    }
};

exports.getArrondissementById = async (req, res) => {
    const tenantId = Number(req.tenant?.id);
    if (!isPositiveInteger(tenantId)) {
        return res.status(403).json({ success: false, message: 'Contexte de commune manquant.' });
    }
    const requestedId = Number(req.params.id);
    if (!isPositiveInteger(requestedId)) {
        return res.status(400).json({ success: false, message: 'Identifiant d’arrondissement invalide.' });
    }
    const districtId = getAgentDistrict(req, res);
    if (districtId === undefined) return;

    try {
        const [rows] = await db.query(
            `SELECT id, tenant_id, nom, code_postal, description
             FROM arrondissements
             WHERE tenant_id = ? AND id = ?${districtId ? ' AND id = ?' : ''}
             LIMIT 1`,
            districtId
                ? [tenantId, requestedId, districtId]
                : [tenantId, requestedId]
        );
        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Arrondissement non trouvé dans cette commune.'
            });
        }
        return res.status(200).json({ success: true, data: rows[0] });
    } catch (error) {
        console.error('Erreur de lecture tenantée de l’arrondissement :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Impossible de charger cet arrondissement.'
        });
    }
};
