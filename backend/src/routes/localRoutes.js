const express = require('express');
const router = express.Router();
const localController = require('../controllers/localController');

// Importation des middlewares de sécurité
const { verifyToken, checkRoleAndGeo } = require('../middlewares/authMiddleware');

// ==========================================
// ROUTES EN LECTURE (Accessibles aux utilisateurs connectés)
// ==========================================
router.get('/', verifyToken, localController.getAllLocaux);
router.get('/:id', verifyToken, localController.getLocalById);

// ==========================================
// ROUTES SENSIBLES (Réservées aux administrateurs)
// ==========================================
router.post('/', verifyToken, checkRoleAndGeo(['SUPER_ADMIN', 'ADMIN']), localController.createLocal);
router.put('/:id', verifyToken, checkRoleAndGeo(['SUPER_ADMIN', 'ADMIN']), localController.updateLocal);
router.delete('/:id', verifyToken, checkRoleAndGeo(['SUPER_ADMIN', 'ADMIN']), localController.deleteLocal);

module.exports = router;