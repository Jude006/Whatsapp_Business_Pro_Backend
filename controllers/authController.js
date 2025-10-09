const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const axios = require('axios');
const User = require('../models/User');
const PasswordResetToken = require('../models/PasswordResetToken');
const { sendPasswordResetEmail, sendWelcomeEmail } = require('../utils/emailService');

// Generate JWT Token
const generateToken = (userId) => {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '30d'
  });
};

// Verify Paystack Payment
const verifyPaystackPayment = async (reference) => {
  try {
    console.log('Verifying Paystack payment with reference:', reference);
    
    const response = await axios.get(`https://api.paystack.co/transaction/verify/${reference}`, {
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      timeout: 30000 // 30 seconds timeout
    });

    console.log('Paystack verification response:', response.data);

    if (response.data.status && response.data.data.status === 'success') {
      return {
        success: true,
        data: response.data.data
      };
    } else {
      return { 
        success: false, 
        message: response.data.message || 'Payment verification failed' 
      };
    }
  } catch (error) {
    console.error('Paystack verification error:', error.response?.data || error.message);
    return { 
      success: false, 
      message: error.response?.data?.message || 'Failed to verify payment. Please try again.' 
    };
  }
};

// Register User
const register = async (req, res) => {
  try {
    console.log('Registration request received:', {
      email: req.body.email,
      plan: req.body.plan,
      billing: req.body.billing,
      hasPaymentRef: !!req.body.paymentReference
    });

    const { fullName, email, phone, businessName, password, plan, billing, paymentReference } = req.body;

    // Validate required fields
    if (!fullName || !email || !phone || !password || !plan || !billing) {
      return res.status(400).json({
        success: false,
        message: 'All required fields must be provided: fullName, email, phone, password, plan, billing'
      });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address'
      });
    }

    // Validate phone number (relaxed validation)
    const phoneRegex = /^\+?[\d\s\-\(\)]{10,}$/;
    if (!phoneRegex.test(phone)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid phone number'
      });
    }

    // Validate password length
    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long'
      });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User already exists with this email address'
      });
    }

    // Verify payment if reference is provided
    let subscriptionStatus = 'trial';
    let paystackCustomerId = null;
    let paystackSubscriptionId = null;
    let endDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7-day trial
    let paymentVerified = false;

    if (paymentReference) {
      console.log('Processing payment verification for reference:', paymentReference);
      const paymentVerification = await verifyPaystackPayment(paymentReference);
      
      if (!paymentVerification.success) {
        return res.status(400).json({
          success: false,
          message: paymentVerification.message || 'Payment verification failed. Please try again.'
        });
      }

      subscriptionStatus = 'active';
      paystackCustomerId = paymentVerification.data.customer?.customer_code || `cust_${Date.now()}`;
      paystackSubscriptionId = paymentVerification.data.id || `sub_${Date.now()}`;
      
      // Set end date based on billing cycle
      const daysToAdd = billing === 'annual' ? 365 : 30;
      endDate = new Date(Date.now() + daysToAdd * 24 * 60 * 60 * 1000);
      paymentVerified = true;
      
      console.log('Payment verified successfully. Subscription activated.');
    } else {
      console.log('No payment reference provided. Starting trial period.');
    }

    // Create user
    const user = new User({
      fullName: fullName.trim(),
      email: email.toLowerCase().trim(),
      phone: phone.trim(),
      businessName: businessName?.trim() || '',
      password: password,
      subscription: {
        plan: plan,
        billing: billing,
        status: subscriptionStatus,
        startDate: new Date(),
        endDate: endDate,
        paystackCustomerId: paystackCustomerId,
        paystackSubscriptionId: paystackSubscriptionId
      }
    });

    await user.save();
    console.log('User created successfully with ID:', user._id);

    // Generate token
    const token = generateToken(user._id);

    // Send welcome email (non-blocking)
    sendWelcomeEmail(user.email, user.fullName).catch(err => {
      console.error('Failed to send welcome email:', err);
    });

    // Prepare user response
    const userResponse = {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      businessName: user.businessName,
      subscription: user.subscription,
      features: user.getFeatures(),
      isSubscriptionActive: user.isSubscriptionActive()
    };

    res.status(201).json({
      success: true,
      message: paymentVerified ? 
        '🎉 Registration successful! Your account is now active.' : 
        '🎉 Registration successful! Enjoy your 7-day free trial.',
      token,
      user: userResponse,
      paymentVerified: paymentVerified
    });

  } catch (error) {
    console.error('Registration error:', error);
    
    // Mongoose validation errors
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({
        success: false,
        message: 'Validation failed: ' + messages.join(', ')
      });
    }

    // MongoDB duplicate key error
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'An account with this email already exists'
      });
    }

    // Handle other errors
    res.status(500).json({
      success: false,
      message: 'Server error during registration. Please try again later.'
    });
  }
};

// Login User
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required'
      });
    }

    // Find user
    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Check if account is active
    if (!user.isActive) {
      return res.status(400).json({
        success: false,
        message: 'Account is deactivated. Please contact support.'
      });
    }

    // Check password
    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Check subscription status
    if (!user.isSubscriptionActive()) {
      return res.status(400).json({
        success: false,
        message: 'Your subscription has expired. Please upgrade to continue using our services.'
      });
    }

    // Update last login
    user.lastLogin = new Date();
    await user.save();

    // Generate token
    const token = generateToken(user._id);

    // Prepare user response
    const userResponse = {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      businessName: user.businessName,
      subscription: user.subscription,
      features: user.getFeatures(),
      isSubscriptionActive: user.isSubscriptionActive()
    };

    res.json({
      success: true,
      message: 'Login successful! Welcome back.',
      token,
      user: userResponse
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during login. Please try again.'
    });
  }
};

// Forgot Password
const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email is required'
      });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    
    // Don't reveal if email exists or not for security
    if (!user) {
      return res.json({
        success: true,
        message: 'If the email exists, a reset code has been sent'
      });
    }

    // Generate 6-digit code
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const token = crypto.randomBytes(32).toString('hex');

    // Delete any existing reset tokens for this email
    await PasswordResetToken.deleteMany({ email: email.toLowerCase().trim() });

    // Create new reset token
    const resetToken = new PasswordResetToken({
      email: email.toLowerCase().trim(),
      token,
      code
    });

    await resetToken.save();

    // Send email with code
    const emailSent = await sendPasswordResetEmail(email, code);

    if (!emailSent) {
      return res.status(500).json({
        success: false,
        message: 'Failed to send reset email. Please try again.'
      });
    }

    res.json({
      success: true,
      message: 'Password reset code sent to your email',
      token // Send token for verification in next step
    });

  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during password reset'
    });
  }
};

// Verify Reset Code
const verifyResetCode = async (req, res) => {
  try {
    const { email, code, token } = req.body;

    if (!email || !code || !token) {
      return res.status(400).json({
        success: false,
        message: 'Email, code, and token are required'
      });
    }

    const resetToken = await PasswordResetToken.findOne({
      email: email.toLowerCase().trim(),
      code,
      token,
      used: false,
      expiresAt: { $gt: new Date() }
    });

    if (!resetToken) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset code'
      });
    }

    res.json({
      success: true,
      message: 'Code verified successfully',
      verificationToken: resetToken.token
    });

  } catch (error) {
    console.error('Verify reset code error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during code verification'
    });
  }
};

// Reset Password
const resetPassword = async (req, res) => {
  try {
    const { email, password, verificationToken } = req.body;

    if (!email || !password || !verificationToken) {
      return res.status(400).json({
        success: false,
        message: 'Email, password, and verification token are required'
      });
    }

    const resetToken = await PasswordResetToken.findOne({
      email: email.toLowerCase().trim(),
      token: verificationToken,
      used: false,
      expiresAt: { $gt: new Date() }
    });

    if (!resetToken) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification token'
      });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'User not found'
      });
    }

    // Update password
    user.password = password;
    await user.save();

    // Mark token as used
    resetToken.used = true;
    await resetToken.save();

    res.json({
      success: true,
      message: 'Password reset successfully. You can now login with your new password.'
    });

  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during password reset'
    });
  }
};

// Get Current User
const getCurrentUser = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password');
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const userResponse = {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      businessName: user.businessName,
      subscription: user.subscription,
      features: user.getFeatures(),
      isSubscriptionActive: user.isSubscriptionActive()
    };

    res.json({
      success: true,
      user: userResponse
    });

  } catch (error) {
    console.error('Get current user error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching user data'
    });
  }
};

module.exports = {
  register,
  login,
  forgotPassword,
  verifyResetCode,
  resetPassword,
  getCurrentUser
};