const express = require('express');
const router = express.Router();
const arrondissementController = require('../controllers/arrondissementController');
const { verifyToken } = require('../middlewares/authMiddleware');
const { authorize } = require('../middlewares/accessControl');

// Route simple de test pour valider l'affichage
router.get('/', verifyToken, authorize('ARRONDISSEMENT_READ'), arrondissementController.getAllArrondissements);

// Route par ID sécurisée
router.get('/:id', verifyToken, authorize('ARRONDISSEMENT_READ'), (req, res, next) => {
    // Sécurité au cas où le contrôleur ne serait pas chargé
    if (typeof arrondissementController.getArrondissementById !== 'function') {
        return res.status(500).json({ success: false, message: 'Erreur: getArrondissementById n\'est pas une fonction' });
    }
    return arrondissementController.getArrondissementById(req, res, next);
});

router.post('/', verifyToken, authorize('ARRONDISSEMENT_MANAGE'), arrondissementController.createArrondissement);
router.put('/:id', verifyToken, authorize('ARRONDISSEMENT_MANAGE'), arrondissementController.updateArrondissement);
router.delete('/:id', verifyToken, authorize('ARRONDISSEMENT_MANAGE'), arrondissementController.deleteArrondissement);

module.exports = router;