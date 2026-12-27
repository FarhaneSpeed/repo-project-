const test = require('node:test');
const assert = require('node:assert/strict');
const { getDatabaseConfig } = require('../src/config/databaseConfig');

test('database configuration requires an explicit user, database, and password setting', () => {
    assert.throws(
        () => getDatabaseConfig({}),
        /DB_USER, DB_NAME, DB_PASSWORD/
    );
});

test('development configuration permits an explicitly empty local password without defaulting the user', () => {
    const config = getDatabaseConfig({
        DB_USER: 'developer',
        DB_NAME: 'municipal_test',
        DB_PASSWORD: ''
    });

    assert.equal(config.host, 'localhost');
    assert.equal(config.user, 'developer');
    assert.equal(config.database, 'municipal_test');
    assert.equal(config.password, '');
});

test('production configuration requires an explicit host and non-empty password', () => {
    assert.throws(
        () => getDatabaseConfig({
            NODE_ENV: 'production',
            DB_USER: 'app',
            DB_NAME: 'municipal',
            DB_PASSWORD: ''
        }),
        /DB_HOST/
    );

    assert.throws(
        () => getDatabaseConfig({
            NODE_ENV: 'production',
            DB_HOST: 'db.internal',
            DB_USER: 'app',
            DB_NAME: 'municipal',
            DB_PASSWORD: ''
        }),
        /DB_PASSWORD must be non-empty/
    );
});
