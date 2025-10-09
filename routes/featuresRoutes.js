// routes/featureRoutes.js
const express = require('express');
const {
  checkFeatureAccess,
  getUserFeatures
} = require('../controllers/featuresController');
const { authMiddleware } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authMiddleware);

router.get('/features', getUserFeatures);
router.get('/features/:feature', checkFeatureAccess);

module.exports = router;