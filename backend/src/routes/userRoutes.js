const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { verifyToken } = require('../middlewares/authMiddleware');
const { authorize } = require('../middlewares/accessControl');

// Toutes les routes de gestion des utilisateurs nécessitent d'être admin
router.get('/', verifyToken, authorize('USER_MANAGE'), userController.getAllUsers);
router.get('/:id', verifyToken, authorize('USER_MANAGE'), userController.getUserById);
router.post('/', verifyToken, authorize('USER_MANAGE'), userController.createUser);
router.post('/agents', verifyToken, authorize('USER_MANAGE'), userController.createMunicipalAgent);
router.put('/:id/agent', verifyToken, authorize('USER_MANAGE'), userController.updateMunicipalAgent);
router.delete('/:id/agent', verifyToken, authorize('USER_MANAGE'), userController.deleteMunicipalAgent);
router.put('/:id', verifyToken, authorize('USER_MANAGE'), userController.updateUser);
router.patch('/:id/archive', verifyToken, authorize('USER_MANAGE'), userController.archiveMerchant);
router.patch('/:id/restore', verifyToken, authorize('USER_MANAGE'), userController.restoreMerchant);
router.delete('/:id/closed-leases', verifyToken, authorize('USER_MANAGE'), userController.purgeClosedMerchantLeases);
router.delete('/:id/permanent', verifyToken, authorize('USER_MANAGE'), userController.permanentlyDeleteArchivedMerchant);
router.delete('/:id', verifyToken, authorize('USER_MANAGE'), userController.deleteUser);

module.exports = router;