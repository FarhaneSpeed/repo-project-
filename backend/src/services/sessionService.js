const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

// L'application utilise encore SUPER_ADMIN pour l'administrateur d'une commune.
const apiRole = (role) => (role === 'TENANT_ADMIN' ? 'SUPER_ADMIN' : role);

// SHA-256 et non bcrypt : bcrypt ignore tout ce qui dépasse 72 octets.
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const MEMBERSHIP_SELECT = `
    SELECT m.id, m.tenant_id, m.role, m.arrondissement_id, c.slug, c.nom
    FROM tenant_memberships m
    JOIN communes c ON c.id = m.tenant_id
    JOIN users u ON u.id = m.user_id
    WHERE m.statut = 'ACTIVE' AND c.statut = 'ACTIVE' AND u.statut = 'ACTIVE'`;

async function findUserByEmail(email) {
    const [rows] = await db.query(
        `SELECT u.id, u.email, u.password_hash, u.nom, u.prenom, u.profile_photo_url,
                u.statut, e.type_entite
         FROM users u
         LEFT JOIN entites e ON e.id = u.id
         WHERE u.email = ?`,
        [email]
    );
    return rows[0] || null;
}

async function findMemberships(userId) {
    const [rows] = await db.query(`${MEMBERSHIP_SELECT} AND m.user_id = ? ORDER BY c.nom`, [userId]);
    return rows;
}

async function findActiveMembership(userId, tenantId) {
    if (!userId || !tenantId) return null;
    const [rows] = await db.query(
        `${MEMBERSHIP_SELECT} AND m.user_id = ? AND m.tenant_id = ?`,
        [userId, tenantId]
    );
    return rows[0] || null;
}

function signTokens(user, membership) {
    const payload = {
        id: user.id,
        email: user.email,
        role: apiRole(membership.role),
        arrondissement_id: membership.arrondissement_id,
        tenant_id: membership.tenant_id
    };
    const sign = (secret, expiresIn) =>
        jwt.sign(payload, secret, { expiresIn, jwtid: crypto.randomUUID() });
    return {
        accessToken: sign(process.env.JWT_ACCESS_SECRET, '1h'),
        refreshToken: sign(process.env.JWT_REFRESH_SECRET, '7d')
    };
}

async function storeRefreshToken(membershipId, token) {
    await db.query('UPDATE tenant_memberships SET refresh_token_hash = ? WHERE id = ?',
        [hashToken(token), membershipId]);
}

async function rotateRefreshToken(membershipId, oldToken, newToken) {
    const [result] = await db.query(
        'UPDATE tenant_memberships SET refresh_token_hash = ? WHERE id = ? AND refresh_token_hash = ?',
        [hashToken(newToken), membershipId, hashToken(oldToken)]
    );
    return result.affectedRows === 1;
}

async function revokeRefreshToken(token) {
    const [result] = await db.query(
        'UPDATE tenant_memberships SET refresh_token_hash = NULL WHERE refresh_token_hash = ?',
        [hashToken(token)]
    );
    return result.affectedRows > 0;
}

module.exports = {
    apiRole,
    findUserByEmail,
    findMemberships,
    findActiveMembership,
    signTokens,
    storeRefreshToken,
    rotateRefreshToken,
    revokeRefreshToken
};
