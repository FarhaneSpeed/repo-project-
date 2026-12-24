const express = require('express');
const paymentController = require('../controllers/paymentController');
const { verifyToken } = require('../middlewares/authMiddleware');
const { authorize } = require('../middlewares/accessControl');

const router = express.Router();

router.get('/factures', verifyToken, authorize('PAYMENT_MERCHANT_READ'), paymentController.getMerchantInvoices);
router.post('/:id/checkout', verifyToken, authorize('PAYMENT_MERCHANT_PAY'), paymentController.createCheckoutSession);
router.get('/:id/quittance', verifyToken, authorize('PAYMENT_MERCHANT_READ'), paymentController.downloadReceipt);
router.get('/admin/factures/export.csv', verifyToken, authorize('PAYMENT_ADMIN_READ'), paymentController.exportInvoicesCsv);
router.get('/admin/factures', verifyToken, authorize('PAYMENT_ADMIN_READ'), paymentController.getAdminInvoices);
router.post('/admin/factures', verifyToken, authorize('PAYMENT_ADMIN_CREATE'), paymentController.createInvoice);

module.exports = router;
