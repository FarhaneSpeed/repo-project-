const express = require('express');
const tenantDemandController = require('../controllers/tenantDemandController');
const { verifyTenantToken } = require('../middlewares/tenantAuthMiddleware');

const router = express.Router();

router.get('/', verifyTenantToken, tenantDemandController.getAllDemandes);
router.get('/:id', verifyTenantToken, tenantDemandController.getDemandeById);

module.exports = router;
