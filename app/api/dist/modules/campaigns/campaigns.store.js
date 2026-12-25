import crypto from 'crypto';
import { Resend } from 'resend';
import { getPool, toUuid } from '../../config/db.js';
const memCampaigns = [];
const memSteps = [];
const memEnrollments = [];
function toPublicCampaign(c) {
    const { api_key_enc: _omit, ...rest } = c;
    return rest;
}
function addDelay(base, days, hours, minutes) {
    const ms = ((days * 24 + hours) * 60 + minutes) * 60 * 1000;
    return new Date(base.getTime() + ms);
}
function applyTemplate(text, contact) {
    return text
        .replace(/\{\{first_name\}\}/gi, contact.first_name || '')
        .replace(/\{\{last_name\}\}/gi, contact.last_name || '')
        .replace(/\{\{email\}\}/gi, contact.email || '')
        .replace(/\{\{company_name\}\}/gi, contact.company_name || '');
}
export class CampaignsStore {
    async listByUser(userId) {
        const pool = getPool();
        const uid = toUuid(userId);
        if (!pool) {
            return memCampaigns
                .filter((c) => c.user_id === uid)
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .map((c) => {
                const enrollments = memEnrollments.filter((e) => e.campaign_id === c.id);
                return {
                    ...toPublicCampaign(c),
                    contact_count: enrollments.length,
                    sent_count: enrollments.filter((e) => e.status === 'completed').length,
                    scheduled_count: enrollments.filter((e) => e.status === 'active').length,
                };
            });
        }
        const res = await pool.query(`SELECT c.id, c.user_id, c.name, c.type, c.from_email, c.display_name, c.status,
              c.start_at, c.source_name, c.created_at, c.updated_at,
              COUNT(e.id)::int AS contact_count,
              COUNT(e.id) FILTER (WHERE e.status = 'completed')::int AS sent_count,
              COUNT(e.id) FILTER (WHERE e.status = 'active')::int AS scheduled_count
       FROM campaigns c
       LEFT JOIN campaign_enrollments e ON e.campaign_id = c.id
       WHERE c.user_id = $1
       GROUP BY c.id
       ORDER BY c.created_at DESC`, [uid]);
        return res.rows;
    }
    async create(input) {
        const pool = getPool();
        const uid = toUuid(input.userId);
        const id = crypto.randomUUID();
        const now = new Date();
        const startAt = input.startAt ? new Date(input.startAt) : now;
        if (!pool) {
            const row = {
                id,
                user_id: uid,
                name: input.name,
                type: input.type || 'sequence',
                api_key_enc: input.apiKey,
                from_email: input.fromEmail,
                display_name: input.displayName || '',
                status: 'active',
                start_at: startAt.toISOString(),
                source_name: input.sourceName || null,
                created_at: now.toISOString(),
                updated_at: now.toISOString(),
            };
            memCampaigns.push(row);
            input.steps.forEach((s, idx) => {
                memSteps.push({
                    id: crypto.randomUUID(),
                    campaign_id: id,
                    step_number: idx + 1,
                    subject: s.subject,
                    body: s.body,
                    delay_days: Number(s.delayDays) || 0,
                    delay_hours: Number(s.delayHours) || 0,
                    delay_minutes: Number(s.delayMinutes) || 0,
                });
            });
            const firstStep = input.steps[0];
            const firstSendAt = firstStep
                ? addDelay(startAt, Number(firstStep.delayDays) || 0, Number(firstStep.delayHours) || 0, Number(firstStep.delayMinutes) || 0)
                : startAt;
            for (const c of input.contacts) {
                memEnrollments.push({
                    id: crypto.randomUUID(),
                    campaign_id: id,
                    user_id: uid,
                    email: c.email.trim().toLowerCase(),
                    first_name: c.firstName || '',
                    last_name: c.lastName || '',
                    company_name: c.companyName || '',
                    current_step: 1,
                    status: 'active',
                    next_send_at: firstSendAt.toISOString(),
                    last_sent_at: null,
                    error_message: null,
                });
            }
            return {
                ...toPublicCampaign(row),
                contact_count: input.contacts.length,
                sent_count: 0,
                scheduled_count: input.contacts.length,
            };
        }
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const cRes = await client.query(`INSERT INTO campaigns
           (id, user_id, name, type, api_key_enc, from_email, display_name, status, start_at, source_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', $8, $9)
         RETURNING id, user_id, name, type, from_email, display_name, status, start_at, source_name, created_at, updated_at`, [
                id,
                uid,
                input.name,
                input.type || 'sequence',
                input.apiKey,
                input.fromEmail,
                input.displayName || '',
                startAt.toISOString(),
                input.sourceName || null,
            ]);
            for (let i = 0; i < input.steps.length; i++) {
                const s = input.steps[i];
                await client.query(`INSERT INTO campaign_steps
             (id, campaign_id, step_number, subject, body, delay_days, delay_hours, delay_minutes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [
                    crypto.randomUUID(),
                    id,
                    i + 1,
                    s.subject,
                    s.body,
                    Number(s.delayDays) || 0,
                    Number(s.delayHours) || 0,
                    Number(s.delayMinutes) || 0,
                ]);
            }
            const firstStep = input.steps[0];
            const firstSendAt = firstStep
                ? addDelay(startAt, Number(firstStep.delayDays) || 0, Number(firstStep.delayHours) || 0, Number(firstStep.delayMinutes) || 0)
                : startAt;
            for (const c of input.contacts) {
                await client.query(`INSERT INTO campaign_enrollments
             (id, campaign_id, user_id, email, first_name, last_name, company_name, current_step, status, next_send_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 1, 'active', $8)`, [
                    crypto.randomUUID(),
                    id,
                    uid,
                    c.email.trim().toLowerCase(),
                    c.firstName || '',
                    c.lastName || '',
                    c.companyName || '',
                    firstSendAt.toISOString(),
                ]);
            }
            await client.query('COMMIT');
            return {
                ...cRes.rows[0],
                contact_count: input.contacts.length,
                sent_count: 0,
                scheduled_count: input.contacts.length,
            };
        }
        catch (err) {
            await client.query('ROLLBACK');
            throw err;
        }
        finally {
            client.release();
        }
    }
    async getById(userId, campaignId) {
        const pool = getPool();
        const uid = toUuid(userId);
        if (!pool) {
            const c = memCampaigns.find((x) => x.id === campaignId && x.user_id === uid);
            if (!c)
                return null;
            return {
                campaign: toPublicCampaign(c),
                steps: memSteps.filter((s) => s.campaign_id === campaignId).sort((a, b) => a.step_number - b.step_number),
                enrollments: memEnrollments.filter((e) => e.campaign_id === campaignId && e.user_id === uid),
            };
        }
        const cRes = await pool.query(`SELECT id, user_id, name, type, from_email, display_name, status, start_at, source_name, created_at, updated_at
       FROM campaigns WHERE id = $1 AND user_id = $2`, [campaignId, uid]);
        if (cRes.rows.length === 0)
            return null;
        const stepsRes = await pool.query(`SELECT id, campaign_id, step_number, subject, body, delay_days, delay_hours, delay_minutes
       FROM campaign_steps WHERE campaign_id = $1 ORDER BY step_number ASC`, [campaignId]);
        const enrollRes = await pool.query(`SELECT id, campaign_id, user_id, email, first_name, last_name, company_name,
              current_step, status, next_send_at, last_sent_at, error_message
       FROM campaign_enrollments WHERE campaign_id = $1 AND user_id = $2`, [campaignId, uid]);
        return {
            campaign: cRes.rows[0],
            steps: stepsRes.rows,
            enrollments: enrollRes.rows,
        };
    }
    async updateStatus(userId, campaignId, status) {
        const pool = getPool();
        const uid = toUuid(userId);
        if (!pool) {
            const c = memCampaigns.find((x) => x.id === campaignId && x.user_id === uid);
            if (!c)
                return null;
            c.status = status;
            c.updated_at = new Date().toISOString();
            return toPublicCampaign(c);
        }
        const res = await pool.query(`UPDATE campaigns SET status = $1, updated_at = NOW()
       WHERE id = $2 AND user_id = $3
       RETURNING id, user_id, name, type, from_email, display_name, status, start_at, source_name, created_at, updated_at`, [status, campaignId, uid]);
        return res.rows[0] || null;
    }
    async delete(userId, campaignId) {
        const pool = getPool();
        const uid = toUuid(userId);
        if (!pool) {
            const idx = memCampaigns.findIndex((x) => x.id === campaignId && x.user_id === uid);
            if (idx === -1)
                return false;
            memCampaigns.splice(idx, 1);
            return true;
        }
        const res = await pool.query(`DELETE FROM campaigns WHERE id = $1 AND user_id = $2`, [campaignId, uid]);
        return (res.rowCount ?? 0) > 0;
    }
    async processDueEnrollments() {
        const pool = getPool();
        const now = new Date();
        if (!pool) {
            const due = memEnrollments.filter((e) => {
                if (e.status !== 'active' || !e.next_send_at)
                    return false;
                if (new Date(e.next_send_at) > now)
                    return false;
                const c = memCampaigns.find((x) => x.id === e.campaign_id);
                return c && c.status === 'active';
            });
            for (const e of due) {
                const c = memCampaigns.find((x) => x.id === e.campaign_id);
                if (!c)
                    continue;
                const steps = memSteps.filter((s) => s.campaign_id === c.id).sort((a, b) => a.step_number - b.step_number);
                const step = steps.find((s) => s.step_number === e.current_step);
                if (!step) {
                    e.status = 'completed';
                    continue;
                }
                try {
                    const resend = new Resend(c.api_key_enc);
                    const from = c.display_name ? `${c.display_name} <${c.from_email}>` : c.from_email;
                    await resend.emails.send({
                        from,
                        to: e.email,
                        subject: applyTemplate(step.subject, e),
                        html: applyTemplate(step.body, e),
                    });
                    e.last_sent_at = now.toISOString();
                    const nextStep = steps.find((s) => s.step_number === e.current_step + 1);
                    if (nextStep) {
                        e.current_step += 1;
                        e.next_send_at = addDelay(now, nextStep.delay_days, nextStep.delay_hours, nextStep.delay_minutes).toISOString();
                    }
                    else {
                        e.status = 'completed';
                        e.next_send_at = null;
                    }
                }
                catch (err) {
                    e.error_message = err instanceof Error ? err.message : 'Send failed';
                }
            }
            return;
        }
        const dueRes = await pool.query(`SELECT e.id, e.campaign_id, e.email, e.first_name, e.last_name, e.company_name, e.current_step,
              c.api_key_enc, c.from_email, c.display_name
       FROM campaign_enrollments e
       JOIN campaigns c ON c.id = e.campaign_id
       WHERE e.status = 'active' AND c.status = 'active' AND e.next_send_at <= NOW()
       LIMIT 50`);
        for (const row of dueRes.rows) {
            const stepsRes = await pool.query(`SELECT step_number, subject, body, delay_days, delay_hours, delay_minutes
         FROM campaign_steps WHERE campaign_id = $1 ORDER BY step_number ASC`, [row.campaign_id]);
            const steps = stepsRes.rows;
            const step = steps.find((s) => s.step_number === row.current_step);
            if (!step) {
                await pool.query(`UPDATE campaign_enrollments SET status = 'completed', next_send_at = NULL WHERE id = $1`, [row.id]);
                continue;
            }
            try {
                const resend = new Resend(row.api_key_enc);
                const from = row.display_name ? `${row.display_name} <${row.from_email}>` : row.from_email;
                await resend.emails.send({
                    from,
                    to: row.email,
                    subject: applyTemplate(step.subject, row),
                    html: applyTemplate(step.body, row),
                });
                const nextStep = steps.find((s) => s.step_number === row.current_step + 1);
                if (nextStep) {
                    const nextAt = addDelay(now, nextStep.delay_days, nextStep.delay_hours, nextStep.delay_minutes);
                    await pool.query(`UPDATE campaign_enrollments
             SET current_step = $1, last_sent_at = NOW(), next_send_at = $2, error_message = NULL
             WHERE id = $3`, [row.current_step + 1, nextAt.toISOString(), row.id]);
                }
                else {
                    await pool.query(`UPDATE campaign_enrollments
             SET status = 'completed', last_sent_at = NOW(), next_send_at = NULL, error_message = NULL
             WHERE id = $1`, [row.id]);
                }
            }
            catch (err) {
                const msg = err instanceof Error ? err.message : 'Send failed';
                await pool.query(`UPDATE campaign_enrollments SET error_message = $1 WHERE id = $2`, [msg, row.id]);
            }
        }
    }
}
export const campaignsStore = new CampaignsStore();
