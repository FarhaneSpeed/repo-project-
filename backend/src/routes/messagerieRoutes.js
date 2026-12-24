const express = require('express');
const router = express.Router();
const messagerieController = require('../controllers/messagerieController');
const { verifyToken } = require('../middlewares/authMiddleware');
const { authorize } = require('../middlewares/accessControl');
const messageUpload = require('../middlewares/messageUpload');

const handleMessageUploads = (req, res, next) => {
    messageUpload.array('attachments', 5)(req, res, (error) => {
        if (error) {
            return res.status(400).json({ success: false, message: error.message });
        }
        next();
    });
};

router.get(
    '/admin/commercants',
    verifyToken,
    authorize('MUNICIPAL_MESSAGES_READ'),
    messagerieController.getMerchantRecipients
);
router.get(
    '/admin/messages',
    verifyToken,
    authorize('MUNICIPAL_MESSAGES_READ'),
    messagerieController.getAdminMessages
);
router.get(
    '/admin/messages/unread-count',
    verifyToken,
    authorize('MUNICIPAL_MESSAGES_READ'),
    messagerieController.getAdminUnreadCount
);
router.post(
    '/admin/messages',
    verifyToken,
    authorize('MUNICIPAL_MESSAGES_SEND'),
    handleMessageUploads,
    messagerieController.sendMessage
);
router.get(
    '/fichiers/:id',
    verifyToken,
    authorize('MESSAGE_ATTACHMENT_READ'),
    messagerieController.downloadAttachment
);

module.exports = router;
