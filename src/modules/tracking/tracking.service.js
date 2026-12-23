/**
 * Tracking Service
 * Business logic for processing webhook notifications and retrieving tracking analytics.
 */

const trackingRepository = require('./tracking.repository');

/**
 * Handle incoming webhook notifications from Resend (open, click, deliver, complain)
 */
async function handleWebhookEvent(type, data) {
  const tracked = ['email.sent', 'email.delivered', 'email.opened', 'email.complained', 'email.clicked'];
  if (!tracked.includes(type)) {
    return { skipped: true, type };
  }

  const resendId = data?.email_id;
  if (!resendId) return { error: 'Missing email_id', statusCode: 400 };

  // Check if this email was sent by this app via repository
  const exists = await trackingRepository.emailSendExists(resendId);
  if (!exists) return { skipped: true, notFound: true };

  // Record the event via repository
  await trackingRepository.recordEvent(resendId, type);

  return { success: true };
}

/**
 * Fetch detailed sent email tracking records with delivery, open, and click states
 */
async function getTrackingEmails(userId, userEmail) {
  return trackingRepository.getTrackingEmails(userId, userEmail);
}

/**
 * Fetch aggregated tracking metrics (sent, delivered, opened, clicked, complained)
 */
async function getTrackingStats(userId, userEmail) {
  return trackingRepository.getTrackingStats(userId, userEmail);
}

module.exports = {
  handleWebhookEvent,
  getTrackingEmails,
  getTrackingStats,
};
