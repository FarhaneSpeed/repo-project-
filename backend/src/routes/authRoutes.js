const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { verifyToken } = require('../middlewares/authMiddleware');
const { authorize } = require('../middlewares/accessControl');
const upload = require('../middlewares/upload');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/refresh', authController.refresh);
router.post('/heartbeat', verifyToken, authController.heartbeat);
router.post('/logout', authController.logout);
router.get('/profile', verifyToken, authorize('PROFILE_READ'), authController.getProfile);
router.put(
    '/profile',
    verifyToken,
    authorize('PROFILE_UPDATE'),
    (req, res, next) => {
        upload.single('photo')(req, res, (error) => {
            if (error) {
                return res.status(400).json({ success: false, message: error.message });
            }
            next();
        });
    },
    authController.updateProfile
);

module.exports = router;