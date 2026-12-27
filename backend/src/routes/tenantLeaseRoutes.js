const express = require('express');
const tenantLeaseController = require('../controllers/tenantLeaseController');
const { verifyTenantToken } = require('../middlewares/tenantAuthMiddleware');

const router = express.Router();

router.get('/', verifyTenantToken, tenantLeaseController.getAllBaux);
router.get('/:id', verifyTenantToken, tenantLeaseController.getBailById);

module.exports = router;
