import crypto from 'crypto';
import { getPool, toUuid } from '../../config/db.js';
export const mockEmailSends = [];
export class EmailRepository {
    async recordSend(params) {
        const uid = toUuid(params.userId || 'usr_default');
        const pool = getPool();
        if (!pool) {
            mockEmailSends.unshift({
                id: crypto.randomUUID(),
                resend_id: params.resendId,
                recipient: params.recipient,
                subject: params.subject,
                body: params.body || '',
                source_name: params.sourceName || 'Manual',
                user_id: uid,
                user_email: params.userEmail || null,
                from_email: params.fromEmail || null,
                campaign_id: params.campaignId || null,
                step_number: params.stepNumber ?? null,
                sent_at: new Date().toISOString(),
            });
            return;
        }
        await pool.query(`SELECT fn_email_record_send($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, [
            uid,
            params.resendId,
            params.recipient,
            params.subject,
            params.body || null,
            params.sourceName || 'Manual',
            params.userEmail || null,
            params.fromEmail || null,
            params.campaignId || null,
            params.stepNumber ?? null,
        ]);
    }
    async getSignalsForUser(userId, userEmail = null) {
        const uid = toUuid(userId);
        const pool = getPool();
        if (!pool) {
            const userRows = mockEmailSends.filter((r) => r.user_id === uid || (userEmail && r.user_email?.toLowerCase() === userEmail.toLowerCase()));
            const customDomainSentCount = userRows.filter((r) => r.from_email && r.from_email.trim() !== '' && !r.from_email.toLowerCase().includes('@resend.dev')).length;
            return { emailSentCount: userRows.length, customDomainSentCount };
        }
        const { rows } = await pool.query(`SELECT email_sent_count, custom_domain_sent_count FROM fn_email_get_signals($1, $2)`, [uid, userEmail]);
        return {
            emailSentCount: rows[0]?.email_sent_count || 0,
            customDomainSentCount: rows[0]?.custom_domain_sent_count || 0,
        };
    }
}
export const emailRepository = new EmailRepository();
