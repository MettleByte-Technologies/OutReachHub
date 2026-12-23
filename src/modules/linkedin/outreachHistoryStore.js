const { pool, toUuid, DEFAULT_UUID } = require('../../config/db');

class OutreachHistoryStore {
  constructor(filePath = null) {
    this.filePath = filePath;
    this._sentCache = new Set();
    this.memoryRecords = [];
    this.isLoadedFromDb = false;
    this.loadCache();
  }

  async loadCache(userId = 'usr_default') {
    try {
      if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
        const { rows } = await pool.query(`
          SELECT user_id, LOWER(public_identifier) as id, status
          FROM linkedin_outreach_history
          WHERE status != 'Failed'
        `);
        for (const r of rows) {
          if (r.id) {
            const rowUid = String(r.user_id);
            this._sentCache.add(`${rowUid}:${r.id}`);
            this._sentCache.add(`usr_default:${r.id}`);
            this._sentCache.add(r.id); // direct key match
          }
        }
        this.isLoadedFromDb = true;
      }
    } catch {}
  }

  readLocal() {
    return { records: this.memoryRecords };
  }

  writeLocal(data) {
    this.memoryRecords = data.records || [];
  }

  async record(item, userId = item?.userId || 'usr_default') {
    const key = (item.publicIdentifier || '').toLowerCase().trim();
    if (!key) return null;

    const record = {
      userId,
      publicIdentifier: key,
      profileUrl: item.profileUrl || `https://www.linkedin.com/in/${key}`,
      displayName: item.displayName || item.name || key,
      outreachType: item.type === 'company' ? 'company' : 'personal',
      messageText: item.messageText || null,
      status: item.status || 'Sent',
      statusDetails: item.statusDetails || item.statusMessage || null,
      unipileInvitationId: item.unipileInvitationId || null,
      unipileChatId: item.unipileChatId || null,
      sentAt: item.sentAt || new Date().toISOString(),
      acceptedAt: item.acceptedAt || null,
      readAt: item.readAt || null,
      updatedAt: new Date().toISOString(),
    };

    // Update in-memory records
    const existingIndex = this.memoryRecords.findIndex(
      r => r.publicIdentifier.toLowerCase() === key && (r.userId || 'usr_default') === userId
    );
    if (existingIndex >= 0) {
      this.memoryRecords[existingIndex] = { ...this.memoryRecords[existingIndex], ...record };
    } else {
      this.memoryRecords.unshift(record);
    }

    // Persist to PostgreSQL
    try {
      if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
        const uid = toUuid(userId);
        await pool.query(`
          INSERT INTO linkedin_outreach_history (
            user_id, public_identifier, profile_url, display_name, outreach_type,
            message_text, status, status_details, unipile_invitation_id,
            unipile_chat_id, sent_at, accepted_at, read_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
          ON CONFLICT (user_id, public_identifier) DO UPDATE SET
            status = EXCLUDED.status,
            status_details = EXCLUDED.status_details,
            message_text = COALESCE(EXCLUDED.message_text, linkedin_outreach_history.message_text),
            unipile_invitation_id = COALESCE(EXCLUDED.unipile_invitation_id, linkedin_outreach_history.unipile_invitation_id),
            unipile_chat_id = COALESCE(EXCLUDED.unipile_chat_id, linkedin_outreach_history.unipile_chat_id),
            accepted_at = COALESCE(EXCLUDED.accepted_at, linkedin_outreach_history.accepted_at),
            read_at = COALESCE(EXCLUDED.read_at, linkedin_outreach_history.read_at),
            updated_at = NOW()
        `, [
          uid,
          record.publicIdentifier,
          record.profileUrl,
          record.displayName,
          record.outreachType,
          record.messageText,
          record.status,
          record.statusDetails,
          record.unipileInvitationId,
          record.unipileChatId,
          record.sentAt,
          record.acceptedAt,
          record.readAt,
          record.updatedAt,
        ]);
      }
    } catch {}

    if (!this._sentCache) this._sentCache = new Set();
    this._sentCache.add(`${userId}:${key}`);

    return record;
  }

  isAlreadySent(publicIdentifier, userId = 'usr_default') {
    const key = (publicIdentifier || '').toLowerCase().trim();
    if (!key) return false;
    const cacheKey = `${userId}:${key}`;
    if (this._sentCache && (this._sentCache.has(cacheKey) || this._sentCache.has(`usr_default:${key}`) || this._sentCache.has(key))) {
      return true;
    }
    const found = this.memoryRecords.find(
      r => r.publicIdentifier.toLowerCase() === key && ((r.userId || 'usr_default') === userId || (r.userId || 'usr_default') === 'usr_default')
    );
    if (found && found.status !== 'Failed') {
      if (!this._sentCache) this._sentCache = new Set();
      this._sentCache.add(cacheKey);
      this._sentCache.add(key);
      return true;
    }
    return false;
  }

  async getRecord(publicIdentifier, userId = 'usr_default') {
    const key = (publicIdentifier || '').toLowerCase().trim();
    if (!key) return null;
    if (process.env.NODE_ENV !== 'test') {
      try {
        if (pool && typeof pool.query === 'function') {
          const uid = toUuid(userId);
          const { rows } = await pool.query(`
            SELECT
              user_id as "userId",
              public_identifier as "publicIdentifier",
              profile_url as "profileUrl",
              display_name as "displayName",
              outreach_type as "outreachType",
              message_text as "messageText",
              status,
              status_details as "statusDetails",
              unipile_invitation_id as "unipileInvitationId",
              unipile_chat_id as "unipileChatId",
              sent_at as "sentAt",
              accepted_at as "acceptedAt",
              read_at as "readAt",
              updated_at as "updatedAt"
            FROM linkedin_outreach_history
            WHERE user_id = $1
              AND LOWER(public_identifier) = $2
            LIMIT 1
          `, [uid, key]);
          if (rows && rows[0]) return rows[0];
        }
      } catch {}
    }
    const local = this.readLocal();
    return local.records.find(
      r => r.publicIdentifier.toLowerCase() === key && (r.userId || 'usr_default') === userId
    ) || null;
  }

  async list(filters = {}, userId = 'usr_default') {
    if (process.env.NODE_ENV !== 'test') {
      try {
        if (pool && typeof pool.query === 'function') {
          const uid = toUuid(userId);
          const { rows } = await pool.query(`
          SELECT
            user_id as "userId",
            public_identifier as "publicIdentifier",
            profile_url as "profileUrl",
            display_name as "displayName",
            outreach_type as "outreachType",
            message_text as "messageText",
            status,
            status_details as "statusDetails",
            unipile_invitation_id as "unipileInvitationId",
            unipile_chat_id as "unipileChatId",
            sent_at as "sentAt",
            accepted_at as "acceptedAt",
            read_at as "readAt",
            updated_at as "updatedAt"
          FROM linkedin_outreach_history
          WHERE user_id = $1
          ORDER BY sent_at DESC
        `, [uid]);
          if (rows && rows.length >= 0) {
            return this.applyFilters(rows, filters);
          }
        }
      } catch {}
    }

    const local = this.readLocal();
    const userRecords = local.records.filter(r => (r.userId || 'usr_default') === userId);
    return this.applyFilters(userRecords, filters);
  }

  applyFilters(records, { search, type, status } = {}) {
    let result = [...records];
    if (search) {
      const q = search.toLowerCase().trim();
      result = result.filter(r =>
        (r.displayName && r.displayName.toLowerCase().includes(q)) ||
        (r.publicIdentifier && r.publicIdentifier.toLowerCase().includes(q)) ||
        (r.profileUrl && r.profileUrl.toLowerCase().includes(q))
      );
    }
    if (type && type !== 'all') {
      result = result.filter(r => r.outreachType === type);
    }
    if (status && status !== 'all') {
      result = result.filter(r => (r.status || '').toLowerCase() === status.toLowerCase());
    }
    return result;
  }

  async getStats(userId = 'usr_default') {
    const records = await this.list({}, userId);
    const stats = {
      total: records.length,
      personal: 0,
      company: 0,
      pending: 0,
      accepted: 0,
      read: 0,
      sent: 0,
      failed: 0,
    };

    records.forEach(r => {
      if (r.outreachType === 'company') stats.company++;
      else stats.personal++;

      const s = (r.status || '').toLowerCase();
      if (s.includes('pending')) stats.pending++;
      else if (s.includes('accept') && !s.includes('pending')) stats.accepted++;
      else if (s.includes('read') || s.includes('seen')) stats.read++;
      else if (s.includes('fail') || s.includes('disable')) stats.failed++;
      else stats.sent++;
    });

    return stats;
  }
}

module.exports = OutreachHistoryStore;
