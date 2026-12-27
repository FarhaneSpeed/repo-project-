const REQUIRED_BACKFILL_COLUMNS = Object.freeze({
    entites: [
        'id',
        'email',
        'password_hash',
        'nom',
        'prenom',
        'telephone',
        'adresse',
        'profile_photo_url',
        'archived_at',
        'type_entite',
        'arrondissement_id'
    ],
    roles_geolocalises: ['utilisateur_id', 'role', 'arrondissement_id'],
    arrondissements: ['id', 'nom'],
    locaux_municipaux: ['id', 'arrondissement_id'],
    demandes_locaux: ['id', 'commercant_id', 'local_id', 'statut', 'created_at'],
    baux: ['id', 'commercant_id', 'local_id', 'statut', 'date_fin']
});

async function inspectTenantReadiness(db) {
    const [tables] = await db.query(
        `SELECT TABLE_NAME AS table_name, ENGINE AS engine
         FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_TYPE = 'BASE TABLE'
         ORDER BY TABLE_NAME`
    );
    if (tables.length === 0) {
        throw new Error('The selected database contains no base tables.');
    }

    const [columns] = await db.query(
        `SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
         ORDER BY TABLE_NAME`
    );

    const engineCounts = {};
    for (const table of tables) {
        const engine = table.engine || 'UNKNOWN';
        engineCounts[engine] = (engineCounts[engine] || 0) + 1;
    }

    const tableNames = new Set(tables.map((table) => table.table_name));
    const columnNamesByTable = new Map();
    for (const column of columns) {
        const tableColumns = columnNamesByTable.get(column.table_name) || new Set();
        tableColumns.add(column.column_name);
        columnNamesByTable.set(column.table_name, tableColumns);
    }
    const foundationTables = ['communes', 'users', 'tenant_memberships'];
    const missingBackfillTables = Object.keys(REQUIRED_BACKFILL_COLUMNS)
        .filter((name) => !tableNames.has(name));
    const missingBackfillColumns = [];
    for (const [tableName, requiredColumns] of Object.entries(REQUIRED_BACKFILL_COLUMNS)) {
        const presentColumns = columnNamesByTable.get(tableName) || new Set();
        for (const columnName of requiredColumns) {
            if (!presentColumns.has(columnName)) {
                missingBackfillColumns.push(`${tableName}.${columnName}`);
            }
        }
    }

    return {
        tableCount: tables.length,
        engineCounts,
        tenantScopedTables: columns
            .filter((row) => row.column_name === 'tenant_id')
            .map((row) => row.table_name),
        foundationTables: Object.fromEntries(
            foundationTables.map((name) => [name, tableNames.has(name)])
        ),
        backfillPrerequisites: {
            missingTables: missingBackfillTables,
            missingColumns: missingBackfillColumns
        }
    };
}

module.exports = { inspectTenantReadiness };
