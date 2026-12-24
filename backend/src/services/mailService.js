const nodemailer = require('nodemailer');
const { dateOnly } = require('./paymentService');

function createTransporter() {
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD } = process.env;
    if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD) {
        throw new Error('SMTP_HOST, SMTP_PORT, SMTP_USER et SMTP_PASSWORD doivent être configurés pour les relances.');
    }

    return nodemailer.createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true',
        auth: { user: SMTP_USER, pass: SMTP_PASSWORD }
    });
}

async function sendPaymentReminderEmail(invoice) {
    const transporter = createTransporter();
    const merchantName = [invoice.commercant_prenom, invoice.commercant_nom].filter(Boolean).join(' ') || 'Commerçant';
    await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: invoice.commercant_email,
        subject: `Relance de paiement - avis ${invoice.numero}`,
        text: [
            `Bonjour ${merchantName},`,
            '',
            `L'avis d'échéance ${invoice.numero} (${invoice.libelle}) est arrivé à échéance le ${new Date(`${dateOnly(invoice.date_limite)}T00:00:00`).toLocaleDateString('fr-FR')}.`,
            `Montant dû : ${Number(invoice.montant).toLocaleString('fr-FR')} FCFA.`,
            `Local : ${invoice.local_nom || '—'}.`,
            '',
            'Merci de régulariser votre situation depuis votre espace commerçant.'
        ].join('\n')
    });
}

module.exports = { sendPaymentReminderEmail };