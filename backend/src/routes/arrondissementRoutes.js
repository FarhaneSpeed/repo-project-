const express = require('express');
const router = express.Router();
const arrondissementController = require('../controllers/arrondissementController');
const { verifyToken, checkRoleAndGeo } = require('../middlewares/authMiddleware');

// Route simple de test pour valider l'affichage
router.get('/', verifyToken, arrondissementController.getAllArrondissements);

// Route par ID sécurisée
router.get('/:id', verifyToken, (req, res, next) => {
    // Sécurité au cas où le contrôleur ne serait pas chargé
    if (typeof arrondissementController.getArrondissementById !== 'function') {
        return res.status(500).json({ success: false, message: 'Erreur: getArrondissementById n\'est pas une fonction' });
    }
    return arrondissementController.getArrondissementById(req, res, next);
});

router.post('/', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), arrondissementController.createArrondissement);
router.put('/:id', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), arrondissementController.updateArrondissement);
router.delete('/:id', verifyToken, checkRoleAndGeo(['SUPER_ADMIN']), arrondissementController.deleteArrondissement);

module.exports = router;