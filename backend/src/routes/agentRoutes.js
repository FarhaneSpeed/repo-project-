const express = require('express');
const router = express.Router();
const agentController = require('../controllers/agentController');
const { verifyToken } = require('../middlewares/authMiddleware');
const { authorize } = require('../middlewares/accessControl');
const privateUpload = require('../middlewares/messageUpload');

const handleUploads = (req, res, next) => {
    privateUpload.array('files', 5)(req, res, (error) => {
        if (error) return res.status(400).json({ success: false, message: error.message });
        next();
    });
};

router.use(verifyToken);

router.get('/dashboard', authorize('AGENT_DASHBOARD_READ'), agentController.getDashboard);
router.get('/demandes/:id', authorize('AGENT_CASE_READ'), agentController.getDemandDetails);
router.post('/demandes/:id/avis', authorize('AGENT_INSTRUCTION_WRITE'), agentController.addInstruction);
router.post('/demandes/:id/notes', authorize('AGENT_INSTRUCTION_WRITE'), agentController.addInternalNote);
router.post('/demandes/:id/complement', authorize('AGENT_COMPLEMENT_REQUEST'), agentController.requestComplement);
router.post('/demandes/:id/documents', authorize('AGENT_DOCUMENT_WRITE'), handleUploads, agentController.addDemandDocuments);
router.put('/documents/:id/verification', authorize('AGENT_DOCUMENT_VERIFY'), agentController.verifyDocument);
router.get('/documents/:id', authorize('AGENT_DOCUMENT_READ'), agentController.downloadCaseDocument);

router.get('/notifications', authorize('AGENT_NOTIFICATION_READ'), agentController.getNotifications);
router.put('/notifications/:id/lu', authorize('AGENT_NOTIFICATION_READ'), agentController.markNotificationRead);
router.post('/baux/:id/relance-signature', authorize('AGENT_LEASE_REMINDER'), agentController.remindSignature);
router.post('/baux/:id/documents', authorize('AGENT_LEASE_ANNEX'), handleUploads, agentController.addLeaseDocuments);
router.post('/baux/:id/proposition-resiliation', authorize('AGENT_TERMINATION_PROPOSE'), agentController.proposeTermination);
router.post('/locaux/:localId/etats-lieux', authorize('AGENT_FIELD_REPORT_WRITE'), handleUploads, agentController.createFieldReport);
router.post('/locaux/:localId/signalements', authorize('AGENT_ANOMALY_WRITE'), agentController.createAnomaly);
router.get('/locaux/:localId/dossier', authorize('AGENT_CASE_READ'), agentController.getLocalDossier);
router.post('/locaux/:localId/propositions', authorize('AGENT_LOCAL_CHANGE_PROPOSE'), handleUploads, agentController.createLocalProposal);
router.post('/locaux/:localId/maintenance', authorize('AGENT_MAINTENANCE_SET'), agentController.setMaintenance);
router.post('/avis-commercants', authorize('AGENT_NOTICE_SEND'), agentController.sendNotice);
router.get('/propositions', authorize('AGENT_PROPOSAL_READ'), agentController.getProposals);
router.put('/propositions/resiliation/:id/decision', authorize('AGENT_TERMINATION_REVIEW'), agentController.reviewTerminationProposal);
router.put('/propositions/locaux/:id/decision', authorize('AGENT_LOCAL_CHANGE_REVIEW'), agentController.reviewLocalProposal);
router.get('/rapports.csv', authorize('AGENT_REPORT_EXPORT'), agentController.exportReport);
router.get('/audit', authorize('AGENT_AUDIT_READ'), agentController.getAuditLog);

module.exports = router;
