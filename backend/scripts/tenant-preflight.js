const path = require('node:path');
const envConfig = require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
if (envConfig.error && envConfig.error.code !== 'ENOENT') throw envConfig.error;
const mysql = require('mysql2/promise');
const { getDatabaseConfig } = require('../src/config/databaseConfig');
const { inspectTenantReadiness } = require('../src/migrations/tenantPreflight');

async function main() {
    const db = await mysql.createConnection(getDatabaseConfig());
    try {
        const report = await inspectTenantReadiness(db);
        console.info(JSON.stringify(report, null, 2));
    } finally {
        await db.end();
    }
}

main().catch((error) => {
    console.error('Échec du prédiagnostic tenant :', error.message);
    process.exitCode = 1;
});
