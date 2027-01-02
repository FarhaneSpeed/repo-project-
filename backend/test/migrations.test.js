const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { applyMigration } = require('../src/migrations/migrationRunner');
const { inspectTenantReadiness } = require('../src/migrations/tenantPreflight');

const migrationsDirectory = path.join(__dirname, '../migrations');

test('all CREATE TABLE migrations explicitly select InnoDB', () => {
    const migrationFiles = fs.readdirSync(migrationsDirectory)
        .filter((file) => file.endsWith('.sql'));
    const createTablePattern = /CREATE\s+TABLE\b[\s\S]*?;/gi;
    let createTableCount = 0;

    for (const file of migrationFiles) {
        const migration = fs.readFileSync(path.join(migrationsDirectory, file), 'utf8');
        const statements = migration.match(createTablePattern) || [];

        for (const statement of statements) {
            createTableCount += 1;
            assert.match(
                statement,
                /\)\s*ENGINE\s*=\s*InnoDB\b/i,
                `${file} must explicitly use InnoDB for every created table`
            );
        }
    }

    assert.ok(createTableCount > 0, 'Expected at least one CREATE TABLE migration');
});

test('migration runner applies one explicit migration once and verifies its checksum', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'municipal-migrations-'));
    const filename = '20261226_example.sql';
    const migrationSql = 'CREATE TABLE example (id INT) ENGINE=InnoDB;';
    fs.writeFileSync(path.join(directory, filename), migrationSql);

    const applied = new Map();
    const executedSql = [];
    const connection = {
        async query(sql, params = []) {
            executedSql.push(sql);
            if (sql.includes('GET_LOCK')) return [[{ acquired: 1 }]];
            if (sql.includes('RELEASE_LOCK')) return [[{ released: 1 }]];
            if (sql.includes('SELECT checksum FROM schema_migrations')) {
                const checksum = applied.get(params[0]);
                return [checksum ? [{ checksum }] : []];
            }
            if (sql.includes('INSERT INTO schema_migrations')) {
                applied.set(params[0], params[1]);
            }
            return [[]];
        }
    };

    try {
        const firstResult = await applyMigration(connection, directory, filename);
        const secondResult = await applyMigration(connection, directory, filename);

        assert.deepEqual(firstResult, { applied: true, filename });
        assert.deepEqual(secondResult, { applied: false, filename });
        assert.equal(executedSql.filter((sql) => sql === migrationSql).length, 1);

        fs.writeFileSync(path.join(directory, filename), `${migrationSql}\n-- changed`);
        await assert.rejects(
            applyMigration(connection, directory, filename),
            /has changed; create a new forward migration/
        );
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('migration runner rejects path traversal and invalid migration names', async () => {
    await assert.rejects(
        applyMigration({}, migrationsDirectory, '..\\outside.sql'),
        /filename must use YYYYMMDD_description\.sql format/
    );
});

test('tenant preflight reports schema metadata only and counts table engines', async () => {
    const statements = [];
    const db = {
        async query(sql) {
            statements.push(sql);
            if (sql.includes('information_schema.TABLES')) {
                return [[
                    { table_name: 'entites', engine: 'MyISAM' },
                    { table_name: 'communes', engine: 'InnoDB' }
                ]];
            }
            return [[
                { table_name: 'communes', column_name: 'tenant_id' },
                { table_name: 'entites', column_name: 'id' }
            ]];
        }
    };

    const report = await inspectTenantReadiness(db);

    assert.deepEqual(report, {
        tableCount: 2,
        engineCounts: { MyISAM: 1, InnoDB: 1 },
        tenantScopedTables: ['communes'],
        foundationTables: {
            communes: true,
            users: false,
            tenant_memberships: false
        },
        backfillPrerequisites: {
            missingTables: [
                'roles_geolocalises',
                'arrondissements',
                'locaux_municipaux',
                'demandes_locaux',
                'baux'
            ],
            missingColumns: [
                'entites.email',
                'entites.password_hash',
                'entites.nom',
                'entites.prenom',
                'entites.telephone',
                'entites.adresse',
                'entites.profile_photo_url',
                'entites.archived_at',
                'entites.type_entite',
                'entites.arrondissement_id',
                'roles_geolocalises.utilisateur_id',
                'roles_geolocalises.role',
                'roles_geolocalises.arrondissement_id',
                'arrondissements.id',
                'arrondissements.nom',
                'locaux_municipaux.id',
                'locaux_municipaux.arrondissement_id',
                'demandes_locaux.id',
                'demandes_locaux.commercant_id',
                'demandes_locaux.local_id',
                'demandes_locaux.statut',
                'demandes_locaux.created_at',
                'baux.id',
                'baux.commercant_id',
                'baux.local_id',
                'baux.statut',
                'baux.date_fin'
            ]
        }
    });
    assert.equal(statements.length, 2);
    assert.ok(statements.every((sql) => sql.includes('information_schema')));
});
