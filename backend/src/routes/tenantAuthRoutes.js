const express = require('express');
const tenantAuthController = require('../controllers/tenantAuthController');
const { verifyTenantToken } = require('../middlewares/tenantAuthMiddleware');

const router = express.Router();

router.post('/login', tenantAuthController.login);
router.post('/select-tenant', tenantAuthController.selectTenant);
router.post('/refresh', tenantAuthController.refresh);
router.post('/logout', tenantAuthController.logout);
router.get('/me', verifyTenantToken, tenantAuthController.getContext);

module.exports = router;
