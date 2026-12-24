import { getTrackingEmails, getTrackingStats, handleWebhookEvent } from './tracking.service.js';
export async function webhookHandler(req, res) {
    const { type, data } = (req.body || {});
    try {
        const result = await handleWebhookEvent(type || '', data);
        if (result.error)
            return res.sendStatus(result.statusCode || 400);
        return res.sendStatus(200);
    }
    catch {
        return res.sendStatus(500);
    }
}
export async function getTrackingEmailsHandler(req, res) {
    const userId = req.user?.id || 'usr_default';
    const userEmail = req.user?.email || null;
    try {
        const rows = await getTrackingEmails(userId, userEmail);
        return res.json({ rows });
    }
    catch (err) {
        return res.status(500).json({ error: err.message });
    }
}
export async function getTrackingStatsHandler(req, res) {
    const userId = req.user?.id || 'usr_default';
    const userEmail = req.user?.email || null;
    try {
        const stats = await getTrackingStats(userId, userEmail);
        return res.json(stats);
    }
    catch (err) {
        return res.status(500).json({ error: err.message });
    }
}
