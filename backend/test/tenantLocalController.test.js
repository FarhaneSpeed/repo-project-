const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const dbPath = require.resolve('../src/config/db');
const dbModule = new Module(dbPath);
const db = { query: async () => { throw new Error('Unexpected database query'); } };
dbModule.filename = dbPath;
dbModule.loaded = true;
dbModule.exports = db;
require.cache[dbPath] = dbModule;

const tenantLocalController = require('../src/controllers/tenantLocalController');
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

test('tenant local listing uses authenticated tenant and ignores client tenant filters', async () => {
    const originalQuery = db.query;
    let executedQuery;
    let executedParams;
    db.query = async (sql, params) => {
        executedQuery = sql;
        executedParams = params;
        return [[{ id: 21, tenant_id: 3 }]];
    };

    try {
        const res = responseDouble();
        await tenantLocalController.getAllLocaux({
            tenant: { id: 3 },
            user: { role: 'TENANT_ADMIN' },
            query: { tenant_id: '99' }
        }, res);

        assert.equal(res.statusCode, 200);
        assert.match(executedQuery, /WHERE l\.tenant_id = \? AND a\.tenant_id = \?/);
        assert.deepEqual(executedParams, [3, 3]);
        assert.equal(res.body.data[0].tenant_id, 3);
    } finally {
        db.query = originalQuery;
    }
});

test('tenant local lookup scopes direct IDs to the authenticated tenant', async () => {
    const originalQuery = db.query;
    let executedQuery;
    let executedParams;
    db.query = async (sql, params) => {
        executedQuery = sql;
        executedParams = params;
        return [[]];
    };

    try {
        const res = responseDouble();
        await tenantLocalController.getLocalById({
            tenant: { id: 3 },
            user: { role: 'TENANT_ADMIN' },
            params: { id: '21' },
            query: {}
        }, res);

        assert.equal(res.statusCode, 404);
        assert.match(executedQuery, /WHERE l\.tenant_id = \? AND a\.tenant_id = \? AND l\.id = \?/);
        assert.deepEqual(executedParams, [3, 3, 21]);
    } finally {
        db.query = originalQuery;
    }
});

test('agent local listing is confined to the authenticated arrondissement', async () => {
    const originalQuery = db.query;
    let executedParams;
    db.query = async (_sql, params) => {
        executedParams = params;
        return [[]];
    };

    try {
        const res = responseDouble();
        await tenantLocalController.getAllLocaux({
            tenant: { id: 3 },
            user: { role: 'AGENT_MUNICIPAL', arrondissement_id: 5 },
            query: {}
        }, res);
        assert.equal(res.statusCode, 200);
        assert.deepEqual(executedParams, [3, 3, 5]);

        const denied = responseDouble();
        await tenantLocalController.getAllLocaux({
            tenant: { id: 3 },
            user: { role: 'AGENT_MUNICIPAL', arrondissement_id: 5 },
            query: { arrondissement_id: '6' }
        }, denied);
        assert.equal(denied.statusCode, 403);
    } finally {
        db.query = originalQuery;
    }
});

test('merchant tenant catalog exposes only available locals', async () => {
    const originalQuery = db.query;
    let executedQuery;
    db.query = async (sql) => {
        executedQuery = sql;
        return [[]];
    };

    try {
        const res = responseDouble();
        await tenantLocalController.getAllLocaux({
            tenant: { id: 3 },
            user: { role: 'COMMERCANT' },
            query: {}
        }, res);

        assert.equal(res.statusCode, 200);
        assert.match(executedQuery, /l\.statut = 'DISPONIBLE'/);
    } finally {
        db.query = originalQuery;
    }
});
