const db = require('../config/db');
const fs = require('fs');
const path = require('path');

const PRIVATE_UPLOADS_DIR = path.join(__dirname, '../../private_uploads');
const MESSAGE_TYPES = new Set(['MESSAGE', 'RAPPEL', 'DOCUMENT']);

function resolveTenantId(req) {
    const raw = req.tenant?.id ?? req.user?.tenant_id;
    const tenantId = Number(raw);
    if (!Number.isInteger(tenantId) || tenantId <= 0) {
        return null;
    }
    return tenantId;
}

async function addAttachments(messages, tenantId) {
    if (messages.length === 0) return messages;
    const ids = messages.map((message) => message.id);
    const placeholders = ids.map(() => '?').join(', ');
    const [attachments] = await db.query(
        `SELECT id, message_id, original_name, size_bytes
         FROM municipal_message_attachments
         WHERE tenant_id = ? AND message_id IN (${placeholders})
         ORDER BY id ASC`,
        [tenantId, ...ids]
    );
    const byMessage = new Map();
    attachments.forEach((attachment) => {
        const list = byMessage.get(attachment.message_id) || [];
        list.push(attachment);
        byMessage.set(attachment.message_id, list);
    });
    return messages.map((message) => ({
        ...message,
        attachments: byMessage.get(message.id) || []
    }));
}

function removeUploadedFiles(files = []) {
    files.forEach((file) => {
        if (!file.path) return;
        try {
            fs.unlinkSync(file.path);
        } catch (error) {
            if (error.code !== 'ENOENT') {
                console.error('Erreur suppression pièce jointe temporaire :', error.message);
            }
        }
    });
}

exports.getMerchantRecipients = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) {
        return res.status(403).json({ success: false, message: 'Commune non vérifiée.' });
    }

    try {
        const [rows] = await db.query(
            `SELECT DISTINCT u.id, u.nom, u.prenom, u.email
             FROM users u
             INNER JOIN tenant_memberships tm ON tm.user_id = u.id
             WHERE tm.tenant_id = ?
               AND tm.statut = 'ACTIVE'
               AND u.statut = 'ACTIVE'
               AND UPPER(tm.role) = 'COMMERCANT'
             ORDER BY u.nom ASC, u.prenom ASC, u.id ASC`,
            [tenantId]
        );
        res.status(200).json({ success: true, data: rows });
    } catch (error) {
        console.error('Erreur chargement des destinataires de la messagerie :', error.message);
        res.status(500).json({ success: false, message: 'Erreur lors du chargement des commerçants.' });
    }
};

exports.getAdminMessages = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) {
        return res.status(403).json({ success: false, message: 'Commune non vérifiée.' });
    }

    try {
        const [rows] = await db.query(
            `SELECT m.id, m.bail_id, m.title, m.body, m.message_type, m.created_at,
                    COUNT(r.recipient_id) AS recipient_count,
                    COUNT(r.read_at) AS read_count
             FROM municipal_messages m
             LEFT JOIN municipal_message_recipients r
                    ON r.message_id = m.id AND r.tenant_id = m.tenant_id
             WHERE m.tenant_id = ? AND m.sender_id = ?
             GROUP BY m.id
             ORDER BY m.created_at DESC, m.id DESC`,
            [tenantId, req.user.id]
        );
        res.status(200).json({ success: true, data: await addAttachments(rows, tenantId) });
    } catch (error) {
        console.error('Erreur chargement des messages envoyés :', error.message);
        res.status(500).json({ success: false, message: 'Erreur lors du chargement des messages envoyés.' });
    }
};

exports.getAdminUnreadCount = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) {
        return res.status(403).json({ success: false, message: 'Commune non vérifiée.' });
    }

    try {
        const [rows] = await db.query(
            `SELECT COUNT(*) AS unread_count
             FROM municipal_message_recipients r
             INNER JOIN municipal_messages m
                     ON m.id = r.message_id AND m.tenant_id = r.tenant_id
             WHERE m.tenant_id = ? AND m.sender_id = ? AND r.read_at IS NULL`,
            [tenantId, req.user.id]
        );
        return res.status(200).json({ success: true, unreadCount: Number(rows[0]?.unread_count || 0) });
    } catch (error) {
        console.error('Erreur comptage des messages non lus par les commerçants :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur lors du comptage des messages non lus.' });
    }
};

exports.sendMessage = async (req, res) => {
    const tenantId = resolveTenantId(req);
    const files = req.files || [];
    if (!tenantId) {
        removeUploadedFiles(files);
        return res.status(403).json({ success: false, message: 'Commune non vérifiée.' });
    }

    let connection;
    let transactionStarted = false;

    try {
        const title = String(req.body.title || '').trim();
        const body = String(req.body.body || '').trim();
        const messageType = String(req.body.message_type || 'MESSAGE').trim().toUpperCase();
        const recipientId = String(req.body.recipient_id || '').trim();

        if (!title || title.length > 200) {
            removeUploadedFiles(files);
            return res.status(400).json({ success: false, message: 'L’objet est obligatoire et ne doit pas dépasser 200 caractères.' });
        }
        if (!body || body.length > 10000) {
            removeUploadedFiles(files);
            return res.status(400).json({ success: false, message: 'Le message est obligatoire et ne doit pas dépasser 10 000 caractères.' });
        }
        if (!MESSAGE_TYPES.has(messageType)) {
            removeUploadedFiles(files);
            return res.status(400).json({ success: false, message: 'Type de communication invalide.' });
        }

        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        let recipients;
        if (recipientId) {
            if (!/^\d+$/.test(recipientId)) {
                await connection.rollback();
                transactionStarted = false;
                removeUploadedFiles(files);
                return res.status(400).json({ success: false, message: 'Destinataire invalide.' });
            }
            const [rows] = await connection.query(
                `SELECT DISTINCT u.id
                 FROM users u
                 INNER JOIN tenant_memberships tm ON tm.user_id = u.id
                 WHERE u.id = ?
                   AND tm.tenant_id = ?
                   AND tm.statut = 'ACTIVE'
                   AND u.statut = 'ACTIVE'
                   AND UPPER(tm.role) = 'COMMERCANT'`,
                [Number(recipientId), tenantId]
            );
            recipients = rows;
            if (recipients.length === 0) {
                await connection.rollback();
                transactionStarted = false;
                removeUploadedFiles(files);
                return res.status(404).json({ success: false, message: 'Compte commerçant destinataire introuvable.' });
            }
        } else {
            const [rows] = await connection.query(
                `SELECT DISTINCT u.id
                 FROM users u
                 INNER JOIN tenant_memberships tm ON tm.user_id = u.id
                 WHERE tm.tenant_id = ?
                   AND tm.statut = 'ACTIVE'
                   AND u.statut = 'ACTIVE'
                   AND UPPER(tm.role) = 'COMMERCANT'`
                ,
                [tenantId]
            );
            recipients = rows;
        }

        if (recipients.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            removeUploadedFiles(files);
            return res.status(400).json({ success: false, message: 'Aucun compte commerçant n’est disponible pour recevoir ce message.' });
        }

        const [messageResult] = await connection.query(
            `INSERT INTO municipal_messages (tenant_id, sender_id, title, body, message_type, created_at)
             VALUES (?, ?, ?, ?, ?, NOW())`,
            [tenantId, req.user.id, title, body, messageType]
        );
        const messageId = messageResult.insertId;
        const recipientValues = recipients.map((recipient) => [tenantId, messageId, recipient.id]);
        await connection.query(
            'INSERT INTO municipal_message_recipients (tenant_id, message_id, recipient_id) VALUES ?',
            [recipientValues]
        );

        if (files.length > 0) {
            const attachmentValues = files.map((file) => [
                tenantId,
                messageId,
                path.basename(file.originalname).replace(/[\r\n"]/g, '_').slice(0, 255),
                file.filename,
                file.mimetype,
                file.size
            ]);
            await connection.query(
                `INSERT INTO municipal_message_attachments
                 (tenant_id, message_id, original_name, stored_name, mime_type, size_bytes)
                 VALUES ?`,
                [attachmentValues]
            );
        }

        await connection.commit();
        transactionStarted = false;
        res.status(201).json({
            success: true,
            message: `Message envoyé à ${recipients.length} commerçant${recipients.length === 1 ? '' : 's'}.`,
            data: { id: messageId, recipient_count: recipients.length }
        });
    } catch (error) {
        if (transactionStarted && connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error('Erreur annulation envoi de message :', rollbackError.message);
            }
        }
        removeUploadedFiles(files);
        console.error('Erreur envoi de message municipal :', error.message);
        res.status(500).json({ success: false, message: 'Erreur lors de l’enregistrement du message.' });
    } finally {
        if (connection) connection.release();
    }
};

exports.getMerchantMessages = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) {
        return res.status(403).json({ success: false, message: 'Commune non vérifiée.' });
    }

    try {
        const [rows] = await db.query(
            `SELECT m.id, m.bail_id, m.title, m.body, m.message_type, m.created_at, r.read_at,
                    b.signature_commercant AS bail_signature_commercant,
                    b.statut AS bail_statut, b.motif_resiliation AS bail_motif_resiliation,
                    sender.nom AS sender_nom, sender.prenom AS sender_prenom
             FROM municipal_message_recipients r
             INNER JOIN municipal_messages m
                     ON m.id = r.message_id AND m.tenant_id = r.tenant_id
             LEFT JOIN baux b
                    ON b.id = m.bail_id AND b.tenant_id = m.tenant_id
             INNER JOIN users sender ON sender.id = m.sender_id
             WHERE r.tenant_id = ? AND r.recipient_id = ?
             ORDER BY m.created_at DESC, m.id DESC`,
            [tenantId, req.user.id]
        );
        res.status(200).json({ success: true, data: await addAttachments(rows, tenantId) });
    } catch (error) {
        console.error('Erreur chargement de la boîte de réception :', error.message);
        res.status(500).json({ success: false, message: 'Erreur lors du chargement de votre boîte de réception.' });
    }
};

exports.getMerchantUnreadCount = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) {
        return res.status(403).json({ success: false, message: 'Commune non vérifiée.' });
    }

    try {
        const [rows] = await db.query(
            `SELECT COUNT(*) AS unread_count
             FROM municipal_message_recipients
             WHERE tenant_id = ? AND recipient_id = ? AND read_at IS NULL`,
            [tenantId, req.user.id]
        );
        return res.status(200).json({ success: true, unreadCount: Number(rows[0]?.unread_count || 0) });
    } catch (error) {
        console.error('Erreur comptage des messages non lus du commerçant :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur lors du comptage des messages non lus.' });
    }
};

exports.markMerchantMessageAsRead = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) {
        return res.status(403).json({ success: false, message: 'Commune non vérifiée.' });
    }

    try {
        const [result] = await db.query(
            `UPDATE municipal_message_recipients
             SET read_at = COALESCE(read_at, NOW())
             WHERE tenant_id = ? AND message_id = ? AND recipient_id = ?`,
            [tenantId, req.params.id, req.user.id]
        );
        if (result.affectedRows === 0) {
            const [rows] = await db.query(
                'SELECT read_at FROM municipal_message_recipients WHERE tenant_id = ? AND message_id = ? AND recipient_id = ?',
                [tenantId, req.params.id, req.user.id]
            );
            if (rows.length === 0) {
                return res.status(404).json({ success: false, message: 'Message introuvable dans votre boîte de réception.' });
            }
        }
        res.status(200).json({ success: true, message: 'Message marqué comme lu.' });
    } catch (error) {
        console.error('Erreur mise à jour de lecture du message :', error.message);
        res.status(500).json({ success: false, message: 'Erreur lors de la mise à jour du message.' });
    }
};

exports.downloadAttachment = async (req, res) => {
    const tenantId = resolveTenantId(req);
    if (!tenantId) {
        return res.status(403).json({ success: false, message: 'Commune non vérifiée.' });
    }

    try {
        const [rows] = await db.query(
            `SELECT a.stored_name, a.original_name, a.mime_type
             FROM municipal_message_attachments a
             INNER JOIN municipal_messages m
                     ON m.id = a.message_id AND m.tenant_id = a.tenant_id
             LEFT JOIN municipal_message_recipients r
                    ON r.message_id = m.id AND r.tenant_id = m.tenant_id AND r.recipient_id = ?
             WHERE a.tenant_id = ? AND a.id = ? AND (r.recipient_id IS NOT NULL OR m.sender_id = ?)
             LIMIT 1`,
            [req.user.id, tenantId, req.params.id, req.user.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Document introuvable ou accès non autorisé.' });
        }

        const attachment = rows[0];
        const baseDir = path.resolve(PRIVATE_UPLOADS_DIR);
        const filePath = path.resolve(baseDir, path.basename(attachment.stored_name));
        if (!filePath.startsWith(`${baseDir}${path.sep}`) || !fs.existsSync(filePath)) {
            return res.status(404).json({ success: false, message: 'Le fichier demandé est indisponible.' });
        }
        res.download(filePath, attachment.original_name, (error) => {
            if (error && !res.headersSent) {
                console.error('Erreur téléchargement de pièce jointe :', error.message);
                res.status(500).json({ success: false, message: 'Erreur lors du téléchargement du document.' });
            }
        });
    } catch (error) {
        console.error('Erreur accès à une pièce jointe :', error.message);
        res.status(500).json({ success: false, message: 'Erreur lors de l’accès au document.' });
    }
};