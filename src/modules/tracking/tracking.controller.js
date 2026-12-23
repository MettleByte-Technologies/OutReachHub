const { handleWebhookEvent, getTrackingEmails, getTrackingStats } = require('./tracking.service');

/**
 * Controller for incoming Resend webhook events
 */
async function webhookHandler(req, res) {
  console.log('📩 Webhook received:', JSON.stringify(req.body, null, 2));
  const { type, data } = req.body;
  try {
    const result = await handleWebhookEvent(type, data);
    if (result.error) return res.sendStatus(result.statusCode || 400);
    return res.sendStatus(200);
  } catch (err) {
    console.error('Webhook error:', err.message);
    return res.sendStatus(500);
  }
}

/**
 * Controller for fetching tracking emails table
 */
async function getTrackingEmailsHandler(req, res) {
  const userId = req.user?.id;
  const userEmail = req.user?.email || null;
  try {
    const rows = await getTrackingEmails(userId, userEmail);
    return res.json({ rows });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

/**
 * Controller for fetching aggregate tracking statistics
 */
async function getTrackingStatsHandler(req, res) {
  const userId = req.user?.id;
  const userEmail = req.user?.email || null;
  try {
    const stats = await getTrackingStats(userId, userEmail);
    return res.json(stats);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

module.exports = {
  webhookHandler,
  getTrackingEmailsHandler,
  getTrackingStatsHandler,
};
