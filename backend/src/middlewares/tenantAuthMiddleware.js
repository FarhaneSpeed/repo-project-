const jwt = require('jsonwebtoken');
const db = require('../config/db');

function isPositiveInteger(value) {
    return Number.isInteger(Number(value)) && Number(value) > 0;
}

async function verifyTenantToken(req, res, next) {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
        return res.status(401).json({
            success: false,
            message: 'Jeton tenanté manquant.'
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    } catch {
        return res.status(401).json({
            success: false,
            message: 'Jeton tenanté invalide ou expiré.'
        });
    }
    if (decoded.token_type !== 'tenant_access' ||
        !isPositiveInteger(decoded.sub) ||
        !isPositiveInteger(decoded.membership_id) ||
        !isPositiveInteger(decoded.tenant_id)) {
        return res.status(401).json({
            success: false,
            message: 'Jeton tenanté invalide ou expiré.'
        });
    }

    try {
        const [rows] = await db.query(
            `SELECT tm.id AS membership_id, tm.tenant_id, tm.role,
                    tm.arrondissement_id, c.slug, c.nom, u.id AS user_id,
                    u.email, u.legacy_entite_id
             FROM tenant_memberships tm
             JOIN communes c ON c.id = tm.tenant_id
             JOIN users u ON u.id = tm.user_id
             WHERE tm.id = ? AND tm.user_id = ? AND tm.tenant_id = ?
               AND tm.statut = 'ACTIVE'
               AND c.statut = 'ACTIVE'
               AND u.statut = 'ACTIVE'
             LIMIT 1`,
            [decoded.membership_id, decoded.sub, decoded.tenant_id]
        );
        const membership = rows[0];
        if (!membership ||
            membership.role !== decoded.role ||
            membership.slug !== decoded.tenant_slug ||
            Number(membership.arrondissement_id || 0) !== Number(decoded.arrondissement_id || 0) ||
            (membership.role === 'AGENT_MUNICIPAL' && !membership.arrondissement_id)) {
            return res.status(403).json({
                success: false,
                message: 'Adhésion invalide, suspendue ou modifiée.'
            });
        }

        req.user = {
            id: membership.user_id,
            email: membership.email,
            legacy_entite_id: membership.legacy_entite_id,
            tenant_id: membership.tenant_id,
            membership_id: membership.membership_id,
            role: membership.role,
            arrondissement_id: membership.arrondissement_id
        };
        req.tenant = {
            id: membership.tenant_id,
            slug: membership.slug,
            nom: membership.nom
        };
        return next();
    } catch (error) {
        console.error('Erreur de vérification de l’adhésion tenantée :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Impossible de vérifier l’adhésion à la commune.'
        });
    }
}

module.exports = { verifyTenantToken };
