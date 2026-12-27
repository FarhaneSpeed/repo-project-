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

const controller = require('../src/controllers/tenantArrondissementController');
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

test('tenant arrondissement listing uses the verified tenant and agent district', async () => {
    const originalQuery = db.query;
    let executedQuery;
    let executedParams;
    db.query = async (sql, params) => {
        executedQuery = sql;
        executedParams = params;
        return [[{ id: 5, tenant_id: 3 }]];
    };

    try {
        const res = responseDouble();
        await controller.getAllArrondissements({
            tenant: { id: 3 },
            user: { role: 'AGENT_MUNICIPAL', arrondissement_id: 5 }
        }, res);

        assert.equal(res.statusCode, 200);
        assert.match(executedQuery, /WHERE tenant_id = \? AND id = \?/);
        assert.deepEqual(executedParams, [3, 5]);
    } finally {
        db.query = originalQuery;
    }
});

test('tenant arrondissement direct lookup returns not found for a foreign ID', async () => {
    const originalQuery = db.query;
    let executedParams;
    db.query = async (_sql, params) => {
        executedParams = params;
        return [[]];
    };

    try {
        const res = responseDouble();
        await controller.getArrondissementById({
            tenant: { id: 3 },
            user: { role: 'TENANT_ADMIN' },
            params: { id: '9' }
        }, res);

        assert.equal(res.statusCode, 404);
        assert.deepEqual(executedParams, [3, 9]);
    } finally {
        db.query = originalQuery;
    }
});
