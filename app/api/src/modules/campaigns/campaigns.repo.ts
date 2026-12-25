import crypto from 'crypto';
import { getPool, toUuid } from '../../config/db.js';

export interface CampaignStepInput {
  subject: string;
  body: string;
  delayDays?: number;
  delayHours?: number;
  delayMinutes?: number;
}

export interface CampaignContactInput {
  email: string;
  firstName?: string;
  lastName?: string;
  companyName?: string;
}

export interface CreateCampaignInput {
  userId: string;
  name: string;
  type: string;
  apiKey: string;
  fromEmail: string;
  displayName?: string;
  startAt?: string;
  sourceName?: string;
  steps: CampaignStepInput[];
  contacts: CampaignContactInput[];
}

export interface CampaignRow {
  id: string;
  user_id: string;
  name: string;
  type: string;
  from_email: string;
  display_name: string;
  status: string;
  start_at: string;
  source_name?: string | null;
  created_at: string;
  updated_at: string;
  contact_count?: number;
  sent_count?: number;
  scheduled_count?: number;
}

export interface CampaignStepRow {
  id: string;
  campaign_id: string;
  step_number: number;
  subject: string;
  body: string;
  delay_days: number;
  delay_hours: number;
  delay_minutes: number;
}

export interface CampaignEnrollmentRow {
  id: string;
  campaign_id: string;
  user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  company_name: string;
  current_step: number;
  status: string;
  next_send_at: string | null;
  last_sent_at: string | null;
  error_message: string | null;
}

export interface DueEnrollmentRow {
  id: string;
  campaign_id: string;
  user_id: string;
  campaign_name: string;
  source_name: string | null;
  email: string;
  first_name: string;
  last_name: string;
  company_name: string;
  current_step: number;
  api_key_enc: string;
  from_email: string;
  display_name: string;
}

interface MemCampaign extends CampaignRow {
  api_key_enc: string;
}

const memCampaigns: MemCampaign[] = [];
const memSteps: CampaignStepRow[] = [];
const memEnrollments: CampaignEnrollmentRow[] = [];

function toPublicCampaign(c: MemCampaign): CampaignRow {
  const { api_key_enc: _omit, ...rest } = c;
  return rest;
}

export function addDelay(base: Date, days: number, hours: number, minutes: number): Date {
  const ms = ((days * 24 + hours) * 60 + minutes) * 60 * 1000;
  return new Date(base.getTime() + ms);
}

export class CampaignsRepo {
  async listByUser(userId: string): Promise<CampaignRow[]> {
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

    const res = await pool.query(
      `SELECT c.id, c.user_id, c.name, c.type, c.from_email, c.display_name, c.status,
              c.start_at, c.source_name, c.created_at, c.updated_at,
              COUNT(e.id)::int AS contact_count,
              COUNT(e.id) FILTER (WHERE e.status = 'completed')::int AS sent_count,
              COUNT(e.id) FILTER (WHERE e.status = 'active')::int AS scheduled_count
       FROM campaigns c
       LEFT JOIN campaign_enrollments e ON e.campaign_id = c.id
       WHERE c.user_id = $1
       GROUP BY c.id
       ORDER BY c.created_at DESC`,
      [uid]
    );
    return res.rows;
  }

  async create(input: CreateCampaignInput): Promise<CampaignRow> {
    const pool = getPool();
    const uid = toUuid(input.userId);
    const id = crypto.randomUUID();
    const now = new Date();
    const startAt = input.startAt ? new Date(input.startAt) : now;
    const firstStep = input.steps[0];
    const firstSendAt = firstStep
      ? addDelay(startAt, Number(firstStep.delayDays) || 0, Number(firstStep.delayHours) || 0, Number(firstStep.delayMinutes) || 0)
      : startAt;

    if (!pool) {
      const row: MemCampaign = {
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
      const cRes = await client.query(
        `INSERT INTO campaigns
           (id, user_id, name, type, api_key_enc, from_email, display_name, status, start_at, source_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', $8, $9)
         RETURNING id, user_id, name, type, from_email, display_name, status, start_at, source_name, created_at, updated_at`,
        [id, uid, input.name, input.type || 'sequence', input.apiKey, input.fromEmail, input.displayName || '', startAt.toISOString(), input.sourceName || null]
      );

      for (let i = 0; i < input.steps.length; i++) {
        const s = input.steps[i];
        await client.query(
          `INSERT INTO campaign_steps (id, campaign_id, step_number, subject, body, delay_days, delay_hours, delay_minutes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [crypto.randomUUID(), id, i + 1, s.subject, s.body, Number(s.delayDays) || 0, Number(s.delayHours) || 0, Number(s.delayMinutes) || 0]
        );
      }

      for (const c of input.contacts) {
        await client.query(
          `INSERT INTO campaign_enrollments (id, campaign_id, user_id, email, first_name, last_name, company_name, current_step, status, next_send_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 1, 'active', $8)`,
          [crypto.randomUUID(), id, uid, c.email.trim().toLowerCase(), c.firstName || '', c.lastName || '', c.companyName || '', firstSendAt.toISOString()]
        );
      }

      await client.query('COMMIT');
      return { ...cRes.rows[0], contact_count: input.contacts.length, sent_count: 0, scheduled_count: input.contacts.length };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getById(userId: string, campaignId: string) {
    const pool = getPool();
    const uid = toUuid(userId);
    if (!pool) {
      const c = memCampaigns.find((x) => x.id === campaignId && x.user_id === uid);
      if (!c) return null;
      const steps = memSteps.filter((s) => s.campaign_id === campaignId).sort((a, b) => a.step_number - b.step_number);
      const enrollments = memEnrollments.filter((e) => e.campaign_id === campaignId && e.user_id === uid);
      const totalContacts = enrollments.length;
      const completedCount = enrollments.filter((e) => e.status === 'completed').length;
      const totalSent = enrollments.reduce(
        (sum, e) => sum + Math.max(0, Number(e.current_step) - (e.status === 'active' ? 1 : 0)),
        0
      );
      return {
        campaign: toPublicCampaign(c),
        steps,
        enrollments,
        analytics: {
          totalContacts,
          totalSent,
          openRate: 0,
          completionRate: totalContacts > 0 ? Math.round((completedCount / totalContacts) * 100) : 0,
        },
      };
    }

    const cRes = await pool.query(
      `SELECT id, user_id, name, type, from_email, display_name, status, start_at, source_name, created_at, updated_at
       FROM campaigns WHERE id = $1 AND user_id = $2`,
      [campaignId, uid]
    );
    if (cRes.rows.length === 0) return null;

    const stepsRes = await pool.query(
      `SELECT cs.id, cs.campaign_id, cs.step_number, cs.subject, cs.body, cs.delay_days, cs.delay_hours, cs.delay_minutes,
              (SELECT MAX(es.sent_at) FROM email_sends es WHERE es.campaign_id = cs.campaign_id AND es.step_number = cs.step_number) AS sent_at
       FROM campaign_steps cs WHERE cs.campaign_id = $1 ORDER BY cs.step_number ASC`,
      [campaignId]
    );
    const enrollRes = await pool.query(
      `SELECT id, campaign_id, user_id, email, first_name, last_name, company_name,
              current_step, status, next_send_at, last_sent_at
       FROM campaign_enrollments WHERE campaign_id = $1 AND user_id = $2`,
      [campaignId, uid]
    );

    const enrollments = enrollRes.rows;
    const totalContacts = enrollments.length;
    const completedCount = enrollments.filter((e) => e.status === 'completed').length;
    const totalSent = enrollments.reduce(
      (sum, e) => sum + Math.max(0, Number(e.current_step) - (e.status === 'active' ? 1 : 0)),
      0
    );

    return {
      campaign: cRes.rows[0],
      steps: stepsRes.rows,
      enrollments,
      analytics: {
        totalContacts,
        totalSent,
        openRate: 0,
        completionRate: totalContacts > 0 ? Math.round((completedCount / totalContacts) * 100) : 0,
      },
    };
  }

  async updateStatus(userId: string, campaignId: string, status: 'active' | 'paused' | 'stopped'): Promise<CampaignRow | null> {
    const pool = getPool();
    const uid = toUuid(userId);
    if (!pool) {
      const c = memCampaigns.find((x) => x.id === campaignId && x.user_id === uid);
      if (!c) return null;
      c.status = status;
      c.updated_at = new Date().toISOString();
      return toPublicCampaign(c);
    }

    const res = await pool.query(
      `UPDATE campaigns SET status = $1, updated_at = NOW()
       WHERE id = $2 AND user_id = $3
       RETURNING id, user_id, name, type, from_email, display_name, status, start_at, source_name, created_at, updated_at`,
      [status, campaignId, uid]
    );
    return res.rows[0] || null;
  }

  async delete(userId: string, campaignId: string): Promise<boolean> {
    const pool = getPool();
    const uid = toUuid(userId);
    if (!pool) {
      const idx = memCampaigns.findIndex((x) => x.id === campaignId && x.user_id === uid);
      if (idx === -1) return false;
      memCampaigns.splice(idx, 1);
      return true;
    }

    const res = await pool.query(`DELETE FROM campaigns WHERE id = $1 AND user_id = $2`, [campaignId, uid]);
    return (res.rowCount ?? 0) > 0;
  }

  async findDueEnrollments(now: Date): Promise<DueEnrollmentRow[]> {
    const pool = getPool();
    if (!pool) {
      return memEnrollments
        .filter((e) => {
          if (e.status !== 'active' || !e.next_send_at || new Date(e.next_send_at) > now) return false;
          const c = memCampaigns.find((x) => x.id === e.campaign_id);
          return Boolean(c && c.status === 'active');
        })
        .map((e) => {
          const c = memCampaigns.find((x) => x.id === e.campaign_id)!;
          return {
            id: e.id,
            campaign_id: e.campaign_id,
            user_id: c.user_id,
            campaign_name: c.name,
            source_name: c.source_name || null,
            email: e.email,
            first_name: e.first_name,
            last_name: e.last_name,
            company_name: e.company_name,
            current_step: e.current_step,
            api_key_enc: c.api_key_enc,
            from_email: c.from_email,
            display_name: c.display_name,
          };
        });
    }

    const res = await pool.query(
      `SELECT e.id, e.campaign_id, c.user_id, c.name AS campaign_name, c.source_name,
              e.email, e.first_name, e.last_name, e.company_name, e.current_step,
              c.api_key_enc, c.from_email, c.display_name
       FROM campaign_enrollments e
       JOIN campaigns c ON c.id = e.campaign_id
       WHERE e.status = 'active' AND c.status = 'active' AND e.next_send_at <= NOW()
       LIMIT 50`
    );
    return res.rows;
  }

  async getSteps(campaignId: string): Promise<CampaignStepRow[]> {
    const pool = getPool();
    if (!pool) {
      return memSteps.filter((s) => s.campaign_id === campaignId).sort((a, b) => a.step_number - b.step_number);
    }
    const res = await pool.query(
      `SELECT id, campaign_id, step_number, subject, body, delay_days, delay_hours, delay_minutes
       FROM campaign_steps WHERE campaign_id = $1 ORDER BY step_number ASC`,
      [campaignId]
    );
    return res.rows;
  }

  async advanceEnrollment(enrollmentId: string, nextStep: number | null, nextSendAt: Date | null): Promise<void> {
    const pool = getPool();
    if (!pool) {
      const e = memEnrollments.find((x) => x.id === enrollmentId);
      if (!e) return;
      e.last_sent_at = new Date().toISOString();
      e.error_message = null;
      if (nextStep !== null && nextSendAt) {
        e.current_step = nextStep;
        e.next_send_at = nextSendAt.toISOString();
      } else {
        e.status = 'completed';
        e.next_send_at = null;
        const allDone = memEnrollments
          .filter((x) => x.campaign_id === e.campaign_id)
          .every((x) => x.status === 'completed');
        if (allDone) {
          const c = memCampaigns.find((x) => x.id === e.campaign_id);
          if (c) {
            c.status = 'completed';
            c.updated_at = new Date().toISOString();
          }
        }
      }
      return;
    }

    if (nextStep !== null && nextSendAt) {
      await pool.query(
        `UPDATE campaign_enrollments SET current_step = $1, last_sent_at = NOW(), next_send_at = $2 WHERE id = $3`,
        [nextStep, nextSendAt.toISOString(), enrollmentId]
      );
    } else {
      await pool.query(
        `UPDATE campaign_enrollments SET status = 'completed', last_sent_at = NOW(), next_send_at = NULL WHERE id = $1`,
        [enrollmentId]
      );
      await pool.query(
        `UPDATE campaigns c
         SET status = 'completed', updated_at = NOW()
         WHERE c.id = (SELECT campaign_id FROM campaign_enrollments WHERE id = $1)
           AND NOT EXISTS (
             SELECT 1 FROM campaign_enrollments e
             WHERE e.campaign_id = c.id AND e.status <> 'completed'
           )`,
        [enrollmentId]
      );
    }
  }

  async markEnrollmentError(enrollmentId: string, message: string): Promise<void> {
    const pool = getPool();
    if (!pool) {
      const e = memEnrollments.find((x) => x.id === enrollmentId);
      if (e) e.error_message = message;
      return;
    }
    console.error(`[campaigns] enrollment ${enrollmentId} send error:`, message);
  }

  async logSequenceSend(params: {
    userId: string;
    email: string;
    fromEmail: string;
    subject: string;
    resendId?: string;
    campaignName: string;
  }): Promise<void> {
    const pool = getPool();
    if (!pool) return;
    const uid = toUuid(params.userId);
    try {
      await pool.query(
        `INSERT INTO email_logs (id, user_id, recipient_email, from_email, subject, status, resend_id, source_name)
         VALUES ($1, $2, $3, $4, $5, 'sent', $6, $7)`,
        [crypto.randomUUID(), uid, params.email, params.fromEmail, params.subject, params.resendId || null, params.campaignName]
      );
    } catch (err) {
      console.error('[campaigns] failed to log email_logs:', err);
    }
    try {
      await pool.query(
        `INSERT INTO leads (id, user_id, email, source, status)
         VALUES ($1, $2, $3, $4, 'contacted')
         ON CONFLICT (user_id, email) DO UPDATE SET status = 'contacted', updated_at = NOW()`,
        [crypto.randomUUID(), uid, params.email, params.campaignName]
      );
    } catch (err) {
      console.error('[campaigns] failed to log leads:', err);
    }
  }
}

export const campaignsRepo = new CampaignsRepo();
