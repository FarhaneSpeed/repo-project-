const express = require('express');
const router = express.Router();
const messagerieController = require('../controllers/messagerieController');
const { verifyToken, checkRoleAndGeo } = require('../middlewares/authMiddleware');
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
    checkRoleAndGeo(['SUPER_ADMIN']),
    messagerieController.getMerchantRecipients
);
router.get(
    '/admin/messages',
    verifyToken,
    checkRoleAndGeo(['SUPER_ADMIN']),
    messagerieController.getAdminMessages
);
router.get(
    '/admin/messages/unread-count',
    verifyToken,
    checkRoleAndGeo(['SUPER_ADMIN']),
    messagerieController.getAdminUnreadCount
);
router.post(
    '/admin/messages',
    verifyToken,
    checkRoleAndGeo(['SUPER_ADMIN']),
    handleMessageUploads,
    messagerieController.sendMessage
);
router.get(
    '/fichiers/:id',
    verifyToken,
    checkRoleAndGeo(['COMMERCANT', 'SUPER_ADMIN']),
    messagerieController.downloadAttachment
);

module.exports = router;
