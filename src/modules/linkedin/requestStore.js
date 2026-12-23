const crypto = require('crypto');
const { pool, toUuid } = require('../../config/db');

class RequestStore {
  constructor(filePath = null) {
    this.filePath = filePath;
    this.memoryRequests = [];
    this.lastAttemptAt = null;
    this.isLoadedFromDb = false;
    this.loadFromDb();
  }

  async loadFromDb() {
    if (this.isLoadedFromDb) return;
    if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
      try {
        const { rows } = await pool.query(`
          SELECT id, user_id, public_identifier, profile_url, type, company_id, company_name,
                 status, status_message, sheet_info, error, created_at, sent_at
          FROM linkedin_queue
          ORDER BY created_at ASC
        `);
        this.memoryRequests = rows.map(r => ({
          id: String(r.id),
          userId: String(r.user_id),
          type: r.type || 'personal',
          publicIdentifier: r.public_identifier,
          profileUrl: r.profile_url,
          companyId: r.company_id,
          companyName: r.company_name,
          status: r.status || 'Pending',
          statusMessage: r.status_message,
          sheetInfo: r.sheet_info ? (typeof r.sheet_info === 'string' ? JSON.parse(r.sheet_info) : r.sheet_info) : null,
          error: r.error,
          createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
          sentAt: r.sent_at ? new Date(r.sent_at).toISOString() : null,
        }));
        this.isLoadedFromDb = true;
      } catch {}
    }
  }

  read() {
    return { requests: this.memoryRequests, lastAttemptAt: this.lastAttemptAt };
  }

  write(data) {
    this.memoryRequests = data.requests || [];
    this.lastAttemptAt = data.lastAttemptAt || this.lastAttemptAt;
  }

  list(userId = 'usr_default') {
    const filtered = this.memoryRequests.filter(r => (r.userId || 'usr_default') === userId);
    return { requests: filtered, lastAttemptAt: this.lastAttemptAt || null };
  }

  addProfiles(profiles, now = new Date().toISOString(), userId = 'usr_default') {
    const userRequests = this.memoryRequests.filter(r => (r.userId || 'usr_default') === userId);
    const existing = new Set(userRequests.map(request => (request.publicIdentifier || '').toLowerCase()));
    const added = [];
    let skipped = 0;

    profiles.forEach(profile => {
      const key = (profile.publicIdentifier || '').toLowerCase();
      if (!key) return;
      if (existing.has(key)) {
        skipped++;
        return;
      }
      const request = {
        id: crypto.randomUUID(),
        userId,
        type: profile.type || 'personal',
        publicIdentifier: profile.publicIdentifier,
        profileUrl: profile.profileUrl,
        companyId: profile.companyId || null,
        companyName: profile.companyName || null,
        status: profile.status || 'Pending',
        statusMessage: profile.statusMessage || null,
        sheetInfo: profile.sheetInfo || null,
        createdAt: now,
        sentAt: null,
        error: profile.error || null,
      };
      this.memoryRequests.push(request);
      added.push(request);
      existing.add(key);
    });

    if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
      for (const req of added) {
        pool.query(`
          INSERT INTO linkedin_queue (id, user_id, public_identifier, profile_url, type, company_id, company_name, status, status_message, sheet_info, error, created_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
          ON CONFLICT (id) DO NOTHING
        `, [
          toUuid(req.id),
          toUuid(req.userId || userId),
          req.publicIdentifier,
          req.profileUrl,
          req.type,
          req.companyId,
          req.companyName,
          req.status,
          req.statusMessage,
          req.sheetInfo ? JSON.stringify(req.sheetInfo) : null,
          req.error,
          req.createdAt,
        ]).catch(() => {});
      }
    }

    return { added, skipped };
  }

  recordAttempt(attemptAt) {
    this.lastAttemptAt = attemptAt;
  }

  clear(userId = 'usr_default') {
    this.memoryRequests = this.memoryRequests.filter(r => (r.userId || 'usr_default') !== userId);

    if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
      pool.query('DELETE FROM linkedin_queue WHERE user_id = $1', [toUuid(userId)]).catch(() => {});
    }

    return { requests: [], lastAttemptAt: null };
  }

  updateRequest(id, updates) {
    const index = this.memoryRequests.findIndex(request => request.id === id);
    if (index === -1) return null;
    this.memoryRequests[index] = { ...this.memoryRequests[index], ...updates };

    if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
      pool.query(`
        UPDATE linkedin_queue
        SET status = COALESCE($2, status),
            status_message = COALESCE($3, status_message),
            sent_at = COALESCE($4, sent_at),
            error = COALESCE($5, error)
        WHERE id = $1
      `, [
        toUuid(id),
        updates.status || null,
        updates.statusMessage || null,
        updates.sentAt || null,
        updates.error || null,
      ]).catch(() => {});
    }

    return this.memoryRequests[index];
  }
}

module.exports = RequestStore;
