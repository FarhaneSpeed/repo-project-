const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { verifyToken, checkRoleAndGeo } = require('../middlewares/authMiddleware');

// Toutes les routes de gestion des utilisateurs nécessitent d'être admin
router.get('/', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.getAllUsers);
router.get('/:id', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.getUserById);
router.post('/', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.createUser);
router.post('/agents', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.createMunicipalAgent);
router.put('/:id/agent', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.updateMunicipalAgent);
router.delete('/:id/agent', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.deleteMunicipalAgent);
router.put('/:id', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.updateUser);
router.patch('/:id/archive', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.archiveMerchant);
router.patch('/:id/restore', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.restoreMerchant);
router.delete('/:id/closed-leases', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.purgeClosedMerchantLeases);
router.delete('/:id/permanent', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.permanentlyDeleteArchivedMerchant);
router.delete('/:id', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), userController.deleteUser);

module.exports = router;