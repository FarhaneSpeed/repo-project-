const ACCESS_MATRIX = Object.freeze({
    PROFILE_READ: ['SUPER_ADMIN', 'AGENT_MUNICIPAL'],
    PROFILE_UPDATE: ['SUPER_ADMIN', 'AGENT_MUNICIPAL'],
    ARRONDISSEMENT_READ: ['SUPER_ADMIN', 'AGENT_MUNICIPAL', 'COMMERCANT'],
    ARRONDISSEMENT_MANAGE: ['SUPER_ADMIN'],
    LOCAL_READ: ['SUPER_ADMIN', 'AGENT_MUNICIPAL', 'COMMERCANT'],
    LOCAL_MANAGE: ['SUPER_ADMIN'],
    USER_MANAGE: ['SUPER_ADMIN'],
    MERCHANT_DASHBOARD: ['SUPER_ADMIN', 'COMMERCANT'],
    MERCHANT_LOCAL_READ: ['COMMERCANT'],
    DEMAND_CREATE: ['COMMERCANT'],
    DEMAND_READ: ['SUPER_ADMIN', 'AGENT_MUNICIPAL'],
    DEMAND_DECIDE: ['SUPER_ADMIN'],
    MERCHANT_PROFILE_UPDATE: ['SUPER_ADMIN', 'COMMERCANT'],
    LEASE_SIGNATURE: ['SUPER_ADMIN', 'COMMERCANT'],
    MERCHANT_MESSAGES_READ: ['SUPER_ADMIN', 'COMMERCANT'],
    MERCHANT_MESSAGE_READ: ['SUPER_ADMIN', 'COMMERCANT'],
    LEASE_READ: ['SUPER_ADMIN', 'AGENT_MUNICIPAL'],
    CONTRACT_TEMPLATE_READ: ['SUPER_ADMIN', 'AGENT_MUNICIPAL'],
    CONTRACT_TEMPLATE_MANAGE: ['SUPER_ADMIN'],
    LEASE_CREATE: ['SUPER_ADMIN', 'AGENT_MUNICIPAL'],
    LEASE_DATES_UPDATE: ['SUPER_ADMIN', 'AGENT_MUNICIPAL'],
    LEASE_TERMINATE: ['SUPER_ADMIN'],
    LEASE_DELETE_DRAFT: ['SUPER_ADMIN', 'AGENT_MUNICIPAL'],
    MUNICIPAL_MESSAGES_READ: ['SUPER_ADMIN'],
    MUNICIPAL_MESSAGES_SEND: ['SUPER_ADMIN'],
    MESSAGE_ATTACHMENT_READ: ['SUPER_ADMIN', 'COMMERCANT'],
    AGENT_DASHBOARD_READ: ['AGENT_MUNICIPAL'],
    AGENT_INSTRUCTION_WRITE: ['AGENT_MUNICIPAL'],
    AGENT_DOCUMENT_WRITE: ['AGENT_MUNICIPAL', 'COMMERCANT'],
    MERCHANT_DEMAND_DOCUMENT_UPLOAD: ['COMMERCANT'],
    AGENT_DOCUMENT_READ: ['AGENT_MUNICIPAL', 'SUPER_ADMIN', 'COMMERCANT'],
    AGENT_DOCUMENT_VERIFY: ['AGENT_MUNICIPAL', 'SUPER_ADMIN'],
    AGENT_COMPLEMENT_REQUEST: ['AGENT_MUNICIPAL'],
    MERCHANT_COMPLEMENT_REPLY: ['COMMERCANT'],
    AGENT_LEASE_REMINDER: ['AGENT_MUNICIPAL'],
    AGENT_LEASE_ANNEX: ['AGENT_MUNICIPAL'],
    AGENT_CASE_READ: ['AGENT_MUNICIPAL', 'SUPER_ADMIN'],
    AGENT_FIELD_REPORT_WRITE: ['AGENT_MUNICIPAL'],
    AGENT_ANOMALY_WRITE: ['AGENT_MUNICIPAL'],
    AGENT_TERMINATION_PROPOSE: ['AGENT_MUNICIPAL'],
    AGENT_PROPOSAL_READ: ['AGENT_MUNICIPAL', 'SUPER_ADMIN'],
    AGENT_TERMINATION_REVIEW: ['SUPER_ADMIN'],
    AGENT_LOCAL_CHANGE_PROPOSE: ['AGENT_MUNICIPAL'],
    AGENT_LOCAL_CHANGE_REVIEW: ['SUPER_ADMIN'],
    AGENT_MAINTENANCE_SET: ['AGENT_MUNICIPAL'],
    AGENT_NOTICE_SEND: ['AGENT_MUNICIPAL'],
    AGENT_REPORT_EXPORT: ['AGENT_MUNICIPAL'],
    AGENT_NOTIFICATION_READ: ['AGENT_MUNICIPAL', 'SUPER_ADMIN'],
    AGENT_AUDIT_READ: ['AGENT_MUNICIPAL', 'SUPER_ADMIN'],
    PAYMENT_MERCHANT_READ: ['COMMERCANT'],
    PAYMENT_MERCHANT_PAY: ['COMMERCANT'],
    PAYMENT_ADMIN_READ: ['SUPER_ADMIN'],
    PAYMENT_ADMIN_CREATE: ['SUPER_ADMIN']
});

function isAgent(req) {
    return String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
}

function agentArrondissementId(req) {
    return isAgent(req) ? Number(req.user.arrondissement_id) : null;
}

function agentScope(req, column) {
    if (!isAgent(req)) return { sql: '', params: [] };
    return { sql: ` AND ${column} = ?`, params: [agentArrondissementId(req)] };
}

function authorize(action) {
    const allowedRoles = ACCESS_MATRIX[action];
    if (!allowedRoles) throw new Error(`Unknown access action: ${action}`);

    return (req, res, next) => {
        const role = String(req.user?.role || '').toUpperCase();
        if (!allowedRoles.includes(role)) {
            return res.status(403).json({
                success: false,
                message: `Accès interdit pour le rôle : ${role || 'INCONNU'}`
            });
        }

        if (role === 'AGENT_MUNICIPAL') {
            const authenticatedDistrict = Number(req.user.arrondissement_id);
            if (!Number.isInteger(authenticatedDistrict) || authenticatedDistrict <= 0) {
                return res.status(403).json({
                    success: false,
                    message: 'Accès refusé. Votre compte n’est associé à aucun arrondissement.'
                });
            }
            const requestedDistrict =
                req.params?.arrondissement_id ||
                req.params?.arrondissementId ||
                req.body?.arrondissement_id ||
                req.query?.arrondissement_id ||
                req.query?.arrondissementId;
            if (requestedDistrict &&
                Number(requestedDistrict) !== authenticatedDistrict) {
                return res.status(403).json({
                    success: false,
                    message: 'Accès refusé. Ressource hors de votre arrondissement.'
                });
            }
        }

        return next();
    };
}

function checkRoleAndGeo(allowedRoles) {
    return (req, res, next) => {
        const role = String(req.user?.role || '').toUpperCase();
        if (!allowedRoles.map((value) => String(value).toUpperCase()).includes(role)) {
            return res.status(403).json({
                success: false,
                message: `Accès interdit pour le rôle : ${role || 'INCONNU'}`
            });
        }
        if (role === 'AGENT_MUNICIPAL') {
            const requestedDistrict =
                req.params?.arrondissement_id ||
                req.params?.arrondissementId ||
                req.body?.arrondissement_id ||
                req.query?.arrondissement_id ||
                req.query?.arrondissementId;
            if (requestedDistrict &&
                Number(requestedDistrict) !== Number(req.user.arrondissement_id)) {
                return res.status(403).json({
                    success: false,
                    message: 'Accès refusé. Ressource hors de votre arrondissement.'
                });
            }
        }
        return next();
    };
}

module.exports = {
    ACCESS_MATRIX,
    agentArrondissementId,
    agentScope,
    authorize,
    checkRoleAndGeo,
    isAgent
};
