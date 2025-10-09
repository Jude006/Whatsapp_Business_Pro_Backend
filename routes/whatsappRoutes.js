const express = require('express');
const { authMiddleware } = require('../middleware/authMiddleware');
const {
  sendVerification,
  verifyAndConnect,
  getStatus,
  sendMessage,
  disconnect
} = require('../controllers/whatsappController');

const router = express.Router();

router.use(authMiddleware);
router.post('/send-verification', sendVerification);
router.post('/verify-and-connect', verifyAndConnect);
router.get('/status/:userId', getStatus);
router.post('/send-message', sendMessage);
router.post('/disconnect', disconnect);

module.exports = router;