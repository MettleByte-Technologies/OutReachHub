import { getPool, toUuid } from '../../config/db.js';
import { mockEmailSends } from '../email/email.repo.js';
import { mockEmailEvents } from '../tracking/tracking.repo.js';
import { getSuppressedMap } from './suppression.store.js';
const mockLeadLinks = [];
export class LeadsRepository {
    async linkLead(userId, email, linkedinSlug) {
        const uid = toUuid(userId);
        const pool = getPool();
        if (!pool) {
            const exists = mockLeadLinks.some((l) => l.userId === uid && l.email === email && l.linkedinSlug === linkedinSlug);
            if (!exists)
                mockLeadLinks.push({ userId: uid, email, linkedinSlug });
            return;
        }
        await pool.query(`SELECT fn_leads_link($1, $2, $3)`, [uid, email, linkedinSlug]);
    }
    async getTrackerLeads(userId, userEmail, filters) {
        const uid = toUuid(userId);
        const search = String(filters.search || '').trim().toLowerCase();
        const emailFilter = String(filters.emailStatus || 'all');
        const linkedinFilter = String(filters.linkedinStatus || 'all');
        const pool = getPool();
        if (!pool) {
            const suppressed = await getSuppressedMap(uid);
            const emailToSlug = new Map();
            for (const link of mockLeadLinks.filter((l) => l.userId === uid)) {
                emailToSlug.set(link.email, link.linkedinSlug);
            }
            const sends = mockEmailSends.filter((s) => s.user_id === uid || (userEmail && s.user_email?.toLowerCase() === userEmail.toLowerCase()));
            const items = sends.map((s) => {
                const addr = s.recipient.toLowerCase();
                const events = mockEmailEvents.filter((e) => e.resend_id === s.resend_id);
                let emailStatus = 'Sent';
                let lastActivityAt = s.sent_at;
                const complained = events.find((e) => e.event_type === 'email.complained');
                const clicked = events.find((e) => e.event_type === 'email.clicked');
                const opened = events.find((e) => e.event_type === 'email.opened');
                const delivered = events.find((e) => e.event_type === 'email.delivered');
                if (complained) {
                    emailStatus = 'Complained';
                    lastActivityAt = complained.occurred_at;
                }
                else if (clicked) {
                    emailStatus = 'Clicked';
                    lastActivityAt = clicked.occurred_at;
                }
                else if (opened) {
                    emailStatus = 'Opened';
                    lastActivityAt = opened.occurred_at;
                }
                else if (delivered) {
                    emailStatus = 'Delivered';
                    lastActivityAt = delivered.occurred_at;
                }
                const linkedSlug = emailToSlug.get(addr);
                const supEmailInfo = suppressed.byEmailInfo.get(addr);
                const appliedEmailSup = supEmailInfo && supEmailInfo.at >= new Date(lastActivityAt || 0).getTime()
                    ? supEmailInfo.reason
                    : null;
                return {
                    contact: s.recipient,
                    email: s.recipient,
                    fromEmail: s.from_email || '',
                    emailStatus: appliedEmailSup || emailStatus,
                    emailSource: s.campaign_id ? 'Campaign' : 'One-time',
                    campaignName: '',
                    campaignStatus: '',
                    campaignEmailsSent: 0,
                    campaignTotalSteps: 0,
                    stepNumber: s.step_number || null,
                    sourceName: s.source_name || 'Manual',
                    linkedin: linkedSlug || '',
                    linkedinUrl: linkedSlug ? `https://www.linkedin.com/in/${linkedSlug}` : '',
                    linkedinStatus: linkedSlug ? suppressed.bySlug.get(linkedSlug) || '—' : '—',
                    subject: s.subject,
                    body: s.body || '',
                    lastActivityAt,
                };
            });
            return items.filter((item) => {
                if (search) {
                    const hay = `${item.contact} ${item.email} ${item.linkedin} ${item.subject}`.toLowerCase();
                    if (!hay.includes(search))
                        return false;
                }
                if (emailFilter !== 'all' && item.emailStatus !== emailFilter)
                    return false;
                if (linkedinFilter !== 'all' && item.linkedinStatus !== linkedinFilter)
                    return false;
                return true;
            });
        }
        const [emailRes, liRes, suppressed, campRes] = await Promise.all([
            pool
                .query(`SELECT * FROM fn_leads_get_tracker_emails($1, $2)`, [uid, userEmail])
                .catch(() => ({ rows: [] })),
            pool
                .query(`SELECT * FROM fn_leads_get_tracker_linkedin($1)`, [uid])
                .catch(() => ({ rows: [] })),
            getSuppressedMap(uid),
            pool
                .query(`SELECT c.id, c.name AS campaign_name, c.status AS campaign_status,
                  (SELECT COUNT(*)::int FROM campaign_steps cs WHERE cs.campaign_id = c.id) AS total_steps
           FROM campaigns c
           WHERE c.user_id = $1`, [uid])
                .catch(() => ({ rows: [] })),
        ]);
        const campaignById = new Map();
        for (const cRow of campRes.rows) {
            const cid = String(cRow.id || '');
            if (!cid)
                continue;
            campaignById.set(cid, {
                campaignName: String(cRow.campaign_name || ''),
                campaignStatus: String(cRow.campaign_status || 'active'),
                campaignTotalSteps: Number(cRow.total_steps) || 1,
            });
        }
        const emailToSlug = new Map();
        for (const row of emailRes.rows) {
            const em = String(row.recipient || '').trim().toLowerCase();
            const sl = String(row.linkedin_slug || '').trim().toLowerCase();
            if (em && sl)
                emailToSlug.set(em, sl);
        }
        const liBySlug = new Map();
        for (const row of liRes.rows) {
            const slug = String(row.public_identifier || '').trim().toLowerCase();
            if (!slug || liBySlug.has(slug))
                continue;
            liBySlug.set(slug, {
                linkedin: String(row.public_identifier || row.profile_url || ''),
                linkedinUrl: String(row.profile_url || ''),
                linkedinStatus: String(row.status || 'Sent'),
                lastActivityAt: String(row.activity_at || ''),
            });
        }
        const items = [];
        const consumedSlugs = new Set();
        for (const row of emailRes.rows) {
            const addr = String(row.recipient || '').trim().toLowerCase();
            if (!addr)
                continue;
            let emailStatus = 'Sent';
            if (row.status === 'complained')
                emailStatus = 'Complained';
            else if (row.status === 'bounced')
                emailStatus = 'Bounced';
            else if (row.clicked_at)
                emailStatus = 'Clicked';
            else if (row.opened_at)
                emailStatus = 'Opened';
            else if (row.delivered_at)
                emailStatus = 'Delivered';
            const lastActivityAt = String(row.clicked_at || row.opened_at || row.delivered_at || row.sent_at || '');
            const linkedSlug = emailToSlug.get(addr);
            const liData = linkedSlug ? liBySlug.get(linkedSlug) : null;
            if (linkedSlug && liData)
                consumedSlugs.add(linkedSlug);
            const emTime = new Date(lastActivityAt || 0).getTime();
            const liTime = liData ? new Date(liData.lastActivityAt || 0).getTime() : 0;
            const supEmailInfo = suppressed.byEmailInfo.get(addr);
            const appliedEmailSup = supEmailInfo && supEmailInfo.at >= emTime ? supEmailInfo.reason : null;
            const campInfo = row.campaign_id ? campaignById.get(String(row.campaign_id)) : undefined;
            items.push({
                contact: row.recipient,
                email: row.recipient,
                fromEmail: row.from_email || '',
                emailStatus: appliedEmailSup || emailStatus,
                emailSource: row.campaign_id ? 'Campaign' : 'One-time',
                stepNumber: row.step_number || null,
                campaignName: campInfo ? campInfo.campaignName : null,
                campaignStatus: campInfo ? campInfo.campaignStatus : null,
                campaignEmailsSent: campInfo ? Number(row.step_number) || 1 : null,
                campaignTotalSteps: campInfo ? campInfo.campaignTotalSteps : null,
                sourceName: row.source_name || 'Manual',
                linkedin: liData ? liData.linkedin : '',
                linkedinUrl: liData ? liData.linkedinUrl : '',
                linkedinStatus: liData ? (linkedSlug ? suppressed.bySlug.get(linkedSlug) : undefined) || liData.linkedinStatus : '—',
                subject: row.subject || '',
                body: row.step_body || '',
                lastActivityAt: liTime > emTime ? liData.lastActivityAt : lastActivityAt,
            });
        }
        for (const [slug, liData] of liBySlug.entries()) {
            if (consumedSlugs.has(slug))
                continue;
            items.push({
                contact: liData.linkedin,
                email: '',
                emailStatus: '—',
                linkedin: liData.linkedin,
                linkedinUrl: liData.linkedinUrl,
                linkedinStatus: suppressed.bySlug.get(slug) || liData.linkedinStatus,
                subject: '',
                lastActivityAt: liData.lastActivityAt,
            });
        }
        return items
            .filter((item) => {
            if (search) {
                const hay = `${item.contact} ${item.email} ${item.linkedin} ${item.subject}`.toLowerCase();
                if (!hay.includes(search))
                    return false;
            }
            if (emailFilter !== 'all' && item.emailStatus !== emailFilter)
                return false;
            if (linkedinFilter !== 'all' && item.linkedinStatus !== linkedinFilter)
                return false;
            return true;
        })
            .sort((a, b) => new Date(String(b.lastActivityAt || 0)).getTime() - new Date(String(a.lastActivityAt || 0)).getTime());
    }
}
export const leadsRepository = new LeadsRepository();
