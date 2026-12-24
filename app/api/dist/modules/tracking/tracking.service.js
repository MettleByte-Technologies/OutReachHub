import { trackingRepository } from './tracking.repo.js';
const TRACKED_EVENTS = [
    'email.sent',
    'email.delivered',
    'email.opened',
    'email.complained',
    'email.clicked',
];
export async function handleWebhookEvent(type, data) {
    if (!TRACKED_EVENTS.includes(type)) {
        return { skipped: true, type };
    }
    const resendId = data?.email_id;
    if (!resendId)
        return { error: 'Missing email_id', statusCode: 400 };
    const exists = await trackingRepository.emailSendExists(resendId);
    if (!exists)
        return { skipped: true, notFound: true };
    await trackingRepository.recordEvent(resendId, type);
    return { success: true };
}
export async function getTrackingEmails(userId, userEmail = null) {
    return trackingRepository.getTrackingEmails(userId, userEmail);
}
export async function getTrackingStats(userId, userEmail = null) {
    return trackingRepository.getTrackingStats(userId, userEmail);
}
