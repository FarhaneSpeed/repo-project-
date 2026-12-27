const path = require('node:path');
const envConfig = require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
if (envConfig.error && envConfig.error.code !== 'ENOENT') throw envConfig.error;
const mysql = require('mysql2/promise');
const { getDatabaseConfig } = require('../src/config/databaseConfig');
const { applyMigration } = require('../src/migrations/migrationRunner');

async function main() {
    const [filename, ...extraArguments] = process.argv.slice(2);
    if (!filename || extraArguments.length > 0) {
        throw new Error('Usage: npm run migrate -- YYYYMMDD_description.sql');
    }

    const backendDirectory = path.join(__dirname, '..');
    const connection = await mysql.createConnection({
        ...getDatabaseConfig(),
        multipleStatements: true
    });

    try {
        const result = await applyMigration(
            connection,
            path.join(backendDirectory, 'migrations'),
            filename
        );
        console.info(result.applied
            ? `Migration appliquée : ${result.filename}`
            : `Migration déjà appliquée : ${result.filename}`);
    } finally {
        await connection.end();
    }
}

main().catch((error) => {
    console.error('Échec de la migration :', error.message);
    process.exitCode = 1;
});
