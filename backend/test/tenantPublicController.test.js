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

const controller = require('../src/controllers/tenantPublicController');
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

test('public tenant catalog filters by commune slug and available status', async () => {
    const originalQuery = db.query;
    let executedQuery;
    let executedParams;
    db.query = async (sql, params) => {
        executedQuery = sql;
        executedParams = params;
        return [[{ id: 8, commune_slug: 'libreville', statut: 'DISPONIBLE' }]];
    };

    try {
        const res = responseDouble();
        await controller.getPublicLocaux({ params: { slug: 'libreville' } }, res);

        assert.equal(res.statusCode, 200);
        assert.match(executedQuery, /l\.tenant_id = c\.id AND l\.statut = 'DISPONIBLE'/);
        assert.match(executedQuery, /a\.tenant_id = c\.id AND a\.id = l\.arrondissement_id/);
        assert.match(executedQuery, /c\.slug = \? AND c\.statut = 'ACTIVE'/);
        assert.deepEqual(executedParams, ['libreville']);
    } finally {
        db.query = originalQuery;
    }
});

test('public local lookup cannot return an unavailable or foreign-tenant local', async () => {
    const originalQuery = db.query;
    let executedParams;
    db.query = async (_sql, params) => {
        executedParams = params;
        return [[]];
    };

    try {
        const res = responseDouble();
        await controller.getPublicLocal({
            params: { slug: 'libreville', id: '18' }
        }, res);

        assert.equal(res.statusCode, 404);
        assert.deepEqual(executedParams, ['libreville', 18]);
    } finally {
        db.query = originalQuery;
    }
});

test('public catalog rejects malformed commune slugs before querying', async () => {
    const originalQuery = db.query;
    let queryCount = 0;
    db.query = async () => {
        queryCount += 1;
        return [[]];
    };

    try {
        const res = responseDouble();
        await controller.getPublicLocaux({ params: { slug: '../libreville' } }, res);
        assert.equal(res.statusCode, 400);
        assert.equal(queryCount, 0);
    } finally {
        db.query = originalQuery;
    }
});
