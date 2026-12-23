/**
 * LinkedIn Repository
 * Encapsulates direct database queries for linkedin_user_sheets, linkedin_automation_state, and related queue records.
 */

const { pool, toUuid } = require('../../config/db');

class LinkedInRepository {
  /**
   * Load uploaded Excel/CSV workbook buffer for a user
   */
  async getUserSheet(userId) {
    if (!pool || typeof pool.query !== 'function') return null;
    const uid = toUuid(userId);
    const { rows } = await pool.query(
      'SELECT filename, content_type, is_csv, buffer FROM linkedin_user_sheets WHERE user_id = $1 LIMIT 1',
      [uid]
    );
    return rows[0] || null;
  }

  /**
   * Save or update uploaded workbook buffer for a user
   */
  async saveUserSheet(userId, { filename, contentType, isCsv, buffer }) {
    if (!pool || typeof pool.query !== 'function') return null;
    const uid = toUuid(userId);
    const { rows } = await pool.query(`
      INSERT INTO linkedin_user_sheets (user_id, filename, content_type, is_csv, buffer)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (user_id) DO UPDATE SET
        filename = EXCLUDED.filename,
        content_type = EXCLUDED.content_type,
        is_csv = EXCLUDED.is_csv,
        buffer = EXCLUDED.buffer,
        updated_at = NOW()
      RETURNING *
    `, [uid, filename, contentType, Boolean(isCsv), buffer]);

    return rows[0] || null;
  }

  /**
   * Load stored automation state for a user
   */
  async getAutomationState(userId) {
    if (!pool || typeof pool.query !== 'function') return null;
    const uid = toUuid(userId);
    const { rows } = await pool.query(
      'SELECT is_running, daily_limit, sent_today, delay_min_sec, delay_max_sec, last_sent_at FROM linkedin_automation_state WHERE user_id = $1',
      [uid]
    );
    return rows[0] || null;
  }

  /**
   * Upsert automation state for a user
   */
  async saveAutomationState(userId, state) {
    if (!pool || typeof pool.query !== 'function') return null;
    const uid = toUuid(userId);
    const { rows } = await pool.query(`
      INSERT INTO linkedin_automation_state (user_id, is_running, daily_limit, sent_today, delay_min_sec, delay_max_sec, last_sent_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (user_id) DO UPDATE SET
        is_running = EXCLUDED.is_running,
        daily_limit = EXCLUDED.daily_limit,
        sent_today = EXCLUDED.sent_today,
        delay_min_sec = EXCLUDED.delay_min_sec,
        delay_max_sec = EXCLUDED.delay_max_sec,
        last_sent_at = EXCLUDED.last_sent_at,
        updated_at = NOW()
      RETURNING *
    `, [
      uid,
      Boolean(state.isRunning),
      state.dailyLimit || 20,
      state.sentToday || 0,
      state.delayMinSec || 60,
      state.delayMaxSec || 180,
      state.lastSentAt ? new Date(state.lastSentAt) : null,
    ]);

    return rows[0] || null;
  }

  /**
   * Get connected LinkedIn account info for a user
   */
  async getUserAccount(userId) {
    if (!pool || typeof pool.query !== 'function') return null;
    const uid = toUuid(userId);
    const { rows } = await pool.query(
      'SELECT account_id, api_key, base_url, provider, status, account_name, created_at, updated_at FROM linkedin_user_accounts WHERE user_id = $1',
      [uid]
    );
    return rows[0] || null;
  }

  /**
   * Save or update connected LinkedIn account info and Unipile API credentials for a user
   */
  async saveUserAccount(userId, { accountId = null, apiKey = null, baseUrl = null, provider = 'LINKEDIN', status = 'CONNECTED', accountName = null }) {
    if (!pool || typeof pool.query !== 'function') return null;
    const uid = toUuid(userId);
    const { rows } = await pool.query(`
      INSERT INTO linkedin_user_accounts (user_id, account_id, api_key, base_url, provider, status, account_name, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      ON CONFLICT (user_id) DO UPDATE SET
        account_id = COALESCE(EXCLUDED.account_id, linkedin_user_accounts.account_id),
        api_key = COALESCE(EXCLUDED.api_key, linkedin_user_accounts.api_key),
        base_url = COALESCE(EXCLUDED.base_url, linkedin_user_accounts.base_url),
        provider = EXCLUDED.provider,
        status = EXCLUDED.status,
        account_name = COALESCE(EXCLUDED.account_name, linkedin_user_accounts.account_name),
        updated_at = NOW()
      RETURNING *
    `, [uid, accountId, apiKey, baseUrl, provider, status, accountName]);
    return rows[0] || null;
  }

  /**
   * Remove connected account for a user
   */
  async deleteUserAccount(userId) {
    if (!pool || typeof pool.query !== 'function') return null;
    const uid = toUuid(userId);
    await pool.query('DELETE FROM linkedin_user_accounts WHERE user_id = $1', [uid]);
    return true;
  }
}

module.exports = new LinkedInRepository();
