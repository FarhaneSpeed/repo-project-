// Lecture seule : compte les références vers des comptes disparus.
const mysql = require('mysql2/promise');
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const { getDatabaseConfig } = require('../src/config/databaseConfig');

const COLUMNS = [
    ['baux', 'commercant_id'],
    ['baux', 'created_by'],
    ['baux', 'signature_admin_par'],
    ['demandes_locaux', 'commercant_id'],
    ['demandes_locaux', 'decided_by'],
    ['demandes_locaux', 'complement_requested_by'],
    ['avis_echeance', 'commercant_id'],
    ['avis_echeance', 'emis_par'],
    ['avis_instruction', 'agent_id'],
    ['demande_notes_internes', 'agent_id'],
    ['agent_case_documents', 'uploaded_by'],
    ['agent_case_documents', 'verified_by'],
    ['agent_etats_lieux', 'agent_id'],
    ['agent_notifications', 'recipient_id'],
    ['agent_notifications', 'sender_id'],
    ['agent_propositions_locaux', 'agent_id'],
    ['agent_propositions_locaux', 'decided_by'],
    ['agent_propositions_resiliation', 'agent_id'],
    ['agent_propositions_resiliation', 'decided_by'],
    ['agent_signalements_locaux', 'agent_id'],
    ['municipal_agent_audit_log', 'agent_id'],
    ['municipal_messages', 'sender_id'],
    ['municipal_message_recipients', 'recipient_id'],
];

(async () => {
    const connection = await mysql.createConnection(getDatabaseConfig());
    let total = 0;
    try {
        for (const [table, column] of COLUMNS) {
            const [rows] = await connection.query(
                `SELECT COUNT(*) AS nb FROM ${table} x LEFT JOIN users u ON u.id = x.${column}
                 WHERE x.${column} IS NOT NULL AND u.id IS NULL`
            );
            if (rows[0].nb > 0) {
                total += rows[0].nb;
                console.log(`${table}.${column} : ${rows[0].nb}`);
            }
        }
        console.log(total ? `${total} référence(s) à corriger.` : 'OK : aucune référence cassée.');
    } finally {
        await connection.end();
    }
})().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
