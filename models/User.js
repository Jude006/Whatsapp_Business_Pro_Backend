  const mongoose = require('mongoose');
  const bcrypt = require('bcryptjs');

  const subscriptionSchema = new mongoose.Schema({
    plan: {
      type: String,
      enum: ['starter', 'professional', 'business'],
      default: 'starter'
    },
    status: {
      type: String,
      enum: ['trial', 'active', 'expired', 'cancelled'],
      default: 'trial'
    },
    billing: {
      type: String,
      enum: ['monthly', 'annual'],
      default: 'monthly'
    },
    startDate: {
      type: Date,
      default: Date.now
    },
    endDate: {
      type: Date,
      default: function() {
        return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      }
    },
    paystackCustomerId: String,
    paystackSubscriptionId: String
  });

  const userSchema = new mongoose.Schema({
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true
    },
    phone: {
      type: String,
      required: [true, 'WhatsApp number is required'],
      trim: true
    },
    businessName: {
      type: String,
      trim: true
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters']
    },
    subscription: subscriptionSchema,
    emailVerified: {
      type: Boolean,
      default: false
    },
    resetPasswordToken: String,
    resetPasswordExpires: Date,
    emailVerificationToken: String,
    emailVerificationExpires: Date,
    lastLogin: Date,
    isActive: {
      type: Boolean,
      default: true
    },
    whatsapp: {
      phoneNumber: {
        type: String,
        sparse: true
      },
      connected: {
        type: Boolean,
        default: false
      },
      connectedAt: Date,
      disconnectedAt: Date,
      lastActive: Date,
      sessionId: String
    }
  }, {
    timestamps: true
  });

  userSchema.pre('save', async function(next) {
    if (!this.isModified('password')) return next();
    try {
      const salt = await bcrypt.genSalt(12);
      this.password = await bcrypt.hash(this.password, salt);
      next();
    } catch (error) {
      next(error);
    }
  });

  userSchema.methods.comparePassword = async function(candidatePassword) {
    return await bcrypt.compare(candidatePassword, this.password);
  };

  userSchema.methods.isSubscriptionActive = function() {
    return this.subscription.status === 'active' || 
          (this.subscription.status === 'trial' && new Date() < this.subscription.endDate);
  };

  userSchema.methods.getFeatures = function() {
    const features = {
      starter: {
        maxMessages: 500,
        maxProducts: 50,
        broadcastScheduling: false,
        teamMembers: 0,
        apiAccess: false,
        voiceBroadcasts: false,
        advancedAnalytics: false,
        contactSegmentation: false,
        aiAutoResponder: false,
        customReports: false,
        whiteLabel: false
      },
      professional: {
        maxMessages: 2000,
        maxProducts: Infinity,
        broadcastScheduling: true,
        teamMembers: 2,
        apiAccess: false,
        voiceBroadcasts: false,
        advancedAnalytics: true,
        contactSegmentation: true,
        aiAutoResponder: true,
        customReports: false,
        whiteLabel: false
      },
      business: {
        maxMessages: 5000,
        maxProducts: Infinity,
        broadcastScheduling: true,
        teamMembers: Infinity,
        apiAccess: true,
        voiceBroadcasts: true,
        advancedAnalytics: true,
        contactSegmentation: true,
        aiAutoResponder: true,
        customReports: true,
        whiteLabel: true
      }
    };
    return features[this.subscription.plan] || features.starter;
  };

  module.exports = mongoose.model('User', userSchema);