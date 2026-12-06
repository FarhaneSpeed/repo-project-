const express = require('express');
const router = express.Router();
const commercantController = require('../controllers/commercantController');
const { verifyToken } = require('../middlewares/authMiddleware');
const { checkRoleAndGeo } = require('../middlewares/roleMiddleware');
const upload = require('../middlewares/upload');
const messagerieController = require('../controllers/messagerieController');

// Route pour récupérer les données du tableau de bord commerçant (profil + bail actif)
router.get(
  '/me',
  verifyToken,
  checkRoleAndGeo(['COMMERCANT', 'SUPER_ADMIN']),
  commercantController.getDashboardData
);

router.get(
  '/demandes-locaux/locaux-disponibles',
  verifyToken,
  checkRoleAndGeo(['COMMERCANT']),
  commercantController.getAvailableLocauxForDemand
);
router.post(
  '/demandes-locaux',
  verifyToken,
  checkRoleAndGeo(['COMMERCANT']),
  commercantController.createDemandeLocal
);
router.get(
  '/demandes-locaux',
  verifyToken,
  checkRoleAndGeo(['SUPER_ADMIN', 'ADMIN', 'AGENT_MUNICIPAL']),
  commercantController.getDemandesLocaux
);
router.put(
  '/demandes-locaux/:id/decision',
  verifyToken,
  checkRoleAndGeo(['SUPER_ADMIN']),
  commercantController.decideDemandeLocal
);

// Route pour mettre à jour la fiche publique, le logo et un nombre illimité de photos
router.put(
  '/profil',
  verifyToken,
  checkRoleAndGeo(['COMMERCANT', 'SUPER_ADMIN']),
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
  checkRoleAndGeo(['COMMERCANT', 'SUPER_ADMIN']),
  commercantController.enregistrerSignatureBail
);

// Route pour marquer un message comme lu
router.put(
  '/messages/:id/lu',
  verifyToken,
  checkRoleAndGeo(['COMMERCANT', 'SUPER_ADMIN']),
  messagerieController.markMerchantMessageAsRead
);

// Boîte de réception des communications municipales
router.get(
  '/messages',
  verifyToken,
  checkRoleAndGeo(['COMMERCANT', 'SUPER_ADMIN']),
  messagerieController.getMerchantMessages
);
router.get(
  '/messages/unread-count',
  verifyToken,
  checkRoleAndGeo(['COMMERCANT', 'SUPER_ADMIN']),
  messagerieController.getMerchantUnreadCount
);

module.exports = router;