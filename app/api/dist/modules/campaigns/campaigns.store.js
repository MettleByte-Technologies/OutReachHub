import crypto from 'crypto';
import { Resend } from 'resend';
import { getPool, toUuid } from '../../config/db.js';
import { env } from '../../config/env.js';
import { getSuppressedMap } from '../leads/suppression.store.js';
const campaignApiKeys = new Map();
export const mockCampaigns = [];
export const mockCampaignSteps = [];
export const mockCampaignEnrollments = [];
function getEncKey() {
    const secret = process.env.SESSION_SECRET || process.env.JWT_SECRET || env.BETTER_AUTH_SECRET || 'outreach-hub-default-secret';
    return crypto.createHash('sha256').update(String(secret)).digest();
}
function encryptApiKey(plain) {
    if (!plain)
        return null;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', getEncKey(), iv);
    const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}
function decryptApiKey(payload) {
    if (!payload)
        return '';
    try {
        const [ivHex, tagHex, encHex] = String(payload).split(':');
        if (!ivHex || !tagHex || !encHex)
            return '';
        const decipher = crypto.createDecipheriv('aes-256-gcm', getEncKey(), Buffer.from(ivHex, 'hex'));
        decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
        return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8');
    }
    catch {
        return '';
    }
}
export function personalizeText(template = '', contact = {}) {
    return String(template || '')
        .replace(/\{\{\s*first_name\s*\}\}/gi, contact.first_name || contact.firstName || '')
        .replace(/\{\{\s*last_name\s*\}\}/gi, contact.last_name || contact.lastName || '')
        .replace(/\{\{\s*email\s*\}\}/gi, contact.email || '')
        .replace(/\{\{\s*company_name\s*\}\}/gi, contact.company_name || contact.companyName || '');
}
export async function createCampaign(params) {
    const uid = toUuid(params.userId || 'usr_default');
    const startDate = params.startAt ? new Date(params.startAt) : new Date();
    const now = new Date().toISOString();
    const pool = getPool();
    if (!pool) {
        const campaign = {
            id: crypto.randomUUID(),
            user_id: uid,
            name: params.name.trim(),
            type: params.type || 'sequence',
            from_email: params.fromEmail,
            display_name: params.displayName || '',
            status: 'Active',
            start_at: startDate.toISOString(),
            source_name: params.sourceName || 'Manual',
            created_at: now,
            updated_at: now,
        };
        mockCampaigns.unshift(campaign);
        if (params.apiKey) {
            campaignApiKeys.set(campaign.id, { apiKey: params.apiKey, userEmail: params.userEmail || null });
        }
        (params.steps || []).forEach((s, i) => {
            mockCampaignSteps.push({
                id: crypto.randomUUID(),
                campaign_id: campaign.id,
                step_number: i + 1,
                subject: String(s.subject || '').trim(),
                body: String(s.body || ''),
                delay_days: Math.max(0, Number(s.delayDays || 0) || 0),
                delay_hours: Math.max(0, Number(s.delayHours || 0) || 0),
                delay_minutes: Math.max(0, Number(s.delayMinutes || 0) || 0),
            });
        });
        const seen = new Set();
        for (const c of params.contacts || []) {
            const obj = typeof c === 'string' ? { email: c } : c;
            const email = String(obj.email || '').trim().toLowerCase();
            if (!email || seen.has(email))
                continue;
            seen.add(email);
            mockCampaignEnrollments.push({
                id: crypto.randomUUID(),
                campaign_id: campaign.id,
                user_id: uid,
                email,
                first_name: String(obj.firstName || obj.first_name || ''),
                last_name: String(obj.lastName || obj.last_name || ''),
                company_name: String(obj.companyName || obj.company_name || ''),
                current_step: 1,
                status: 'scheduled',
                next_send_at: startDate.toISOString(),
                created_at: now,
            });
        }
        return campaign;
    }
    const campRes = await pool.query(`SELECT * FROM fn_campaigns_create($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)`, [
        uid,
        params.name.trim(),
        params.type || 'sequence',
        params.fromEmail,
        params.displayName || '',
        startDate,
        encryptApiKey(params.apiKey),
        params.sourceName || 'Manual',
        JSON.stringify(params.steps || []),
        JSON.stringify((params.contacts || []).map((c) => (typeof c === 'string' ? { email: c } : c))),
    ]);
    const campaign = campRes.rows[0];
    if (params.apiKey) {
        campaignApiKeys.set(campaign.id, { apiKey: params.apiKey, userEmail: params.userEmail || null });
    }
    if (startDate.getTime() <= Date.now() + 5000 && params.apiKey) {
        await processDueEnrollments();
    }
    return campaign;
}
export async function listCampaigns(userId = 'usr_default') {
    const uid = toUuid(userId);
    const pool = getPool();
    if (!pool) {
        return mockCampaigns
            .filter((c) => c.user_id === uid)
            .map((c) => ({
            ...c,
            contact_count: mockCampaignEnrollments.filter((e) => e.campaign_id === c.id).length,
            sent_count: 0,
            scheduled_count: mockCampaignEnrollments.filter((e) => e.campaign_id === c.id && e.status === 'scheduled').length,
        }));
    }
    const res = await pool.query(`SELECT * FROM fn_campaigns_list($1)`, [uid]);
    return res.rows;
}
export async function getCampaignDetails(userId = 'usr_default', campaignId) {
    const uid = toUuid(userId);
    const pool = getPool();
    if (!pool) {
        const campaign = mockCampaigns.find((c) => c.id === campaignId && c.user_id === uid);
        if (!campaign)
            return null;
        const steps = mockCampaignSteps
            .filter((s) => s.campaign_id === campaignId)
            .sort((a, b) => a.step_number - b.step_number);
        const enrollments = mockCampaignEnrollments.filter((e) => e.campaign_id === campaignId);
        const totalContacts = enrollments.length;
        const completedContacts = enrollments.filter((e) => e.status === 'completed').length;
        return {
            campaign,
            steps,
            enrollments,
            analytics: {
                totalContacts,
                totalSent: 0,
                delivered: 0,
                opened: 0,
                clicked: 0,
                complained: 0,
                openRate: 0,
                clickRate: 0,
                completionRate: totalContacts > 0 ? Math.round((completedContacts / totalContacts) * 100) : 0,
            },
        };
    }
    const campRes = await pool.query('SELECT * FROM fn_campaigns_get_by_id($1, $2)', [uid, campaignId]);
    if (!campRes.rows.length)
        return null;
    const campaign = campRes.rows[0];
    const [stepsRes, enrollRes, statsRes] = await Promise.all([
        pool.query('SELECT * FROM fn_campaigns_get_steps($1)', [campaignId]),
        pool.query('SELECT * FROM fn_campaigns_get_enrollments($1)', [campaignId]),
        pool.query(`SELECT * FROM fn_campaigns_get_stats($1)`, [campaignId]),
    ]);
    const st = statsRes.rows[0] || { total_sent: 0, delivered: 0, opened: 0, clicked: 0, complained: 0 };
    const totalContacts = enrollRes.rows.length;
    const completedContacts = enrollRes.rows.filter((e) => e.status === 'completed').length;
    return {
        campaign,
        steps: stepsRes.rows,
        enrollments: enrollRes.rows,
        analytics: {
            totalContacts,
            totalSent: st.total_sent,
            delivered: st.delivered,
            opened: st.opened,
            clicked: st.clicked,
            complained: st.complained,
            openRate: st.total_sent > 0 ? Math.round((st.opened / st.total_sent) * 100) : 0,
            clickRate: st.total_sent > 0 ? Math.round((st.clicked / st.total_sent) * 100) : 0,
            completionRate: totalContacts > 0 ? Math.round((completedContacts / totalContacts) * 100) : 0,
        },
    };
}
export async function updateCampaignStatus(userId, campaignId, status) {
    const uid = toUuid(userId);
    const pool = getPool();
    if (!pool) {
        const campaign = mockCampaigns.find((c) => c.id === campaignId && c.user_id === uid);
        if (!campaign)
            return null;
        campaign.status = status;
        campaign.updated_at = new Date().toISOString();
        return campaign;
    }
    const res = await pool.query('SELECT * FROM fn_campaigns_update_status($1, $2, $3)', [uid, campaignId, status]);
    return res.rows[0] || null;
}
export async function duplicateCampaign(userId, campaignId) {
    const details = await getCampaignDetails(userId, campaignId);
    if (!details)
        return null;
    const { campaign, steps } = details;
    return createCampaign({
        userId,
        name: `${campaign.name} (Copy)`,
        type: campaign.type,
        fromEmail: campaign.from_email,
        displayName: campaign.display_name,
        steps: steps.map((s) => ({
            subject: s.subject,
            body: s.body,
            delayDays: s.delay_days,
            delayHours: s.delay_hours,
        })),
        contacts: [],
    });
}
export async function deleteCampaign(userId, campaignId) {
    const uid = toUuid(userId);
    campaignApiKeys.delete(campaignId);
    const pool = getPool();
    if (!pool) {
        const idx = mockCampaigns.findIndex((c) => c.id === campaignId && c.user_id === uid);
        if (idx === -1)
            return false;
        mockCampaigns.splice(idx, 1);
        return true;
    }
    const res = await pool.query('SELECT fn_campaigns_delete($1, $2) AS deleted', [uid, campaignId]);
    return Boolean(res.rows[0]?.deleted);
}
export async function updateScheduledStep(userId, campaignId, stepNumber, updates = {}) {
    const uid = toUuid(userId);
    const pool = getPool();
    if (!pool) {
        const owned = mockCampaigns.find((c) => c.id === campaignId && c.user_id === uid);
        if (!owned)
            return false;
        const step = mockCampaignSteps.find((s) => s.campaign_id === campaignId && s.step_number === Number(stepNumber));
        if (step) {
            if (typeof updates.subject === 'string')
                step.subject = updates.subject.trim();
            if (typeof updates.body === 'string')
                step.body = updates.body;
        }
        return true;
    }
    const nextSendDt = updates.nextSendAt ? new Date(updates.nextSendAt) : null;
    const validNextSend = nextSendDt && !Number.isNaN(nextSendDt.getTime()) ? nextSendDt.toISOString() : null;
    const res = await pool.query('SELECT fn_campaigns_update_scheduled_step($1, $2, $3, $4, $5, $6) AS updated', [
        uid,
        campaignId,
        Number(stepNumber),
        typeof updates.subject === 'string' ? updates.subject.trim() : null,
        typeof updates.body === 'string' ? updates.body : null,
        validNextSend,
    ]);
    return Boolean(res.rows[0]?.updated);
}
export async function processDueEnrollments() {
    const pool = getPool();
    if (!pool)
        return;
    const dueRes = await pool
        .query(`SELECT * FROM fn_campaigns_get_due_enrollments()`)
        .catch(() => ({ rows: [] }));
    for (const enrollment of dueRes.rows) {
        const campaignId = String(enrollment.campaign_id);
        const memCreds = campaignApiKeys.get(campaignId);
        const apiKey = memCreds?.apiKey ||
            decryptApiKey(enrollment.api_key_enc) ||
            env.RESEND_API_KEY;
        if (!apiKey)
            continue;
        const creds = { apiKey, userEmail: memCreds?.userEmail || null };
        const suppressed = await getSuppressedMap(String(enrollment.camp_user_id));
        if (suppressed.byEmail.has(String(enrollment.email).toLowerCase())) {
            await pool.query('SELECT fn_campaigns_set_enrollment_status($1, $2)', [enrollment.id, 'stopped']);
            continue;
        }
        const stepRes = await pool.query('SELECT * FROM fn_campaigns_get_step($1, $2)', [campaignId, enrollment.current_step]);
        if (!stepRes.rows.length) {
            await pool.query('SELECT fn_campaigns_set_enrollment_status($1, $2)', [enrollment.id, 'completed']);
            continue;
        }
        const step = stepRes.rows[0];
        const resend = new Resend(creds.apiKey);
        const fromHeader = enrollment.display_name
            ? `${enrollment.display_name} <${enrollment.from_email}>`
            : String(enrollment.from_email);
        try {
            const { data, error } = await resend.emails.send({
                from: fromHeader,
                to: [String(enrollment.email)],
                subject: personalizeText(step.subject, enrollment),
                html: personalizeText(step.body, enrollment),
            });
            if (error || !data?.id)
                continue;
            await pool.query(`SELECT fn_email_record_send($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, [
                enrollment.camp_user_id,
                data.id,
                enrollment.email,
                personalizeText(step.subject, enrollment),
                null,
                'Campaign',
                creds.userEmail || null,
                enrollment.from_email,
                campaignId,
                step.step_number,
            ]);
            await pool.query('SELECT fn_campaigns_advance_enrollment($1, $2, $3)', [
                enrollment.id,
                campaignId,
                Number(enrollment.current_step),
            ]);
        }
        catch {
            // Continue processing remaining enrollments
        }
    }
}
