const express = require('express');
const router = express.Router();
const bailController = require('../controllers/bailController');
const { verifyToken } = require('../middlewares/authMiddleware');
const { checkRoleAndGeo } = require('../middlewares/roleMiddleware');

// Liste des baux et historique des locataires
router.get('/', verifyToken, checkRoleAndGeo(['SUPER_ADMIN', 'AGENT_MUNICIPAL']), bailController.getAllBaux);

// Contrats types (placés avant /:id pour éviter toute collision de route)
router.get('/contrats-types', verifyToken, checkRoleAndGeo(['SUPER_ADMIN', 'ADMIN', 'AGENT_MUNICIPAL']), bailController.getContratsTypes);
router.post('/contrats-types', verifyToken, checkRoleAndGeo(['SUPER_ADMIN', 'ADMIN']), bailController.createContratType);
router.put('/contrats-types/:id', verifyToken, checkRoleAndGeo(['SUPER_ADMIN', 'ADMIN']), bailController.updateContratType);

// Création, mise à jour des dates/statut et suppression d'un bail
router.post('/', verifyToken, checkRoleAndGeo(['SUPER_ADMIN', 'ADMIN', 'AGENT_MUNICIPAL']), bailController.createBail);
router.put('/:id/dates', verifyToken, checkRoleAndGeo(['SUPER_ADMIN', 'ADMIN', 'AGENT_MUNICIPAL']), bailController.updateBailDates);
router.put('/:id/statut', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), bailController.updateBailStatus);
router.delete('/:id', verifyToken, checkRoleAndGeo(['SUPER_ADMIN', 'ADMIN', 'AGENT_MUNICIPAL']), bailController.deleteBail);

module.exports = router;