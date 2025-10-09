const axios = require('axios');
const User = require('../models/User');
const { sendWelcomeEmail } = require('../utils/emailService');

// Plan pricing (in NGN, kobo for Paystack)
const plans = {
  starter: { monthly: 3000 * 100, annual: 30000 * 100 },
  professional: { monthly: 7000 * 100, annual: 67000 * 100 },
  business: { monthly: 12000 * 100, annual: 115000 * 100 }
};

// Verify Paystack Payment
const verifyPaystackPayment = async (reference) => {
  try {
    const response = await axios.get(`https://api.paystack.co/transaction/verify/${reference}`, {
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`
      }
    });
    if (response.data.status && response.data.data.status === 'success') {
      return { success: true, data: response.data.data };
    }
    return { success: false, message: 'Payment verification failed' };
  } catch (error) {
    console.error('Paystack verification error:', error);
    return { success: false, message: 'Failed to verify payment' };
  }
};

// Upgrade Plan
const upgradePlan = async (req, res) => {
  try {
    const { plan, billing, paymentReference } = req.body;
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    if (!plan || !billing || !paymentReference) {
      return res.status(400).json({
        success: false,
        message: 'Plan, billing, and payment reference are required'
      });
    }

    if (!plans[plan]) {
      return res.status(400).json({
        success: false,
        message: 'Invalid plan selected'
      });
    }

    if (billing !== 'monthly' && billing !== 'annual') {
      return res.status(400).json({
        success: false,
        message: 'Invalid billing cycle'
      });
    }

    const paymentVerification = await verifyPaystackPayment(paymentReference);
    if (!paymentVerification.success) {
      return res.status(400).json({
        success: false,
        message: paymentVerification.message || 'Payment verification failed'
      });
    }

    user.subscription = {
      plan,
      billing,
      status: 'active',
      startDate: new Date(),
      endDate: new Date(Date.now() + (billing === 'annual' ? 365 : 30) * 24 * 60 * 60 * 1000),
      paystackCustomerId: paymentVerification.data.customer.customer_code,
      paystackSubscriptionId: paymentVerification.data.id
    };

    await user.save();

    await sendWelcomeEmail(user.email, user.fullName, `Your plan has been upgraded to ${plan} (${billing})`);

    const userResponse = {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      businessName: user.businessName,
      subscription: user.subscription,
      features: user.getFeatures()
    };

    res.json({
      success: true,
      message: 'Plan upgraded successfully',
      user: userResponse
    });

  } catch (error) {
    console.error('Plan upgrade error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during plan upgrade'
    });
  }
};

module.exports = { upgradePlan };