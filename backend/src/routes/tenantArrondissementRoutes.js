const express = require('express');
const tenantArrondissementController = require('../controllers/tenantArrondissementController');
const { verifyTenantToken } = require('../middlewares/tenantAuthMiddleware');

const router = express.Router();

router.get('/', verifyTenantToken, tenantArrondissementController.getAllArrondissements);
router.get('/:id', verifyTenantToken, tenantArrondissementController.getArrondissementById);

module.exports = router;
