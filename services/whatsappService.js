const twilio = require('twilio');
const User = require('../models/User');

// Global storage - shared across all WhatsAppService instances
const globalPendingConnections = new Map();

class WhatsAppService {
  constructor(userId) {
    this.userId = userId;
  }

  getTwilioClient() {
    if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) {
      throw new Error('Twilio credentials not configured');
    }
    
    return twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  }

  async sendVerificationCode(phoneNumber) {
    try {
      console.log('🔗 Starting WhatsApp verification for user:', this.userId, 'phone:', phoneNumber);
      
      const client = this.getTwilioClient();
      const sandboxNumber = process.env.TWILIO_WHATSAPP_NUMBER;
      const sandboxWord = process.env.TWILIO_SANDBOX_WORD || 'vertical-sound';

      if (!phoneNumber.startsWith('+')) {
        throw new Error('Phone number must include country code (e.g., +2348012345678)');
      }

      const formattedPhone = `whatsapp:${phoneNumber}`;
      
      // Generate our own session ID (not using Twilio message SID)
      const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      const message = `🔗 *WhatsApp Business Pro Connection*\n\nTo connect your WhatsApp:\n\n1. Send exactly: *join ${sandboxWord}*\n2. To: *${sandboxNumber.replace('whatsapp:', '')}*\n3. Wait for confirmation\n4. Return to app and click "I've Joined"`;

      console.log('📱 Sending WhatsApp message:', {
        userId: this.userId,
        to: formattedPhone,
        sessionId: sessionId
      });

      const result = await client.messages.create({
        body: message,
        from: sandboxNumber,
        to: formattedPhone
      });

      console.log('✅ WhatsApp instructions sent. Session:', sessionId);
      console.log('📝 Storing pending connection for user:', this.userId);

      // Store in GLOBAL map
      globalPendingConnections.set(this.userId, {
        phoneNumber,
        status: 'pending',
        sessionId: sessionId, // Use our generated session ID
        twilioMessageId: result.sid,
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000) // 10 minutes
      });

      // Debug: Log all pending connections
      console.log('📋 All pending connections:', Array.from(globalPendingConnections.entries()));

      return { 
        success: true, 
        sessionId: sessionId,
        message: 'Connection instructions sent to your WhatsApp'
      };
    } catch (error) {
      console.error('❌ Send verification error:', error);
      
      let errorMessage = 'Failed to send WhatsApp instructions. ';
      
      switch (error.code) {
        case 21211:
          errorMessage += 'Invalid phone number format. Please use format: +2348012345678';
          break;
        case 21608:
          errorMessage += 'Twilio not authorized for WhatsApp. Please contact support.';
          break;
        case 21610:
          errorMessage += 'Phone number not verified in Twilio sandbox. Please contact support.';
          break;
        case 21612:
          errorMessage += 'Phone number not opted in to WhatsApp. Please check if you can receive messages.';
          break;
        case 21614:
          errorMessage += 'WhatsApp not enabled for this number. Please contact support.';
          break;
        default:
          if (error.message.includes('not a valid phone number')) {
            errorMessage += 'Please check your phone number format (e.g., +2348012345678)';
          } else {
            errorMessage += error.message || 'Please try again in a few minutes.';
          }
      }
      
      throw new Error(errorMessage);
    }
  }

  async verifyAndConnect(sessionId, phoneNumber) {
    try {
      console.log('🔍 Verifying connection for user:', this.userId, {
        sessionId: sessionId,
        phoneNumber: phoneNumber
      });

      // Debug: Log all pending connections before lookup
      console.log('📋 Checking pending connections:', Array.from(globalPendingConnections.entries()));
      
      const pending = globalPendingConnections.get(this.userId);
      
      if (!pending) {
        console.log('❌ No pending connection found for user:', this.userId);
        console.log('🔍 Available user IDs in pending:', Array.from(globalPendingConnections.keys()));
        throw new Error('No pending connection found. Please restart the connection process.');
      }

      console.log('✅ Found pending connection:', pending);

      // Check if connection expired
      if (new Date() > pending.expiresAt) {
        globalPendingConnections.delete(this.userId);
        console.log('❌ Connection expired for user:', this.userId);
        throw new Error('Connection request expired. Please request new instructions.');
      }

      // Verify session ID matches
      if (pending.sessionId !== sessionId) {
        console.log('❌ Session ID mismatch:', {
          expected: pending.sessionId,
          received: sessionId
        });
        throw new Error('Invalid session. Please restart the connection process.');
      }

      // Verify phone number matches
      if (pending.phoneNumber !== phoneNumber) {
        console.log('❌ Phone number mismatch:', {
          expected: pending.phoneNumber,
          received: phoneNumber
        });
        throw new Error('Phone number mismatch. Please use the same number you requested instructions for.');
      }

      console.log('✅ All verifications passed, connecting WhatsApp...');

      // Update user with WhatsApp connection
      const updatedUser = await User.findByIdAndUpdate(
        this.userId,
        {
          'whatsapp.phoneNumber': phoneNumber,
          'whatsapp.connected': true,
          'whatsapp.connectedAt': new Date(),
          'whatsapp.sessionId': sessionId,
          'whatsapp.lastActive': new Date()
        },
        { new: true }
      );

      if (!updatedUser) {
        throw new Error('User not found during connection');
      }

      console.log('✅ WhatsApp connected successfully for user:', this.userId);

      // Send welcome message
      try {
        await this.sendWelcomeMessage(phoneNumber);
      } catch (welcomeError) {
        console.warn('⚠️ Could not send welcome message:', welcomeError.message);
      }

      // Clear pending connection from GLOBAL map
      globalPendingConnections.delete(this.userId);
      console.log('🧹 Cleared pending connection for user:', this.userId);

      return { 
        success: true, 
        message: 'WhatsApp connected successfully! You can now use all Business Pro features.',
        data: {
          phoneNumber: phoneNumber,
          connectedAt: new Date()
        }
      };
    } catch (error) {
      console.error('❌ Verify connection error:', error);
      throw new Error(`Connection failed: ${error.message}`);
    }
  }

  async sendWelcomeMessage(phoneNumber) {
    try {
      const client = this.getTwilioClient();
      const sandboxNumber = process.env.TWILIO_WHATSAPP_NUMBER;

      const welcomeMessage = `🎉 *Welcome to WhatsApp Business Pro!*\n\nYour number is now connected!\n\n*Available Features:*\n• 📢 Smart Broadcasts\n• 🤖 AI Auto-Responder\n• 📦 Product Catalog\n• 📊 Advanced Analytics\n\nVisit your dashboard to get started!`;

      await client.messages.create({
        body: welcomeMessage,
        from: sandboxNumber,
        to: `whatsapp:${phoneNumber}`
      });

      console.log('✅ Welcome message sent to:', phoneNumber);
    } catch (error) {
      console.error('❌ Welcome message error:', error);
    }
  }

  async getStatus() {
    try {
      const user = await User.findById(this.userId);
      if (!user) {
        throw new Error('User not found');
      }

      const status = {
        connected: user.whatsapp?.connected || false,
        phoneNumber: user.whatsapp?.phoneNumber || null,
        connectedAt: user.whatsapp?.connectedAt || null,
        lastActive: user.whatsapp?.lastActive || null,
        pendingConnection: globalPendingConnections.has(this.userId)
      };

      // Check pending connection
      const pending = globalPendingConnections.get(this.userId);
      if (pending) {
        status.pendingConnection = {
          phoneNumber: pending.phoneNumber,
          createdAt: pending.createdAt,
          expiresAt: pending.expiresAt,
          isExpired: new Date() > pending.expiresAt
        };
        
        // Clean up if expired
        if (status.pendingConnection.isExpired) {
          globalPendingConnections.delete(this.userId);
          status.pendingConnection = null;
        }
      }

      return status;
    } catch (error) {
      console.error('❌ Get status error:', error);
      throw new Error('Failed to get WhatsApp status');
    }
  }

  // ... rest of your methods (sendMessage, disconnect, etc.)
}

// Clean up expired connections every 5 minutes
setInterval(() => {
  const now = new Date();
  let cleanedCount = 0;

  for (const [userId, connection] of globalPendingConnections.entries()) {
    if (now > connection.expiresAt) {
      globalPendingConnections.delete(userId);
      cleanedCount++;
    }
  }

  if (cleanedCount > 0) {
    console.log(`🧹 Cleaned up ${cleanedCount} expired WhatsApp connections`);
  }
}, 5 * 60 * 1000);

module.exports = WhatsAppService;