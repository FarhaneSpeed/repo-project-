const express = require('express');
const tenantPublicController = require('../controllers/tenantPublicController');

const router = express.Router();

router.get('/communes/:slug/locaux', tenantPublicController.getPublicLocaux);
router.get('/communes/:slug/locaux/:id', tenantPublicController.getPublicLocal);

module.exports = router;
