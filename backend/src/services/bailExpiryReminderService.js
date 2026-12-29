const cron = require('node-cron');
const db = require('../config/db');
const { transitionLeaseStatus, transitionLocalStatus } = require('./transitions');

const TIMEZONE = 'Africa/Libreville';
const REMINDER_TITLE = 'Rappel : votre bail arrive à échéance dans 3 mois';

async function expireEndedLeases() {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [leases] = await connection.query(
            `SELECT id, local_id
             FROM baux
             WHERE statut = 'ACTIF' AND date_fin < CURDATE()
             FOR UPDATE`
        );

        for (const lease of leases) {
            await transitionLeaseStatus(connection, lease.id, 'EXPIRE');
            if (!lease.local_id) continue;

            const [otherOpenLeases] = await connection.query(
                `SELECT id
                 FROM baux
                 WHERE local_id = ? AND statut IN ('ACTIF', 'EN_ATTENTE')
                 LIMIT 1`,
                [lease.local_id]
            );
            if (otherOpenLeases.length === 0) {
                const [locals] = await connection.query(
                    'SELECT statut FROM locaux_municipaux WHERE id = ? FOR UPDATE',
                    [lease.local_id]
                );
                if (locals[0]?.statut === 'OCCUPE') {
                    await transitionLocalStatus(connection, lease.local_id, 'DISPONIBLE');
                }
            }
        }

        await connection.commit();
        if (leases.length > 0) {
            console.info(`${leases.length} bail(s) arrivé(s) à échéance clôturé(s).`);
        }
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

async function createInAppReminder(lease, senderId) {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [currentLeases] = await connection.query(
            `SELECT id
             FROM baux
             WHERE id = ? AND statut = 'ACTIF' AND date_fin = ? AND date_fin > CURDATE()
             FOR UPDATE`,
            [lease.id, lease.date_fin]
        );
        if (currentLeases.length === 0) {
            await connection.rollback();
            return false;
        }

        const [alertResult] = await connection.query(
            `INSERT IGNORE INTO bail_expiry_alerts (tenant_id, bail_id, date_fin)
             VALUES (?, ?, ?)`,
            [lease.tenant_id, lease.id, lease.date_fin]
        );
        if (alertResult.affectedRows === 0) {
            await connection.rollback();
            return false;
        }

        const reference = lease.reference_bail || `BAIL-${lease.id}`;
        const endDate = new Date(`${lease.date_fin}T00:00:00`).toLocaleDateString('fr-FR');
        const body = [
            `Nous vous rappelons que votre bail commercial ${reference} arrive à échéance le ${endDate}.`,
            `Local concerné : ${lease.local_nom || 'Non renseigné'}.`,
            '',
            'Ce rappel est informatif. La procédure de renouvellement ne pourra être engagée qu’à l’expiration effective du contrat.'
        ].join('\n');

        const [messageResult] = await connection.query(
            `INSERT INTO municipal_messages
                (tenant_id, sender_id, bail_id, title, body, message_type, created_at)
             VALUES (?, ?, ?, ?, ?, 'RAPPEL', NOW())`,
            [lease.tenant_id, senderId, lease.id, REMINDER_TITLE, body]
        );
        await connection.query(
            `INSERT INTO municipal_message_recipients (tenant_id, message_id, recipient_id)
             VALUES (?, ?, ?)`,
            [lease.tenant_id, messageResult.insertId, lease.commercant_id]
        );
        await connection.query(
            `UPDATE bail_expiry_alerts
             SET message_id = ?
             WHERE id = ?`,
            [messageResult.insertId, alertResult.insertId]
        );

        await connection.commit();
        return true;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

async function runBailExpiryReminderCheck() {
    await expireEndedLeases();

    const [leases] = await db.query(
        `SELECT b.id, b.tenant_id, b.reference_bail, b.commercant_id,
                DATE_FORMAT(b.date_fin, '%Y-%m-%d') AS date_fin,
                l.nom AS local_nom
         FROM baux b
         LEFT JOIN locaux_municipaux l ON l.id = b.local_id
         WHERE b.statut = 'ACTIF'
           AND b.date_fin > CURDATE()
           AND DATE_SUB(b.date_fin, INTERVAL 3 MONTH) <= CURDATE()
           AND NOT EXISTS (
               SELECT 1
               FROM bail_expiry_alerts a
               WHERE a.bail_id = b.id AND a.date_fin = b.date_fin
           )
         ORDER BY b.date_fin ASC`
    );

    if (leases.length > 0) {
        for (const lease of leases) {
            // L'expéditeur est un administrateur de la commune du bail.
            const [admins] = await db.query(
                `SELECT user_id AS id
                 FROM tenant_memberships
                 WHERE tenant_id = ? AND role = 'TENANT_ADMIN' AND statut = 'ACTIVE'
                 ORDER BY user_id ASC
                 LIMIT 1`,
                [lease.tenant_id]
            );
            if (admins.length === 0) {
                console.error(`Aucun administrateur pour envoyer le rappel du bail ${lease.id}.`);
                continue;
            }
            try {
                const created = await createInAppReminder(lease, admins[0].id);
                if (created) {
                    console.info(`Rappel de fin de bail créé pour le bail ${lease.id}.`);
                }
            } catch (error) {
                console.error(`Erreur de création du rappel pour le bail ${lease.id} :`, error.message);
            }
        }
    }

}

function startBailExpiryReminderScheduler() {
    cron.schedule('0 8 * * *', () => {
        runBailExpiryReminderCheck().catch((error) => {
            console.error('Erreur lors du traitement des rappels de fin de bail :', error.message);
        });
    }, {
        name: 'bail-expiry-reminders',
        timezone: TIMEZONE,
        noOverlap: true
    });

    runBailExpiryReminderCheck().catch((error) => {
        console.error('Erreur lors du traitement initial des rappels de fin de bail :', error.message);
    });
}

module.exports = { startBailExpiryReminderScheduler };
