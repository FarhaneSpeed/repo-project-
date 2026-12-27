const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const bcrypt = require('bcryptjs');
const dbPath = require.resolve('../src/config/db');
const db = { query: async () => { throw new Error('Unexpected database query'); } };
const dbModule = new Module(dbPath);
dbModule.filename = dbPath;
dbModule.loaded = true;
dbModule.exports = db;
require.cache[dbPath] = dbModule;
const { login } = require('../src/controllers/authController');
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

test('login rejects the legacy test credential without rewriting the stored password', async () => {
    const originalQuery = db.query;
    const queries = [];
    const storedPasswordHash = await bcrypt.hash('configured-password', 4);

    db.query = async (sql) => {
        queries.push(sql);
        if (sql === 'SELECT * FROM entites WHERE email = ?') {
            return [[{
                id: 1,
                email: 'superadmin@mairie.ga',
                password_hash: storedPasswordHash,
                type_entite: 'SUPER_ADMIN'
            }]];
        }
        throw new Error(`Unexpected database query: ${sql}`);
    };

    try {
        const res = responseDouble();
        await login({
            body: { email: 'superadmin@mairie.ga', password: 'admin123' }
        }, res);

        assert.equal(res.statusCode, 401);
        assert.equal(res.body.success, false);
        assert.deepEqual(queries, ['SELECT * FROM entites WHERE email = ?']);
    } finally {
        db.query = originalQuery;
    }
});
