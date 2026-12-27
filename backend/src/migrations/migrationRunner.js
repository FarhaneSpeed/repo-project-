const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const MIGRATION_LOCK_NAME = 'backend_schema_migrations';

async function applyMigration(connection, migrationsDirectory, filename) {
    if (!/^\d{8}_[a-z0-9_]+\.sql$/.test(filename) || path.basename(filename) !== filename) {
        throw new Error('Migration filename must use YYYYMMDD_description.sql format.');
    }

    const migrationPath = path.join(migrationsDirectory, filename);
    const sql = await fs.readFile(migrationPath, 'utf8');
    if (!sql.trim()) throw new Error(`Migration ${filename} is empty.`);

    const checksum = crypto.createHash('sha256').update(sql).digest('hex');
    const [lockRows] = await connection.query(
        'SELECT GET_LOCK(?, 30) AS acquired',
        [MIGRATION_LOCK_NAME]
    );
    if (Number(lockRows[0]?.acquired) !== 1) {
        throw new Error('Could not acquire the database migration lock.');
    }

    try {
        await connection.query(
            `CREATE TABLE IF NOT EXISTS schema_migrations (
                filename VARCHAR(190) NOT NULL PRIMARY KEY,
                checksum CHAR(64) NOT NULL,
                applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB`
        );

        const [appliedRows] = await connection.query(
            'SELECT checksum FROM schema_migrations WHERE filename = ?',
            [filename]
        );
        if (appliedRows.length > 0) {
            if (appliedRows[0].checksum !== checksum) {
                throw new Error(`Applied migration ${filename} has changed; create a new forward migration.`);
            }
            return { applied: false, filename };
        }

        await connection.query(sql);
        await connection.query(
            'INSERT INTO schema_migrations (filename, checksum) VALUES (?, ?)',
            [filename, checksum]
        );
        return { applied: true, filename };
    } finally {
        const [releaseRows] = await connection.query(
            'SELECT RELEASE_LOCK(?) AS released',
            [MIGRATION_LOCK_NAME]
        );
        if (Number(releaseRows[0]?.released) !== 1) {
            throw new Error('Could not release the database migration lock.');
        }
    }
}

module.exports = { applyMigration };
