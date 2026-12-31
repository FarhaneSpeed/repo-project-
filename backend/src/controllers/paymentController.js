const db = require('../config/db');
const path = require('path');
const { getStripeClient } = require('../config/payment');
const { generateReceipt } = require('../services/pdfService');
const {
    getInvoiceStatus,
    serializeInvoicesCsv,
    validateInvoiceInput
} = require('../services/paymentService');

const INVOICE_SELECT = `SELECT f.id, f.numero, f.bail_id, f.commercant_id, f.type_facture,
        f.libelle, f.montant, f.periode_debut, f.periode_fin, f.date_limite,
        f.statut, f.quittance_pdf_path, f.created_at,
        e.nom AS commercant_nom, e.prenom AS commercant_prenom,
        e.email AS commercant_email, NULL AS commercant_enseigne,
        b.reference_bail, l.nom AS local_nom, l.arrondissement_id,
           a.nom AS arrondissement_nom, p.stripe_payment_intent_id, p.paye_le,
           c.nom AS commune_nom
    FROM avis_echeance f
    JOIN communes c ON c.id = f.tenant_id
    JOIN users e ON e.id = f.commercant_id
    JOIN baux b ON b.id = f.bail_id
    LEFT JOIN locaux_municipaux l ON l.id = b.local_id
    LEFT JOIN arrondissements a ON a.id = l.arrondissement_id
    LEFT JOIN paiements_en_ligne p ON p.facture_id = f.id`;

function withDisplayStatus(invoice) {
    return { ...invoice, statut_affiche: getInvoiceStatus(invoice) };
}

async function loadAdminInvoices(tenantId, queryParams = {}) {
    const { statut, arrondissement_id } = queryParams;
    if (statut && !['PAYE', 'EN_ATTENTE', 'EN_RETARD'].includes(statut)) {
        const error = new Error('Filtre de statut invalide.');
        error.statusCode = 400;
        throw error;
    }
    if (arrondissement_id && (!Number.isInteger(Number(arrondissement_id)) || Number(arrondissement_id) < 1)) {
        const error = new Error('Arrondissement invalide.');
        error.statusCode = 400;
        throw error;
    }
    const params = [tenantId];
    let query = `${INVOICE_SELECT} WHERE f.tenant_id = ?`;
    if (arrondissement_id) {
        query += ' AND l.arrondissement_id = ?';
        params.push(Number(arrondissement_id));
    }
    query += ' ORDER BY f.date_limite DESC, f.id DESC';
    const [rows] = await db.query(query, params);
    return rows.map(withDisplayStatus).filter((invoice) => !statut || invoice.statut_affiche === statut);
}

async function loadInvoiceForReceipt(invoiceId) {
    const [rows] = await db.query(`${INVOICE_SELECT} WHERE f.id = ?`, [invoiceId]);
    if (!rows.length) throw new Error(`Facture ${invoiceId} introuvable pour la génération de quittance.`);
    return rows[0];
}

async function markCheckoutPaid(session) {
    const invoiceId = Number(session.metadata?.facture_id);
    if (!Number.isInteger(invoiceId) || invoiceId < 1 || session.payment_status !== 'paid') return;

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [invoices] = await connection.query(
            'SELECT id, tenant_id, montant FROM avis_echeance WHERE id = ? FOR UPDATE',
            [invoiceId]
        );
        if (!invoices.length) {
            await connection.rollback();
            throw new Error(`Facture ${invoiceId} liée au paiement Stripe introuvable.`);
        }
        if (Number(session.amount_total) !== Number(invoices[0].montant) || session.currency !== 'xaf') {
            await connection.rollback();
            throw new Error(`Le montant ou la devise Stripe ne correspond pas à la facture ${invoiceId}.`);
        }

        await connection.query(
            `INSERT INTO paiements_en_ligne
                (tenant_id, facture_id, stripe_session_id, stripe_payment_intent_id, montant, devise, statut, paye_le)
             VALUES (?, ?, ?, ?, ?, 'XAF', 'PAYE', NOW())
             ON DUPLICATE KEY UPDATE
                stripe_session_id = VALUES(stripe_session_id),
                stripe_payment_intent_id = VALUES(stripe_payment_intent_id),
                montant = VALUES(montant),
                devise = 'XAF',
                statut = 'PAYE',
                paye_le = COALESCE(paye_le, NOW())`,
            [
                invoices[0].tenant_id,
                invoiceId,
                session.id,
                typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id || null,
                invoices[0].montant
            ]
        );
        await connection.query(
            `UPDATE avis_echeance SET statut = 'PAYE'
             WHERE id = ? AND statut <> 'PAYE'`,
            [invoiceId]
        );
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }

    const invoice = await loadInvoiceForReceipt(invoiceId);
    if (!invoice.quittance_pdf_path) {
        const receiptPath = await generateReceipt(invoice);
        await db.query(
            'UPDATE avis_echeance SET quittance_pdf_path = ? WHERE id = ? AND statut = \'PAYE\'',
            [receiptPath, invoiceId]
        );
    }
}

exports.getMerchantInvoices = async (req, res) => {
    try {
        const [rows] = await db.query(
            `${INVOICE_SELECT} WHERE f.commercant_id = ? AND f.tenant_id = ?
             ORDER BY f.date_limite DESC, f.id DESC`,
            [req.user.id, req.user.tenant_id]
        );
        return res.status(200).json({ success: true, data: rows.map(withDisplayStatus) });
    } catch (error) {
        console.error('Erreur récupération des avis du commerçant :', error.message);
        return res.status(500).json({ success: false, message: 'Impossible de charger vos avis d’échéance.' });
    }
};

exports.getAdminInvoices = async (req, res) => {
    try {
        const invoices = await loadAdminInvoices(req.user.tenant_id, req.query);
        return res.status(200).json({ success: true, data: invoices });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error('Erreur récupération du registre des paiements :', error.message);
        return res.status(500).json({ success: false, message: 'Impossible de charger le registre des paiements.' });
    }
};

exports.createInvoice = async (req, res) => {
    const validationError = validateInvoiceInput(req.body);
    if (validationError) return res.status(400).json({ success: false, message: validationError });

    const leaseId = Number(req.body.bail_id);
    const amount = Number(req.body.montant);
    const type = String(req.body.type_facture).trim().toUpperCase();
    const label = String(req.body.libelle).trim();
    const { periode_debut: periodStart, periode_fin: periodEnd, date_limite: dueDate } = req.body;

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [leases] = await connection.query(
            `SELECT b.id, b.commercant_id, b.loyer_mensuel
             FROM baux b
             WHERE b.id = ? AND b.tenant_id = ? AND b.statut = 'ACTIF'
             FOR UPDATE`,
            [leaseId, req.user.tenant_id]
        );
        if (!leases.length) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Aucun bail actif ne correspond à cette sélection.' });
        }
        if (type === 'LOYER' && Number(leases[0].loyer_mensuel) !== amount) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Le montant du loyer doit correspondre au loyer mensuel fixé dans le bail.'
            });
        }

        const [result] = await connection.query(
            `INSERT INTO avis_echeance
                (tenant_id, bail_id, commercant_id, type_facture, libelle, montant,
                 periode_debut, periode_fin, date_limite, emis_par)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                req.user.tenant_id, leaseId, leases[0].commercant_id, type, label, amount,
                periodStart, periodEnd, dueDate, req.user.id
            ]
        );
        const invoiceNumber = `AV-${new Date().getFullYear()}-${String(result.insertId).padStart(6, '0')}`;
        await connection.query('UPDATE avis_echeance SET numero = ? WHERE id = ?', [invoiceNumber, result.insertId]);
        await connection.commit();
        return res.status(201).json({
            success: true,
            message: 'Avis d’échéance créé.',
            data: { id: result.insertId, numero: invoiceNumber }
        });
    } catch (error) {
        if (connection) await connection.rollback();
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'Un avis de ce type existe déjà pour ce bail et cette période.'
            });
        }
        console.error('Erreur création avis d’échéance :', error.message);
        return res.status(500).json({ success: false, message: 'Impossible de créer l’avis d’échéance.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.exportInvoicesCsv = async (req, res) => {
    try {
        const invoices = await loadAdminInvoices(req.user.tenant_id, req.query);
        const date = new Date().toISOString().slice(0, 10);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="paiements-municipaux-${date}.csv"`);
        return res.status(200).send(serializeInvoicesCsv(invoices));
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error('Erreur export du registre des paiements :', error.message);
        return res.status(500).json({ success: false, message: 'Impossible d’exporter les paiements.' });
    }
};

exports.createCheckoutSession = async (req, res) => {
    const invoiceId = Number(req.params.id);
    if (!Number.isInteger(invoiceId) || invoiceId < 1) {
        return res.status(400).json({ success: false, message: 'Identifiant de facture invalide.' });
    }

    let connection;
    try {
        const stripe = getStripeClient();
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [invoices] = await connection.query(
            `SELECT id, numero, libelle, montant, statut
             FROM avis_echeance
             WHERE id = ? AND commercant_id = ? AND tenant_id = ?
             FOR UPDATE`,
            [invoiceId, req.user.id, req.user.tenant_id]
        );
        if (!invoices.length) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Avis d’échéance introuvable.' });
        }
        if (invoices[0].statut === 'PAYE') {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Cette facture est déjà réglée.' });
        }

        const [existingPayments] = await connection.query(
            'SELECT stripe_session_id, statut FROM paiements_en_ligne WHERE facture_id = ? FOR UPDATE',
            [invoiceId]
        );
        if (existingPayments.length && existingPayments[0].statut === 'PAYE') {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Cette facture est déjà réglée.' });
        }
        if (existingPayments[0]?.stripe_session_id) {
            const existingSession = await stripe.checkout.sessions.retrieve(existingPayments[0].stripe_session_id);
            if (existingSession.status === 'open' && existingSession.url) {
                await connection.commit();
                return res.status(200).json({ success: true, url: existingSession.url });
            }
            if (existingSession.status === 'complete') {
                await connection.commit();
                connection.release();
                connection = null;
                if (existingSession.payment_status === 'paid') {
                    await markCheckoutPaid(existingSession);
                    return res.status(200).json({ success: true, paid: true });
                }
                return res.status(409).json({
                    success: false,
                    message: 'Le paiement est en cours de confirmation. Actualisez vos avis dans quelques instants.'
                });
            }
        }

        const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
        const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            allowed_payment_method_types: ['card'],
            client_reference_id: String(invoiceId),
            metadata: { facture_id: String(invoiceId), commercant_id: String(req.user.id) },
            line_items: [{
                quantity: 1,
                price_data: {
                    currency: 'xaf',
                    unit_amount: Number(invoices[0].montant),
                    product_data: { name: `${invoices[0].numero} - ${invoices[0].libelle}` }
                }
            }],
            success_url: `${frontendUrl}/?paiement=succes`,
            cancel_url: `${frontendUrl}/?paiement=annule`
        }, { idempotencyKey: `invoice-${invoiceId}-${Date.now()}` });

        await connection.query(
            `INSERT INTO paiements_en_ligne (tenant_id, facture_id, stripe_session_id, montant, devise, statut)
             VALUES (?, ?, ?, ?, 'XAF', 'EN_ATTENTE')
             ON DUPLICATE KEY UPDATE
                stripe_session_id = VALUES(stripe_session_id),
                montant = VALUES(montant),
                devise = 'XAF',
                statut = IF(statut = 'PAYE', statut, 'EN_ATTENTE')`,
            [req.user.tenant_id, invoiceId, session.id, invoices[0].montant]
        );
        await connection.commit();
        return res.status(200).json({ success: true, url: session.url });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Erreur création session de paiement :', error.message);
        return res.status(500).json({ success: false, message: error.message || 'Impossible de démarrer le paiement.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.downloadReceipt = async (req, res) => {
    const invoiceId = Number(req.params.id);
    if (!Number.isInteger(invoiceId) || invoiceId < 1) {
        return res.status(400).json({ success: false, message: 'Identifiant de facture invalide.' });
    }
    try {
        const [invoices] = await db.query(
            `${INVOICE_SELECT}
             WHERE f.id = ? AND f.commercant_id = ? AND f.tenant_id = ? AND f.statut = 'PAYE'`,
            [invoiceId, req.user.id, req.user.tenant_id]
        );
        if (!invoices.length) {
            return res.status(404).json({ success: false, message: 'La quittance n’est pas encore disponible.' });
        }

        const receiptPath = await generateReceipt(invoices[0]);
        if (receiptPath !== invoices[0].quittance_pdf_path) {
            await db.query(
                'UPDATE avis_echeance SET quittance_pdf_path = ? WHERE id = ? AND statut = \'PAYE\'',
                [receiptPath, invoiceId]
            );
        }

        const filepath = path.resolve(__dirname, '..', '..', 'private_uploads', 'receipts', `quittance-${invoiceId}.pdf`);
        return res.download(filepath, `quittance-${invoiceId}.pdf`, (error) => {
            if (error && !res.headersSent) {
                console.error('Erreur téléchargement de quittance :', error.message);
                res.status(500).json({ success: false, message: 'Impossible de télécharger la quittance.' });
            }
        });
    } catch (error) {
        console.error('Erreur récupération de quittance :', error.message);
        return res.status(500).json({ success: false, message: 'Impossible de récupérer la quittance.' });
    }
};

exports.handleStripeWebhook = async (req, res) => {
    const signature = req.headers['stripe-signature'];
    if (!process.env.STRIPE_WEBHOOK_SECRET || !signature) {
        return res.status(400).send('Signature Stripe manquante ou configuration webhook absente.');
    }
    let event;
    try {
        event = getStripeClient().webhooks.constructEvent(req.body, signature, process.env.STRIPE_WEBHOOK_SECRET);
    } catch (error) {
        console.error('Signature webhook Stripe invalide :', error.message);
        return res.status(400).send(`Webhook invalide : ${error.message}`);
    }

    if (event.type === 'checkout.session.completed' ||
        event.type === 'checkout.session.async_payment_succeeded') {
        try {
            await markCheckoutPaid(event.data.object);
        } catch (error) {
            console.error('Échec de traitement du paiement Stripe :', error.message);
            return res.status(500).send('Le paiement n’a pas pu être enregistré.');
        }
    }
    return res.status(200).json({ received: true });
};