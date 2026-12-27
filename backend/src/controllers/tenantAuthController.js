const db = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const ACCESS_TOKEN_TTL = '1h';
const REFRESH_TOKEN_TTL = '7d';
const SELECTION_TOKEN_TTL = '10m';

function isPositiveInteger(value) {
    return Number.isInteger(Number(value)) && Number(value) > 0;
}

function signTenantTokens(user, membership) {
    const claims = {
        sub: user.id,
        membership_id: membership.membership_id,
        tenant_id: membership.tenant_id,
        tenant_slug: membership.slug,
        role: membership.role,
        arrondissement_id: membership.arrondissement_id ?? null
    };
    return {
        accessToken: jwt.sign(
            { ...claims, token_type: 'tenant_access' },
            process.env.JWT_ACCESS_SECRET,
            { expiresIn: ACCESS_TOKEN_TTL }
        ),
        refreshToken: jwt.sign(
            { ...claims, token_type: 'tenant_refresh' },
            process.env.JWT_REFRESH_SECRET,
            { expiresIn: REFRESH_TOKEN_TTL }
        )
    };
}

async function findActiveMembership(userId, slug) {
    const [rows] = await db.query(
        `SELECT tm.id AS membership_id, tm.tenant_id, tm.role,
                tm.arrondissement_id, c.slug, c.nom,
                u.id AS user_id, u.email, u.nom AS user_nom,
                u.prenom AS user_prenom
         FROM tenant_memberships tm
         JOIN communes c ON c.id = tm.tenant_id
         JOIN users u ON u.id = tm.user_id
         WHERE tm.user_id = ? AND c.slug = ?
           AND tm.statut = 'ACTIVE'
           AND c.statut = 'ACTIVE'
           AND u.statut = 'ACTIVE'
         LIMIT 1`,
        [userId, slug]
    );
    return rows[0] || null;
}

async function storeRefreshToken(membershipId, refreshToken) {
    const refreshTokenHash = await bcrypt.hash(refreshToken, 12);
    const [result] = await db.query(
        `UPDATE tenant_memberships
         SET refresh_token_hash = ?
         WHERE id = ? AND statut = 'ACTIVE'`,
        [refreshTokenHash, membershipId]
    );
    if (result.affectedRows !== 1) {
        throw new Error('Membership became inactive while issuing its refresh token.');
    }
}

exports.login = async (req, res) => {
    const body = req.body || {};
    const email = String(body.email || '').trim().toLowerCase();
    const password = body.password;
    if (!email || typeof password !== 'string' || password.length === 0) {
        return res.status(400).json({
            success: false,
            message: 'Veuillez fournir un email et un mot de passe.'
        });
    }

    try {
        const [users] = await db.query(
            `SELECT id, email, password_hash
             FROM users
             WHERE LOWER(email) = LOWER(?) AND statut = 'ACTIVE'
             LIMIT 1`,
            [email]
        );
        const user = users[0];
        if (!user || !(await bcrypt.compare(password, user.password_hash))) {
            return res.status(401).json({
                success: false,
                message: 'Identifiants invalides.'
            });
        }

        const [memberships] = await db.query(
            `SELECT tm.tenant_id, tm.role, tm.arrondissement_id,
                    c.slug, c.nom
             FROM tenant_memberships tm
             JOIN communes c ON c.id = tm.tenant_id
             WHERE tm.user_id = ?
               AND tm.statut = 'ACTIVE'
               AND c.statut = 'ACTIVE'
             ORDER BY c.nom ASC`,
            [user.id]
        );
        if (memberships.length === 0) {
            return res.status(403).json({
                success: false,
                message: 'Aucune adhésion active à une commune.'
            });
        }

        const selectionToken = jwt.sign(
            { sub: user.id, token_type: 'tenant_selection' },
            process.env.JWT_ACCESS_SECRET,
            { expiresIn: SELECTION_TOKEN_TTL }
        );
        return res.status(200).json({
            success: true,
            selectionToken,
            tenants: memberships.map(({ tenant_id, slug, nom, role, arrondissement_id }) => ({
                id: tenant_id,
                slug,
                nom,
                role,
                arrondissement_id
            }))
        });
    } catch (error) {
        console.error('Erreur de connexion tenantée :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Erreur serveur lors de la connexion.'
        });
    }
};

exports.selectTenant = async (req, res) => {
    const { selectionToken, tenantSlug } = req.body || {};
    if (typeof selectionToken !== 'string' || typeof tenantSlug !== 'string' || !tenantSlug.trim()) {
        return res.status(400).json({
            success: false,
            message: 'Le jeton de sélection et le code de la commune sont obligatoires.'
        });
    }

    let selection;
    try {
        selection = jwt.verify(selectionToken, process.env.JWT_ACCESS_SECRET);
    } catch {
        return res.status(401).json({
            success: false,
            message: 'Jeton de sélection invalide ou expiré.'
        });
    }
    if (selection.token_type !== 'tenant_selection' || !isPositiveInteger(selection.sub)) {
        return res.status(401).json({
            success: false,
            message: 'Jeton de sélection invalide ou expiré.'
        });
    }

    try {
        const membership = await findActiveMembership(Number(selection.sub), tenantSlug.trim());
        if (!membership) {
            return res.status(403).json({
                success: false,
                message: 'Aucune adhésion active à cette commune.'
            });
        }

        const user = {
            id: membership.user_id,
            email: membership.email,
            nom: membership.user_nom,
            prenom: membership.user_prenom
        };
        const tokens = signTenantTokens(user, membership);
        await storeRefreshToken(membership.membership_id, tokens.refreshToken);

        return res.status(200).json({
            success: true,
            ...tokens,
            user,
            tenant: {
                id: membership.tenant_id,
                slug: membership.slug,
                nom: membership.nom
            },
            membership: {
                id: membership.membership_id,
                role: membership.role,
                arrondissement_id: membership.arrondissement_id
            }
        });
    } catch (error) {
        console.error('Erreur de sélection de commune :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Erreur serveur lors de la sélection de commune.'
        });
    }
};

exports.refresh = async (req, res) => {
    const refreshToken = req.body?.refreshToken;
    if (typeof refreshToken !== 'string' || !refreshToken) {
        return res.status(401).json({
            success: false,
            message: 'Jeton de renouvellement manquant.'
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch {
        return res.status(401).json({
            success: false,
            message: 'Jeton de renouvellement invalide ou expiré.'
        });
    }
    if (decoded.token_type !== 'tenant_refresh' ||
        !isPositiveInteger(decoded.membership_id) ||
        !isPositiveInteger(decoded.sub) ||
        !isPositiveInteger(decoded.tenant_id)) {
        return res.status(401).json({
            success: false,
            message: 'Jeton de renouvellement invalide ou expiré.'
        });
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT tm.id AS membership_id, tm.tenant_id, tm.role,
                    tm.arrondissement_id, tm.refresh_token_hash,
                    c.slug, u.id AS user_id, u.email
             FROM tenant_memberships tm
             JOIN communes c ON c.id = tm.tenant_id
             JOIN users u ON u.id = tm.user_id
             WHERE tm.id = ? AND tm.user_id = ?
               AND tm.tenant_id = ?
               AND tm.statut = 'ACTIVE'
               AND c.statut = 'ACTIVE'
               AND u.statut = 'ACTIVE'
             FOR UPDATE`,
            [decoded.membership_id, decoded.sub, decoded.tenant_id]
        );
        const membership = rows[0];
        if (!membership?.refresh_token_hash ||
            membership.role !== decoded.role ||
            Number(membership.arrondissement_id || 0) !== Number(decoded.arrondissement_id || 0) ||
            membership.slug !== decoded.tenant_slug ||
            !(await bcrypt.compare(refreshToken, membership.refresh_token_hash))) {
            await connection.rollback();
            return res.status(401).json({
                success: false,
                message: 'Jeton de renouvellement révoqué.'
            });
        }

        const tokens = signTenantTokens(
            { id: membership.user_id, email: membership.email },
            membership
        );
        const refreshTokenHash = await bcrypt.hash(tokens.refreshToken, 12);
        await connection.query(
            `UPDATE tenant_memberships
             SET refresh_token_hash = ?
             WHERE id = ?`,
            [refreshTokenHash, membership.membership_id]
        );
        await connection.commit();
        return res.status(200).json({ success: true, ...tokens });
    } catch (error) {
        await connection.rollback();
        console.error('Erreur de renouvellement de session tenantée :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Erreur serveur lors du renouvellement de session.'
        });
    } finally {
        connection.release();
    }
};

exports.logout = async (req, res) => {
    const refreshToken = req.body?.refreshToken;
    if (typeof refreshToken !== 'string' || !refreshToken) {
        return res.status(200).json({ success: true });
    }

    let decoded;
    try {
        decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch {
        return res.status(200).json({ success: true });
    }
    if (decoded.token_type !== 'tenant_refresh' ||
        !isPositiveInteger(decoded.membership_id) ||
        !isPositiveInteger(decoded.sub) ||
        !isPositiveInteger(decoded.tenant_id)) {
        return res.status(200).json({ success: true });
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT refresh_token_hash
             FROM tenant_memberships
             WHERE id = ? AND user_id = ? AND tenant_id = ?
             FOR UPDATE`,
            [decoded.membership_id, decoded.sub, decoded.tenant_id]
        );
        if (!rows[0]?.refresh_token_hash ||
            !(await bcrypt.compare(refreshToken, rows[0].refresh_token_hash))) {
            await connection.rollback();
            return res.status(200).json({ success: true });
        }
        await connection.query(
            `UPDATE tenant_memberships
             SET refresh_token_hash = NULL
             WHERE id = ?`,
            [decoded.membership_id]
        );
        await connection.commit();
        return res.status(200).json({ success: true });
    } catch (error) {
        await connection.rollback();
        console.error('Erreur de déconnexion tenantée :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Erreur serveur lors de la déconnexion.'
        });
    } finally {
        connection.release();
    }
};

exports.getContext = (req, res) => res.status(200).json({
    success: true,
    user: {
        id: req.user.id,
        email: req.user.email
    },
    tenant: req.tenant,
    membership: {
        id: req.user.membership_id,
        role: req.user.role,
        arrondissement_id: req.user.arrondissement_id
    }
});
