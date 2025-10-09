const jwt = require('jsonwebtoken');
const User = require('../models/User');

const authMiddleware = async (req, res, next) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    if (!token) {
      return res.status(401).json({ success: false, message: 'No token provided' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({ success: false, message: 'User not found' });
    }

    if (!user.isActive) {
      return res.status(401).json({ success: false, message: 'Account is deactivated' });
    }

    // Block feature routes if WhatsApp not connected
    if (req.baseUrl.includes('/api/features') && !user.whatsapp.connected) {
      return res.status(403).json({ success: false, message: 'Connect WhatsApp to use this feature' });
    }

    req.user = user;
    next();
  } catch (error) {
    console.error('Auth error:', error);
    res.status(401).json({ success: false, message: 'Invalid token' });
  }
};

const requireSubscription = (requiredPlan = null) => {
  return (req, res, next) => {
    if (!req.user.isSubscriptionActive()) {
      return res.status(403).json({ success: false, message: 'Subscription required' });
    }

    if (requiredPlan) {
      const planHierarchy = {
        'starter': 1,
        'professional': 2,
        'business': 3
      };

      const userPlanLevel = planHierarchy[req.user.subscription.plan];
      const requiredPlanLevel = planHierarchy[requiredPlan];

      if (userPlanLevel < requiredPlanLevel) {
        return res.status(403).json({
          success: false,
          message: `Upgrade to ${requiredPlan} plan to access this feature`
        });
      }
    }

    next();
  };
};

module.exports = { authMiddleware, requireSubscription };