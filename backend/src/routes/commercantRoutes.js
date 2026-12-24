const express = require('express');
const router = express.Router();
const commercantController = require('../controllers/commercantController');
const { verifyToken } = require('../middlewares/authMiddleware');
const { authorize } = require('../middlewares/accessControl');
const upload = require('../middlewares/upload');
const messagerieController = require('../controllers/messagerieController');
const agentController = require('../controllers/agentController');
const messageUpload = require('../middlewares/messageUpload');

const handleDemandUploads = (req, res, next) => {
  messageUpload.array('files', 5)(req, res, (error) => {
    if (error) return res.status(400).json({ success: false, message: error.message });
    next();
  });
};

// Route pour récupérer les données du tableau de bord commerçant (profil + bail actif)
router.get(
  '/me',
  verifyToken,
  authorize('MERCHANT_DASHBOARD'),
  commercantController.getDashboardData
);

router.get(
  '/demandes-locaux/locaux-disponibles',
  verifyToken,
  authorize('MERCHANT_LOCAL_READ'),
  commercantController.getAvailableLocauxForDemand
);
router.post(
  '/demandes-locaux',
  verifyToken,
  authorize('DEMAND_CREATE'),
  commercantController.createDemandeLocal
);
router.post(
  '/demandes-locaux/:id/complement',
  verifyToken,
  authorize('MERCHANT_COMPLEMENT_REPLY'),
  handleDemandUploads,
  agentController.replyToComplement
);
router.post(
  '/demandes-locaux/:id/documents',
  verifyToken,
  authorize('MERCHANT_DEMAND_DOCUMENT_UPLOAD'),
  handleDemandUploads,
  agentController.addDemandDocuments
);
router.get(
  '/demandes-locaux',
  verifyToken,
  authorize('DEMAND_READ'),
  commercantController.getDemandesLocaux
);
router.put(
  '/demandes-locaux/:id/decision',
  verifyToken,
  authorize('DEMAND_DECIDE'),
  commercantController.decideDemandeLocal
);

// Route pour mettre à jour la fiche publique, le logo et un nombre illimité de photos
router.put(
  '/profil',
  verifyToken,
  authorize('MERCHANT_PROFILE_UPDATE'),
  upload.fields([
    { name: 'logo', maxCount: 1 },
    { name: 'photos' }
  ]),
  commercantController.updateProfilPublic
);

// Route pour enregistrer la signature du commerçant ou de l'administrateur sur un bail
router.put(
  '/baux/:id/signature',
  verifyToken,
  authorize('LEASE_SIGNATURE'),
  commercantController.enregistrerSignatureBail
);

// Route pour marquer un message comme lu
router.put(
  '/messages/:id/lu',
  verifyToken,
  authorize('MERCHANT_MESSAGE_READ'),
  messagerieController.markMerchantMessageAsRead
);

// Boîte de réception des communications municipales
router.get(
  '/messages',
  verifyToken,
  authorize('MERCHANT_MESSAGES_READ'),
  messagerieController.getMerchantMessages
);
router.get(
  '/messages/unread-count',
  verifyToken,
  authorize('MERCHANT_MESSAGES_READ'),
  messagerieController.getMerchantUnreadCount
);

module.exports = router;