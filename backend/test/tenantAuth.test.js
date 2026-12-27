const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

process.env.JWT_ACCESS_SECRET = 'tenant-test-access-secret';
process.env.JWT_REFRESH_SECRET = 'tenant-test-refresh-secret';

const dbPath = require.resolve('../src/config/db');
const dbModule = new Module(dbPath);
const db = { query: async () => { throw new Error('Unexpected database query'); } };
dbModule.filename = dbPath;
dbModule.loaded = true;
dbModule.exports = db;
require.cache[dbPath] = dbModule;

const tenantAuth = require('../src/controllers/tenantAuthController');
const { verifyTenantToken } = require('../src/middlewares/tenantAuthMiddleware');
delete require.cache[dbPath];

function responseDouble() {
    return {
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

function activeMembership(overrides = {}) {
    return {
        membership_id: 7,
        tenant_id: 3,
        role: 'TENANT_ADMIN',
        arrondissement_id: null,
        slug: 'libreville',
        nom: 'Libreville',
        user_id: 12,
        email: 'admin@example.ga',
        user_nom: 'Admin',
        user_prenom: 'Commune',
        ...overrides
    };
}

test('tenant login returns only memberships and a short-lived selection token', async () => {
    const originalQuery = db.query;
    const passwordHash = await bcrypt.hash('correct-password', 4);
    db.query = async (sql) => {
        if (sql.includes('FROM users')) {
            return [[{ id: 12, email: 'admin@example.ga', password_hash: passwordHash }]];
        }
        if (sql.includes('FROM tenant_memberships tm')) {
            return [[
                { tenant_id: 3, role: 'TENANT_ADMIN', arrondissement_id: null, slug: 'libreville', nom: 'Libreville' },
                { tenant_id: 4, role: 'COMMERCANT', arrondissement_id: null, slug: 'owendo', nom: 'Owendo' }
            ]];
        }
        throw new Error(`Unexpected query: ${sql}`);
    };

    try {
        const res = responseDouble();
        await tenantAuth.login({
            body: { email: ' ADMIN@example.ga ', password: 'correct-password' }
        }, res);

        assert.equal(res.statusCode, 200);
        assert.equal(res.body.tenants.length, 2);
        assert.equal(res.body.accessToken, undefined);
        const selection = jwt.verify(res.body.selectionToken, process.env.JWT_ACCESS_SECRET);
        assert.equal(selection.token_type, 'tenant_selection');
        assert.equal(selection.sub, 12);
        assert.equal(selection.tenant_id, undefined);
    } finally {
        db.query = originalQuery;
    }
});

test('tenant selection issues a token only for a verified membership', async () => {
    const originalQuery = db.query;
    db.query = async (sql) => {
        if (sql.includes('FROM tenant_memberships tm')) return [[activeMembership()]];
        if (sql.includes('UPDATE tenant_memberships')) return [{ affectedRows: 1 }];
        throw new Error(`Unexpected query: ${sql}`);
    };

    try {
        const selectionToken = jwt.sign(
            { sub: 12, token_type: 'tenant_selection' },
            process.env.JWT_ACCESS_SECRET,
            { expiresIn: '1m' }
        );
        const res = responseDouble();
        await tenantAuth.selectTenant({
            body: { selectionToken, tenantSlug: 'libreville' }
        }, res);

        assert.equal(res.statusCode, 200);
        assert.equal(res.body.tenant.slug, 'libreville');
        const access = jwt.verify(res.body.accessToken, process.env.JWT_ACCESS_SECRET);
        assert.equal(access.token_type, 'tenant_access');
        assert.equal(access.tenant_id, 3);
        assert.equal(access.membership_id, 7);
        assert.equal(access.role, 'TENANT_ADMIN');
    } finally {
        db.query = originalQuery;
    }
});

test('tenant middleware reloads current membership and attaches verified context', async () => {
    const originalQuery = db.query;
    db.query = async () => [[activeMembership()]];

    try {
        const token = jwt.sign({
            sub: 12,
            membership_id: 7,
            tenant_id: 3,
            tenant_slug: 'libreville',
            role: 'TENANT_ADMIN',
            arrondissement_id: null,
            token_type: 'tenant_access'
        }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1m' });
        const req = { headers: { authorization: `Bearer ${token}` } };
        const res = responseDouble();
        let nextCalled = false;

        await verifyTenantToken(req, res, () => { nextCalled = true; });

        assert.equal(nextCalled, true);
        assert.deepEqual(req.tenant, { id: 3, slug: 'libreville', nom: 'Libreville' });
        assert.equal(req.user.role, 'TENANT_ADMIN');
    } finally {
        db.query = originalQuery;
    }
});

test('tenant middleware rejects a role that no longer matches the membership', async () => {
    const originalQuery = db.query;
    db.query = async () => [[activeMembership({ role: 'COMMERCANT' })]];

    try {
        const token = jwt.sign({
            sub: 12,
            membership_id: 7,
            tenant_id: 3,
            tenant_slug: 'libreville',
            role: 'TENANT_ADMIN',
            arrondissement_id: null,
            token_type: 'tenant_access'
        }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1m' });
        const req = { headers: { authorization: `Bearer ${token}` } };
        const res = responseDouble();
        let nextCalled = false;

        await verifyTenantToken(req, res, () => { nextCalled = true; });

        assert.equal(res.statusCode, 403);
        assert.equal(nextCalled, false);
    } finally {
        db.query = originalQuery;
    }
});

test('tenant middleware rejects an agent membership without an arrondissement', async () => {
    const originalQuery = db.query;
    db.query = async () => [[activeMembership({
        role: 'AGENT_MUNICIPAL',
        arrondissement_id: null
    })]];

    try {
        const token = jwt.sign({
            sub: 12,
            membership_id: 7,
            tenant_id: 3,
            tenant_slug: 'libreville',
            role: 'AGENT_MUNICIPAL',
            arrondissement_id: null,
            token_type: 'tenant_access'
        }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1m' });
        const req = { headers: { authorization: `Bearer ${token}` } };
        const res = responseDouble();
        let nextCalled = false;

        await verifyTenantToken(req, res, () => { nextCalled = true; });

        assert.equal(res.statusCode, 403);
        assert.equal(nextCalled, false);
    } finally {
        db.query = originalQuery;
    }
});

test('tenant logout does not revoke a newer session using an old refresh token', async () => {
    const originalGetConnection = db.getConnection;
    const refreshToken = jwt.sign({
        sub: 12,
        membership_id: 7,
        tenant_id: 3,
        token_type: 'tenant_refresh'
    }, process.env.JWT_REFRESH_SECRET, { expiresIn: '1m' });
    const currentTokenHash = await bcrypt.hash('different-current-token', 4);
    const statements = [];
    let rolledBack = false;

    db.getConnection = async () => ({
        async beginTransaction() {},
        async query(sql) {
            statements.push(sql);
            return [[{ refresh_token_hash: currentTokenHash }]];
        },
        async rollback() { rolledBack = true; },
        async commit() {},
        release() {}
    });

    try {
        const res = responseDouble();
        await tenantAuth.logout({ body: { refreshToken } }, res);

        assert.equal(res.statusCode, 200);
        assert.equal(rolledBack, true);
        assert.equal(statements.length, 1);
        assert.match(statements[0], /SELECT refresh_token_hash/i);
    } finally {
        db.getConnection = originalGetConnection;
    }
});
