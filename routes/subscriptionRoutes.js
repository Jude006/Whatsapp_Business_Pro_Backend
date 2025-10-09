const express = require('express');
const { upgradePlan } = require('../controllers/subscriptionController');
const { authMiddleware } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authMiddleware);

router.post('/upgrade', upgradePlan);

module.exports = router;