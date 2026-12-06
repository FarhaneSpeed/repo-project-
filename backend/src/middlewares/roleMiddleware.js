// Middleware de contrôle des rôles et de la géolocalisation
exports.checkRoleAndGeo = (allowedRoles) => {
    return (req, res, next) => {
        try {
            if (!req.user || !req.user.role) {
                return res.status(403).json({ success: false, message: 'Rôle utilisateur introuvable dans le jeton.' });
            }

            const userRole = req.user.role.toUpperCase();
            const normalizedAllowedRoles = allowedRoles.map(r => r.toUpperCase());

            if (!normalizedAllowedRoles.includes(userRole)) {
                return res.status(403).json({ 
                    success: false, 
                    message: `Accès interdit pour le rôle : ${userRole}` 
                });
            }

            // Si c'est un Super Admin, accès global autorisé partout
            if (userRole === 'SUPER_ADMIN') {
                return next();
            }

            // Si c'est un Agent Municipal, vérifier son rattachement géographique
            if (userRole === 'AGENT_MUNICIPAL') {
                const targetArrondissementId =
                    req.params.arrondissementId ||
                    req.params.arrondissement_id ||
                    req.body.arrondissement_id ||
                    req.query.arrondissementId ||
                    req.query.arrondissement_id;
                if (targetArrondissementId && parseInt(targetArrondissementId) !== parseInt(req.user.arrondissement_id)) {
                    return res.status(403).json({ 
                        success: false, 
                        message: 'Accès refusé. Ressource hors de votre arrondissement.' 
                    });
                }
            }

            next();
        } catch (error) {
            console.error('Erreur middleware rôles :', error.message);
            res.status(500).json({ success: false, message: 'Erreur serveur interne.' });
        }
    };
};