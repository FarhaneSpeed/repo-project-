const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { checkRoleAndGeo } = require('./accessControl');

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
            const [users] = await db.query(
                `SELECT e.archived_at, e.arrondissement_id AS entity_arrondissement_id,
                        r.role, r.arrondissement_id AS role_arrondissement_id
                 FROM entites e
                 LEFT JOIN roles_geolocalises r ON r.utilisateur_id = e.id
                 WHERE e.id = ?`,
                [user.id]
            );
            if (users.length === 0 || users[0].archived_at) {
                return res.status(403).json({ success: false, message: 'Ce compte est archivé ou introuvable.' });
            }
            const currentRole = users[0].role || 'COMMERCANT';
            const currentArrondissementId =
                users[0].role_arrondissement_id ?? users[0].entity_arrondissement_id;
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