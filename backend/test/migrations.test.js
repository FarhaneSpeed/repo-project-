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

test('tenant identity foundation provisions Libreville and tenant-scoped memberships', () => {
    const migration = fs.readFileSync(
        path.join(migrationsDirectory, '20261226_create_tenant_identity_foundation.sql'),
        'utf8'
    );

    assert.match(migration, /CREATE TABLE IF NOT EXISTS communes\b/i);
    assert.match(migration, /VALUES\s*\('libreville',\s*'Libreville'/i);
    assert.match(migration, /CREATE TABLE IF NOT EXISTS users\b/i);
    assert.match(migration, /legacy_entite_id INT NULL/i);
    assert.match(migration, /CREATE TABLE IF NOT EXISTS tenant_memberships\b/i);
    assert.match(migration, /UNIQUE KEY uq_membership_tenant_user \(tenant_id,\s*user_id\)/i);
    assert.match(migration, /FOREIGN KEY \(tenant_id\) REFERENCES communes\(id\)/i);
    assert.match(migration, /FOREIGN KEY \(user_id\) REFERENCES users\(id\)/i);
});

test('tenant identity backfill preserves source IDs and maps only recognized roles', () => {
    const migration = fs.readFileSync(
        path.join(migrationsDirectory, '20261226_backfill_tenant_identity.sql'),
        'utf8'
    );

    assert.match(migration, /legacy_entite_id,\s*nom,\s*prenom/i);
    assert.match(migration, /WHERE existing_user\.legacy_entite_id = e\.id/i);
    assert.match(migration, /JOIN communes c ON c\.slug = 'libreville'/i);
    assert.match(migration, /WHEN 'SUPER_ADMIN' THEN 'TENANT_ADMIN'/i);
    assert.match(migration, /WHEN 'AGENT_MUNICIPAL' THEN 'AGENT_MUNICIPAL'/i);
    assert.match(migration, /ELSE NULL/i);
    assert.match(migration, /existing_membership\.tenant_id = c\.id/i);
    assert.doesNotMatch(migration, /\bDELETE\s+FROM\b|\bUPDATE\s+entites\b/i);
});

test('tenant geography migration backfills from Libreville arrondissement relations', () => {
    const migration = fs.readFileSync(
        path.join(migrationsDirectory, '20261226_tenantize_geography_locals.sql'),
        'utf8'
    );

    assert.match(migration, /ALTER TABLE arrondissements ENGINE=InnoDB/i);
    assert.match(migration, /ALTER TABLE locaux_municipaux ENGINE=InnoDB/i);
    assert.match(migration, /JOIN communes c ON c\.slug = 'libreville'/i);
    assert.match(migration, /JOIN arrondissements a ON a\.id = l\.arrondissement_id/i);
    assert.match(migration, /FOREIGN KEY \(tenant_id, arrondissement_id\)/i);
    assert.doesNotMatch(migration, /code_postal/i);
});

test('allocation migration tenantizes demands and leases without remapping source references', () => {
    const migration = fs.readFileSync(
        path.join(migrationsDirectory, '20261227_tenantize_allocations.sql'),
        'utf8'
    );

    assert.match(migration, /ALTER TABLE demandes_locaux ENGINE=InnoDB/i);
    assert.match(migration, /ALTER TABLE baux ENGINE=InnoDB/i);
    assert.equal((migration.match(/JOIN communes c ON c\.slug = 'libreville'/g) || []).length, 2);
    assert.match(migration, /uq_demande_tenant_id \(tenant_id, id\)/i);
    assert.match(migration, /uq_bail_tenant_id \(tenant_id, id\)/i);
    assert.doesNotMatch(migration, /\bDELETE\s+FROM\b/i);
    assert.doesNotMatch(
        migration,
        /\bUPDATE\s+(demandes_locaux|baux)\b(?![\s\S]*?SET\s+[a-z]+\.tenant_id\s*=\s*c\.id)/i
    );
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
