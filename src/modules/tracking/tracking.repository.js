/**
 * Tracking Repository
 * Encapsulates direct database queries for email_events and tracking analytics.
 */

const { pool, toUuid } = require('../../config/db');

class TrackingRepository {
  /**
   * Verify if a Resend email ID exists in email_sends (with retry handling)
   */
  async emailSendExists(resendId) {
    if (!pool || typeof pool.query !== 'function') return false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const result = await pool.query(
        'SELECT 1 FROM email_sends WHERE resend_id = $1',
        [resendId]
      );
      if (result.rowCount > 0) return true;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    return false;
  }

  /**
   * Insert a tracking event into email_events
   */
  async recordEvent(resendId, type) {
    if (!pool || typeof pool.query !== 'function') return null;
    const { rows } = await pool.query(`
      INSERT INTO email_events (resend_id, event_type)
      VALUES ($1, $2)
      RETURNING id, resend_id, event_type, occurred_at
    `, [resendId, type]);
    return rows[0] || null;
  }

  /**
   * Query all tracking emails with aggregation of opens, clicks, deliveries
   */
  async getTrackingEmails(userId, userEmail) {
    if (!pool || typeof pool.query !== 'function') return [];
    const uid = toUuid(userId);
    const { rows } = await pool.query(`
      SELECT
        s.resend_id,
        s.recipient,
        s.subject,
        s.from_email,
        s.user_email,
        s.sent_at,
        BOOL_OR(e.event_type = 'email.delivered')                                        AS delivered,
        MIN(CASE WHEN e.event_type = 'email.delivered' THEN e.occurred_at END)           AS delivered_at,
        BOOL_OR(e.event_type = 'email.opened')                                           AS opened,
        MIN(CASE WHEN e.event_type = 'email.opened' THEN e.occurred_at END)              AS opened_at,
        COUNT(CASE WHEN e.event_type = 'email.opened' AND e.is_bot = FALSE THEN 1 END)   AS human_opens,
        BOOL_OR(e.event_type = 'email.clicked')                                          AS clicked,
        MIN(CASE WHEN e.event_type = 'email.clicked' THEN e.occurred_at END)             AS clicked_at,
        BOOL_OR(e.event_type = 'email.complained')                                       AS complained,
        (SELECT sl.reason FROM suppressed_leads sl WHERE (sl.user_id = s.user_id OR sl.user_id = $1) AND LOWER(sl.email) = LOWER(s.recipient) AND sl.created_at >= s.sent_at ORDER BY sl.created_at DESC LIMIT 1) AS lead_status
      FROM email_sends s
      LEFT JOIN email_events e ON e.resend_id = s.resend_id
      WHERE (
        s.user_id = $1
        OR ($2::VARCHAR IS NOT NULL AND LOWER(s.user_email) = LOWER($2))
      )
      GROUP BY s.resend_id, s.user_id, s.recipient, s.subject, s.from_email, s.user_email, s.sent_at
      ORDER BY s.sent_at DESC
    `, [uid, userEmail]);
    return rows;
  }

  /**
   * Query aggregated stats (total sent, delivered, opened, clicked, complained)
   */
  async getTrackingStats(userId, userEmail) {
    if (!pool || typeof pool.query !== 'function') return {};
    const uid = toUuid(userId);
    const { rows } = await pool.query(`
      SELECT
        COUNT(DISTINCT s.resend_id)                                              AS total_sent,
        COUNT(DISTINCT CASE WHEN e.event_type = 'email.delivered'
                            THEN s.resend_id END)                                AS total_delivered,
        COUNT(DISTINCT CASE WHEN e.event_type = 'email.opened'
                            THEN s.resend_id END)                                AS total_opened,
        COUNT(DISTINCT CASE WHEN e.event_type = 'email.clicked'
                            THEN s.resend_id END)                                AS total_clicked,
        COUNT(DISTINCT CASE WHEN e.event_type = 'email.complained'
                            THEN s.resend_id END)                                AS total_complained
      FROM email_sends s
      LEFT JOIN email_events e ON e.resend_id = s.resend_id
      WHERE (
        s.user_id = $1
        OR ($2::VARCHAR IS NOT NULL AND LOWER(s.user_email) = LOWER($2))
      )
    `, [uid, userEmail]);
    return rows[0] || {};
  }
}

module.exports = new TrackingRepository();
