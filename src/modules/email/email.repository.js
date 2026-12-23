/**
 * Email Repository
 * Encapsulates direct database queries for email_sends.
 */

const { pool, toUuid } = require('../../config/db');

class EmailRepository {
  /**
   * Insert or update a sent email record in email_sends table
   */
  async recordSend({ resendId, recipient, subject, body = null, sourceName = 'Manual', userId, userEmail, fromEmail }) {
    if (!pool || typeof pool.query !== 'function') return null;
    const userUuid = toUuid(userId);
    const { rows } = await pool.query(`
      INSERT INTO email_sends (resend_id, recipient, subject, body, source_name, user_id, user_email, from_email)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (resend_id) DO UPDATE SET
        user_id = EXCLUDED.user_id,
        body = COALESCE(EXCLUDED.body, email_sends.body),
        source_name = COALESCE(EXCLUDED.source_name, email_sends.source_name),
        user_email = COALESCE(EXCLUDED.user_email, email_sends.user_email),
        from_email = COALESCE(EXCLUDED.from_email, email_sends.from_email)
      RETURNING resend_id, recipient, subject, user_id, user_email, from_email, sent_at
    `, [resendId, recipient, subject, body, sourceName, userUuid, userEmail, fromEmail]);

    return rows[0] || null;
  }

  /**
   * Find sent email record by resend ID
   */
  async findByResendId(resendId) {
    if (!pool || typeof pool.query !== 'function') return null;
    const { rows } = await pool.query(
      'SELECT * FROM email_sends WHERE resend_id = $1',
      [resendId]
    );
    return rows[0] || null;
  }
}

module.exports = new EmailRepository();
