const axios = require('axios');

// Store active sessions and verification data
const activeSessions = new Map();
const verificationCodes = new Map(); // Temporary storage for OTP

class WhatsAppService {
  constructor(userId, phoneNumberId, accessToken) {
    this.userId = userId;
    this.phoneNumberId = phoneNumberId;
    this.accessToken = accessToken;
    this.apiUrl = `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`;
    this.isConnected = false;
  }

  // Send verification code via WhatsApp (free authentication message)
  async sendVerificationCode(phoneNumber) {
    const code = Math.floor(100000 + Math.random() * 900000).toString(); // 6-digit OTP
    const formattedPhone = phoneNumber.replace(/\D/g, ''); // Clean number

    try {
      // Send OTP as WhatsApp template message (free for authentication)
      const response = await axios.post(this.apiUrl, {
        messaging_product: 'whatsapp',
        to: formattedPhone,
        type: 'template',
        template: {
          name: 'verification_code', // Pre-approved template in Meta (free)
          language: { code: 'en' },
          components: [
            {
              type: 'body',
              parameters: [{ type: 'text', text: code }]
            }
          ]
        }
      }, {
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json'
        }
      });

      if (response.data.messages && response.data.messages[0].id) {
        // Store code temporarily (expires in 5 min)
        verificationCodes.set(`${this.userId}_${formattedPhone}`, {
          code,
          expires: Date.now() + 5 * 60 * 1000 // 5 minutes
        });

        console.log(`OTP ${code} sent to ${phoneNumber} for user ${this.userId}`);
        return { success: true, sessionId: response.data.messages[0].id };
      } else {
        throw new Error('Failed to send OTP');
      }
    } catch (error) {
      console.error('Send OTP error:', error.response?.data || error.message);
      throw new Error('Failed to send verification code. Please check your number.');
    }
  }

  // Verify code and connect/register the number
  async verifyAndConnect(sessionId, code, phoneNumber) {
    const key = `${this.userId}_${phoneNumber.replace(/\D/g, '')}`;
    const stored = verificationCodes.get(key);

    if (!stored || Date.now() > stored.expires) {
      throw new Error('Invalid or expired code');
    }

    if (stored.code !== code) {
      throw new Error('Incorrect verification code');
    }

    try {
      // Mark as connected (in production, register number with Meta API)
      this.isConnected = true;
      activeSessions.set(this.userId, {
        phoneNumber,
        status: 'connected',
        sessionId,
        connectedAt: new Date()
      });

      // Clean up verification
      verificationCodes.delete(key);

      // Optional: Send confirmation message (free)
      await this.sendMessage(phoneNumber, '✅ Your WhatsApp is now connected to Business Pro! Start using broadcasts and auto-replies.');

      console.log(`User ${this.userId} connected WhatsApp: ${phoneNumber}`);
      return { success: true, message: 'Connected successfully' };
    } catch (error) {
      console.error('Verify error:', error);
      throw error;
    }
  }

  // Send message (once connected)
  async sendMessage(to, message) {
    if (!this.isConnected) {
      throw new Error('WhatsApp not connected');
    }

    const formattedTo = to.replace(/\D/g, '');

    try {
      const response = await axios.post(this.apiUrl, {
        messaging_product: 'whatsapp',
        to: formattedTo,
        type: 'text',
        text: { body: message }
      }, {
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json'
        }
      });

      return { success: true, messageId: response.data.messages[0].id };
    } catch (error) {
      console.error('Send message error:', error.response?.data || error.message);
      throw new Error('Failed to send message');
    }
  }

  // Get status
  getStatus() {
    const session = activeSessions.get(this.userId);
    return {
      isConnected: this.isConnected || !!session,
      phoneNumber: session?.phoneNumber || null,
      status: session?.status || 'disconnected'
    };
  }

  // Disconnect
  async disconnect() {
    this.isConnected = false;
    activeSessions.delete(this.userId);
    return { success: true };
  }
}

module.exports = WhatsAppService;