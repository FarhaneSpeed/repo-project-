const express = require('express');
const tenantLocalController = require('../controllers/tenantLocalController');
const { verifyTenantToken } = require('../middlewares/tenantAuthMiddleware');

const router = express.Router();

router.get('/', verifyTenantToken, tenantLocalController.getAllLocaux);
router.get('/:id', verifyTenantToken, tenantLocalController.getLocalById);

module.exports = router;
