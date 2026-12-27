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

const controller = require('../src/controllers/tenantDemandController');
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

test('merchant demand list is confined to its verified commune and legacy identity', async () => {
    const originalQuery = db.query;
    let executedQuery;
    let executedParams;
    db.query = async (sql, params) => {
        executedQuery = sql;
        executedParams = params;
        return [[{ id: 2, tenant_id: 3, commercant_id: 41 }]];
    };

    try {
        const res = responseDouble();
        await controller.getAllDemandes({
            tenant: { id: 3 },
            user: { role: 'COMMERCANT', legacy_entite_id: 41 },
            query: { tenant_id: '99' }
        }, res);

        assert.equal(res.statusCode, 200);
        assert.match(executedQuery, /WHERE d\.tenant_id = \? AND d\.commercant_id = \?/);
        assert.deepEqual(executedParams, [3, 41]);
    } finally {
        db.query = originalQuery;
    }
});

test('agent demand listing is confined to its assigned arrondissement within the tenant', async () => {
    const originalQuery = db.query;
    let executedParams;
    db.query = async (_sql, params) => {
        executedParams = params;
        return [[]];
    };

    try {
        const res = responseDouble();
        await controller.getAllDemandes({
            tenant: { id: 3 },
            user: { role: 'AGENT_MUNICIPAL', arrondissement_id: 5 }
        }, res);

        assert.deepEqual(executedParams, [3, 5]);
    } finally {
        db.query = originalQuery;
    }
});

test('direct demand lookup scopes by tenant and returns 404 for a foreign ID', async () => {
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
        await controller.getDemandeById({
            tenant: { id: 3 },
            user: { role: 'TENANT_ADMIN' },
            params: { id: '90' }
        }, res);

        assert.equal(res.statusCode, 404);
        assert.match(executedQuery, /WHERE d\.tenant_id = \? AND d\.id = \?/);
        assert.deepEqual(executedParams, [3, 90]);
    } finally {
        db.query = originalQuery;
    }
});
