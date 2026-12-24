import crypto from 'crypto';
import { getPool, toUuid } from '../../config/db.js';
import { mockEmailSends } from '../email/email.repo.js';

export interface MockEmailEventRow {
  id: string;
  resend_id: string;
  event_type: string;
  is_bot: boolean;
  occurred_at: string;
}

export const mockEmailEvents: MockEmailEventRow[] = [];

export class TrackingRepository {
  async emailSendExists(resendId: string): Promise<boolean> {
    const pool = getPool();
    if (!pool) {
      return mockEmailSends.some((s) => s.resend_id === resendId);
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      const result = await pool.query<{ exists: boolean }>(
        'SELECT fn_tracking_email_exists($1) AS exists',
        [resendId]
      );
      if (result.rows[0]?.exists) return true;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    return false;
  }

  async recordEvent(resendId: string, type: string): Promise<MockEmailEventRow | null> {
    const pool = getPool();
    if (!pool) {
      const row: MockEmailEventRow = {
        id: crypto.randomUUID(),
        resend_id: resendId,
        event_type: type,
        is_bot: false,
        occurred_at: new Date().toISOString(),
      };
      mockEmailEvents.push(row);
      return row;
    }

    const { rows } = await pool.query<MockEmailEventRow>(
      `SELECT id, resend_id, status AS event_type, is_bot, updated_at AS occurred_at
       FROM fn_tracking_record_event($1, $2, FALSE)`,
      [resendId, type]
    );
    return rows[0] || null;
  }

  async getTrackingEmails(userId: string, userEmail: string | null = null): Promise<Record<string, unknown>[]> {
    const uid = toUuid(userId);
    const pool = getPool();
    if (!pool) {
      const sends = mockEmailSends.filter(
        (s) => s.user_id === uid || (userEmail && s.user_email?.toLowerCase() === userEmail.toLowerCase())
      );
      return sends.map((s) => {
        const events = mockEmailEvents.filter((e) => e.resend_id === s.resend_id);
        const delivered = events.find((e) => e.event_type === 'email.delivered');
        const opened = events.find((e) => e.event_type === 'email.opened');
        const clicked = events.find((e) => e.event_type === 'email.clicked');
        const complained = events.find((e) => e.event_type === 'email.complained');
        return {
          resend_id: s.resend_id,
          recipient: s.recipient,
          subject: s.subject,
          from_email: s.from_email,
          user_email: s.user_email,
          sent_at: s.sent_at,
          delivered: Boolean(delivered),
          delivered_at: delivered?.occurred_at || null,
          opened: Boolean(opened),
          opened_at: opened?.occurred_at || null,
          human_opens: events.filter((e) => e.event_type === 'email.opened' && !e.is_bot).length,
          clicked: Boolean(clicked),
          clicked_at: clicked?.occurred_at || null,
          complained: Boolean(complained),
          lead_status: null,
        };
      });
    }

    const { rows } = await pool.query(
      `SELECT * FROM fn_tracking_get_emails($1, $2)`,
      [uid, userEmail]
    );
    return rows;
  }

  async getTrackingStats(userId: string, userEmail: string | null = null): Promise<Record<string, unknown>> {
    const uid = toUuid(userId);
    const pool = getPool();
    if (!pool) {
      const sends = mockEmailSends.filter(
        (s) => s.user_id === uid || (userEmail && s.user_email?.toLowerCase() === userEmail.toLowerCase())
      );
      const ids = new Set(sends.map((s) => s.resend_id));
      const events = mockEmailEvents.filter((e) => ids.has(e.resend_id));
      const countDistinct = (type: string) =>
        new Set(events.filter((e) => e.event_type === type).map((e) => e.resend_id)).size;

      return {
        total_sent: sends.length,
        total_delivered: countDistinct('email.delivered'),
        total_opened: countDistinct('email.opened'),
        total_clicked: countDistinct('email.clicked'),
        total_complained: countDistinct('email.complained'),
      };
    }

    const { rows } = await pool.query(
      `SELECT * FROM fn_tracking_get_stats($1, $2)`,
      [uid, userEmail]
    );
    return rows[0] || {};
  }

  async getEventCountForUser(userId: string, userEmail: string | null = null): Promise<number> {
    const uid = toUuid(userId);
    const pool = getPool();
    if (!pool) {
      const ids = new Set(
        mockEmailSends
          .filter((s) => s.user_id === uid || (userEmail && s.user_email?.toLowerCase() === userEmail.toLowerCase()))
          .map((s) => s.resend_id)
      );
      return mockEmailEvents.filter((e) => ids.has(e.resend_id)).length;
    }

    const { rows } = await pool.query<{ cnt: number }>(
      `SELECT fn_tracking_get_event_count($1, $2) AS cnt`,
      [uid, userEmail]
    );
    return rows[0]?.cnt || 0;
  }
}

export const trackingRepository = new TrackingRepository();
