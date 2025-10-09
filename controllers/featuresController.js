// controllers/featureController.js
const User = require('../models/User');

const checkFeatureAccess = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    const { feature } = req.params;

    const features = user.getFeatures();
    
    if (!features.hasOwnProperty(feature)) {
      return res.status(404).json({
        success: false,
        message: 'Feature not found'
      });
    }

    const hasAccess = features[feature];
    
    if (!hasAccess) {
      return res.status(403).json({
        success: false,
        message: `This feature requires ${user.subscription.plan === 'starter' ? 'Professional' : 'Business'} plan`,
        requiredPlan: user.subscription.plan === 'starter' ? 'professional' : 'business'
      });
    }

    res.json({
      success: true,
      hasAccess,
      feature,
      currentPlan: user.subscription.plan
    });

  } catch (error) {
    console.error('Check feature access error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

const getUserFeatures = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    const features = user.getFeatures();

    res.json({
      success: true,
      features,
      currentPlan: user.subscription.plan,
      subscriptionStatus: user.subscription.status,
      isSubscriptionActive: user.isSubscriptionActive()
    });

  } catch (error) {
    console.error('Get user features error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

module.exports = {
  checkFeatureAccess,
  getUserFeatures
};