// Crée une commune, son premier arrondissement et son administrateur.
// Usage : node scripts/create-commune.js <slug> "<Nom>" <email-admin>
// Le mot de passe est lu dans la variable ADMIN_PASSWORD.
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const { getDatabaseConfig } = require('../src/config/databaseConfig');

(async () => {
    const [slug, nom, rawEmail] = process.argv.slice(2);
    const email = String(rawEmail || '').trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || '';
    if (!/^[a-z0-9-]+$/.test(slug || '') || !nom || !email.includes('@') || password.length < 8) {
        throw new Error('Usage : node scripts/create-commune.js <slug> "<Nom>" <email> (ADMIN_PASSWORD : 8 caractères minimum)');
    }

    const connection = await mysql.createConnection(getDatabaseConfig());
    try {
        await connection.beginTransaction();
        const [commune] = await connection.query('INSERT INTO communes (slug, nom) VALUES (?, ?)', [slug, nom]);
        await connection.query(
            'INSERT INTO arrondissements (tenant_id, nom, code_postal) VALUES (?, ?, ?)',
            [commune.insertId, `1er Arrondissement de ${nom}`, '0000']
        );
        const [existing] = await connection.query('SELECT id FROM users WHERE email = ?', [email]);
        let userId = existing[0]?.id;
        if (!userId) {
            const [user] = await connection.query(
                'INSERT INTO users (email, password_hash, nom, prenom) VALUES (?, ?, ?, ?)',
                [email, await bcrypt.hash(password, 10), 'Administrateur', nom]
            );
            userId = user.insertId;
        }
        await connection.query(
            "INSERT INTO tenant_memberships (tenant_id, user_id, role) VALUES (?, ?, 'TENANT_ADMIN')",
            [commune.insertId, userId]
        );
        await connection.commit();
        console.log(`Commune créée : ${nom} (${slug}), administrateur ${email}.`);
        if (existing[0]) console.log('Ce compte existait déjà : son mot de passe est inchangé.');
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        await connection.end();
    }
})().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
