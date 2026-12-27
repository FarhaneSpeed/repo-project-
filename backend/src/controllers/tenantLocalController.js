const db = require('../config/db');

function isPositiveInteger(value) {
    return Number.isInteger(Number(value)) && Number(value) > 0;
}

function getDistrictScope(req, res) {
    const role = String(req.user?.role || '').toUpperCase();
    const requestedDistrict = req.query?.arrondissement_id || req.query?.arrondissementId;
    if (role === 'AGENT_MUNICIPAL') {
        const districtId = Number(req.user.arrondissement_id);
        if (!isPositiveInteger(districtId)) {
            res.status(403).json({
                success: false,
                message: 'Aucun arrondissement actif n’est associé à ce compte agent.'
            });
            return undefined;
        }
        if (requestedDistrict && Number(requestedDistrict) !== districtId) {
            res.status(403).json({
                success: false,
                message: 'Accès refusé. Ressource hors de votre arrondissement.'
            });
            return undefined;
        }
        return districtId;
    }

    if (requestedDistrict && !isPositiveInteger(requestedDistrict)) {
        res.status(400).json({
            success: false,
            message: 'Identifiant d’arrondissement invalide.'
        });
        return undefined;
    }
    return requestedDistrict ? Number(requestedDistrict) : null;
}

exports.getAllLocaux = async (req, res) => {
    const tenantId = Number(req.tenant?.id);
    if (!isPositiveInteger(tenantId)) {
        return res.status(403).json({ success: false, message: 'Contexte de commune manquant.' });
    }
    const districtId = getDistrictScope(req, res);
    if (districtId === undefined) return;

    try {
        const isMerchant = String(req.user?.role || '').toUpperCase() === 'COMMERCANT';
        let query = `SELECT l.*, a.nom AS arrondissement_nom, a.code_postal
                     FROM locaux_municipaux l
                     JOIN arrondissements a
                       ON a.tenant_id = l.tenant_id
                      AND a.id = l.arrondissement_id
                     WHERE l.tenant_id = ? AND a.tenant_id = ?`;
        const params = [tenantId, tenantId];
        if (isMerchant) query += " AND l.statut = 'DISPONIBLE'";
        if (districtId) {
            query += ' AND l.arrondissement_id = ?';
            params.push(districtId);
        }
        query += ' ORDER BY l.id ASC';

        const [rows] = await db.query(query, params);
        return res.status(200).json({ success: true, data: rows });
    } catch (error) {
        console.error('Erreur de lecture tenantée des locaux :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Impossible de charger les locaux de cette commune.'
        });
    }
};

exports.getLocalById = async (req, res) => {
    const tenantId = Number(req.tenant?.id);
    if (!isPositiveInteger(tenantId)) {
        return res.status(403).json({ success: false, message: 'Contexte de commune manquant.' });
    }
    const localId = Number(req.params.id);
    if (!isPositiveInteger(localId)) {
        return res.status(400).json({ success: false, message: 'Identifiant de local invalide.' });
    }
    const districtId = getDistrictScope(req, res);
    if (districtId === undefined) return;

    try {
        const isMerchant = String(req.user?.role || '').toUpperCase() === 'COMMERCANT';
        let query = `SELECT l.*, a.nom AS arrondissement_nom, a.code_postal
                     FROM locaux_municipaux l
                     JOIN arrondissements a
                       ON a.tenant_id = l.tenant_id
                      AND a.id = l.arrondissement_id
                     WHERE l.tenant_id = ? AND a.tenant_id = ? AND l.id = ?`;
        const params = [tenantId, tenantId, localId];
        if (isMerchant) query += " AND l.statut = 'DISPONIBLE'";
        if (districtId) {
            query += ' AND l.arrondissement_id = ?';
            params.push(districtId);
        }
        const [rows] = await db.query(query, params);
        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Local municipal non trouvé dans cette commune.'
            });
        }
        return res.status(200).json({ success: true, data: rows[0] });
    } catch (error) {
        console.error('Erreur de lecture tenantée du local :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Impossible de charger ce local.'
        });
    }
};
