const express = require('express');
const router = express.Router();
const localController = require('../controllers/localController');

// Importation des middlewares de sécurité
const { verifyToken } = require('../middlewares/authMiddleware');
const { authorize } = require('../middlewares/accessControl');

// ==========================================
// ROUTES EN LECTURE (Accessibles aux utilisateurs connectés)
// ==========================================
router.get('/', verifyToken, authorize('LOCAL_READ'), localController.getAllLocaux);
router.get('/:id', verifyToken, authorize('LOCAL_READ'), localController.getLocalById);

// ==========================================
// ROUTES SENSIBLES (Réservées aux administrateurs)
// ==========================================
router.post('/', verifyToken, authorize('LOCAL_MANAGE'), localController.createLocal);
router.put('/:id', verifyToken, authorize('LOCAL_MANAGE'), localController.updateLocal);
router.delete('/:id', verifyToken, authorize('LOCAL_MANAGE'), localController.deleteLocal);

module.exports = router;