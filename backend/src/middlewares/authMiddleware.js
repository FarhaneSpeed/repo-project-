const jwt = require('jsonwebtoken');
const { checkRoleAndGeo } = require('./accessControl');
const session = require('../services/sessionService');

// 1. Middleware de vérification du Token JWT
exports.verifyToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ success: false, message: 'Accès refusé. Jeton manquant.' });
    }

    jwt.verify(token, process.env.JWT_ACCESS_SECRET, async (err, user) => {
        if (err) {
            return res.status(403).json({ success: false, message: 'Jeton invalide ou expiré.' });
        }
        try {
            const membership = await session.findActiveMembership(user.id, user.tenant_id);
            if (!membership) {
                return res.status(403).json({ success: false, message: 'Session invalide. Veuillez vous reconnecter.' });
            }
            const currentRole = session.apiRole(membership.role);
            const currentArrondissementId = membership.arrondissement_id;
            if (currentRole === 'AGENT_MUNICIPAL' && !currentArrondissementId) {
                return res.status(403).json({
                    success: false,
                    message: 'Aucun arrondissement n’est associé à ce compte agent.'
                });
            }
            if (user.role !== currentRole ||
                Number(user.arrondissement_id) !== Number(currentArrondissementId)) {
                return res.status(403).json({
                    success: false,
                    message: 'Jeton invalide ou expiré : votre rôle ou affectation a changé. Veuillez vous reconnecter.'
                });
            }
            req.user = {
                ...user,
                role: currentRole,
                arrondissement_id: currentArrondissementId
            };
            return next();
        } catch (error) {
            console.error('Erreur de vérification du statut du compte :', error.message);
            return res.status(500).json({ success: false, message: 'Impossible de vérifier le statut du compte.' });
        }
    });
};

exports.checkRoleAndGeo = checkRoleAndGeo;