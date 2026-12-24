const cron = require('node-cron');
const db = require('../config/db');
const { sendPaymentReminderEmail } = require('./mailService');

const TIMEZONE = 'Africa/Libreville';

async function runPaymentReminderCheck() {
    const [invoices] = await db.query(
        `SELECT f.id, f.numero, f.libelle, f.montant, f.date_limite,
                e.nom AS commercant_nom, e.prenom AS commercant_prenom,
                e.email AS commercant_email, l.nom AS local_nom
         FROM avis_echeance f
         JOIN entites e ON e.id = f.commercant_id
         JOIN baux b ON b.id = f.bail_id
         LEFT JOIN locaux_municipaux l ON l.id = b.local_id
         WHERE f.statut = 'EN_ATTENTE'
           AND f.date_limite < CURDATE()
           AND f.rappel_envoye_le IS NULL
         ORDER BY f.date_limite ASC`
    );

    for (const invoice of invoices) {
        try {
            await sendPaymentReminderEmail(invoice);
            const [result] = await db.query(
                `UPDATE avis_echeance
                 SET rappel_envoye_le = NOW()
                 WHERE id = ? AND statut = 'EN_ATTENTE' AND rappel_envoye_le IS NULL`,
                [invoice.id]
            );
            if (result.affectedRows) console.info(`Relance de paiement envoyée pour l'avis ${invoice.numero}.`);
        } catch (error) {
            console.error(`Échec de la relance de paiement pour l'avis ${invoice.numero} :`, error.message);
        }
    }
}

function startPaymentReminderScheduler() {
    cron.schedule('0 8 * * *', () => {
        runPaymentReminderCheck().catch((error) => {
            console.error('Erreur lors du traitement des relances de paiement :', error.message);
        });
    }, {
        name: 'payment-reminders',
        timezone: TIMEZONE,
        noOverlap: true
    });

    runPaymentReminderCheck().catch((error) => {
        console.error('Erreur lors du traitement initial des relances de paiement :', error.message);
    });
}

module.exports = { runPaymentReminderCheck, startPaymentReminderScheduler };
