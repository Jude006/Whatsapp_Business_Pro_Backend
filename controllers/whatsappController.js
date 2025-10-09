const WhatsAppService = require('../services/whatsappService');
const User = require('../models/User');

const sendVerification = async (req, res) => {
  try {
    const { phoneNumber, userId } = req.body;
    if (!phoneNumber || !userId) {
      return res.status(400).json({ success: false, message: 'Phone number and user ID required' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const service = new WhatsAppService(userId);
    const result = await service.sendVerificationCode(phoneNumber);

    res.json({
      success: true,
      message: 'Instructions sent to WhatsApp. Send "join whatsapp-pro" to connect.',
      data: { sessionId: result.sessionId }
    });
  } catch (error) {
    console.error('Send verification error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const verifyAndConnect = async (req, res) => {
  try {
    const { sessionId, userId, phoneNumber } = req.body;
    if (!sessionId || !userId || !phoneNumber) {
      return res.status(400).json({ success: false, message: 'Session ID, user ID, and phone number required' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const service = new WhatsAppService(userId);
    const result = await service.verifyAndConnect(sessionId, phoneNumber);

    res.json({
      success: true,
      message: result.message,
      data: await service.getStatus()
    });
  } catch (error) {
    console.error('Verify connect error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const getStatus = async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const service = new WhatsAppService(userId);
    const status = await service.getStatus();

    res.json({ success: true, data: status });
  } catch (error) {
    console.error('Get status error:', error);
    res.status(500).json({ success: false, message: 'Failed to get status' });
  }
};

const sendMessage = async (req, res) => {
  try {
    const { userId, to, message, mediaUrl } = req.body;
    if (!userId || !to || !message) {
      return res.status(400).json({ success: false, message: 'User ID, recipient, and message required' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const service = new WhatsAppService(userId);
    const result = await service.sendMessage(to, message, mediaUrl);

    res.json({ success: true, data: result });
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const disconnect = async (req, res) => {
  try {
    const { userId } = req.body;
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const service = new WhatsAppService(userId);
    const result = await service.disconnect();

    res.json({ success: true, message: result.message });
  } catch (error) {
    console.error('Disconnect error:', error);
    res.status(500).json({ success: false, message: 'Failed to disconnect' });
  }
};

module.exports = {
  sendVerification,
  verifyAndConnect,
  getStatus,
  sendMessage,
  disconnect
};