const express = require('express');
const router = express.Router();
const bailController = require('../controllers/bailController');
const { verifyToken } = require('../middlewares/authMiddleware');
const { authorize } = require('../middlewares/accessControl');

// Liste des baux et historique des locataires
router.get('/', verifyToken, authorize('LEASE_READ'), bailController.getAllBaux);

// Contrats types (placés avant /:id pour éviter toute collision de route)
router.get('/contrats-types', verifyToken, authorize('CONTRACT_TEMPLATE_READ'), bailController.getContratsTypes);
router.post('/contrats-types', verifyToken, authorize('CONTRACT_TEMPLATE_MANAGE'), bailController.createContratType);
router.put('/contrats-types/:id', verifyToken, authorize('CONTRACT_TEMPLATE_MANAGE'), bailController.updateContratType);

// Création, mise à jour des dates/statut et suppression d'un bail
router.post('/', verifyToken, authorize('LEASE_CREATE'), bailController.createBail);
router.put('/:id/dates', verifyToken, authorize('LEASE_DATES_UPDATE'), bailController.updateBailDates);
router.put('/:id/statut', verifyToken, authorize('LEASE_TERMINATE'), bailController.updateBailStatus);
router.delete('/:id', verifyToken, authorize('LEASE_DELETE_DRAFT'), bailController.deleteBail);

module.exports = router;