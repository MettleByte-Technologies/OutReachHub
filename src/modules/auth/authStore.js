const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pool, toUuid, DEFAULT_UUID } = require('../../config/db');

class AuthStore {
  constructor({
    usersFile = null,
    sessionsFile = null,
  } = {}) {
    this.usersFile = usersFile;
    this.sessionsFile = sessionsFile;
    this._memUsers = [];
    this._memSessions = [];
    this.initDefaultUser();
  }

  hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${hash}`;
  }

  verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.includes(':')) return false;
    const [salt, originalHash] = storedHash.split(':');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(originalHash, 'hex'));
  }

  readLocalUsers() {
    if (this._memUsers && this._memUsers.length) return { users: this._memUsers };
    if (this.usersFile && fs.existsSync(this.usersFile)) {
      try {
        const data = JSON.parse(fs.readFileSync(this.usersFile, 'utf8'));
        this._memUsers = Array.isArray(data.users) ? data.users : [];
        return { users: this._memUsers };
      } catch {}
    }
    return { users: this._memUsers || [] };
  }

  writeLocalUsers(data) {
    this._memUsers = data.users || [];
    if (this.usersFile && process.env.NODE_ENV === 'test') {
      try {
        fs.mkdirSync(path.dirname(this.usersFile), { recursive: true });
        const tmp = `${this.usersFile}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tmp, this.usersFile);
      } catch {}
    }
  }

  readLocalSessions() {
    if (this._memSessions && this._memSessions.length) return { sessions: this._memSessions };
    if (this.sessionsFile && fs.existsSync(this.sessionsFile)) {
      try {
        const data = JSON.parse(fs.readFileSync(this.sessionsFile, 'utf8'));
        this._memSessions = Array.isArray(data.sessions) ? data.sessions : [];
        return { sessions: this._memSessions };
      } catch {}
    }
    return { sessions: this._memSessions || [] };
  }

  writeLocalSessions(data) {
    this._memSessions = data.sessions || [];
    if (this.sessionsFile && process.env.NODE_ENV === 'test') {
      try {
        fs.mkdirSync(path.dirname(this.sessionsFile), { recursive: true });
        const tmp = `${this.sessionsFile}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tmp, this.sessionsFile);
      } catch {}
    }
  }

  initDefaultUser() {
    const local = this.readLocalUsers();
    if (!local.users.some(u => u.email.toLowerCase() === 'jigar.shah@mettlebyte.com')) {
      local.users.push({
        id: DEFAULT_UUID,
        name: 'Jigar Shah',
        email: 'jigar.shah@mettlebyte.com',
        passwordHash: this.hashPassword('password123'),
        onboardingSeenAt: null,
        onboardingDismissedAt: null,
        createdAt: new Date().toISOString(),
      });
      this.writeLocalUsers(local);
    }
  }

  async findByEmail(email) {
    const normalized = (email || '').toLowerCase().trim();
    if (!normalized) return null;

    try {
      if (pool && typeof pool.query === 'function') {
        const res = await pool.query('SELECT * FROM users WHERE LOWER(email) = $1 LIMIT 1', [normalized]);
        if (res.rows && res.rows[0]) {
          const r = res.rows[0];
          return {
            id: String(r.id),
            name: r.name,
            email: r.email,
            passwordHash: r.password_hash,
            onboardingSeenAt: r.onboarding_seen_at ? new Date(r.onboarding_seen_at).toISOString() : null,
            onboardingDismissedAt: r.onboarding_dismissed_at ? new Date(r.onboarding_dismissed_at).toISOString() : null,
            createdAt: r.created_at,
          };
        }
      }
    } catch {}

    const local = this.readLocalUsers();
    return local.users.find(u => u.email.toLowerCase() === normalized) || null;
  }

  async findById(id) {
    if (!id) return null;
    try {
      if (pool && typeof pool.query === 'function') {
        const uuid = toUuid(id);
        const res = await pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [uuid]);
        if (res.rows && res.rows[0]) {
          const r = res.rows[0];
          return {
            id: String(r.id),
            name: r.name,
            email: r.email,
            passwordHash: r.password_hash,
            onboardingSeenAt: r.onboarding_seen_at ? new Date(r.onboarding_seen_at).toISOString() : null,
            onboardingDismissedAt: r.onboarding_dismissed_at ? new Date(r.onboarding_dismissed_at).toISOString() : null,
            createdAt: r.created_at,
          };
        }
      }
    } catch {}

    const local = this.readLocalUsers();
    return local.users.find(u => String(u.id) === String(id)) || null;
  }

  async createUser({ name, email, password }) {
    const normalizedEmail = (email || '').toLowerCase().trim();
    const cleanName = (name || '').trim() || normalizedEmail.split('@')[0];
    const passwordHash = this.hashPassword(password);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const user = {
      id,
      name: cleanName,
      email: normalizedEmail,
      passwordHash,
      onboardingSeenAt: null,
      onboardingDismissedAt: null,
      createdAt: now,
    };

    const local = this.readLocalUsers();
    local.users.push(user);
    this.writeLocalUsers(local);

    try {
      if (pool && typeof pool.query === 'function') {
        const res = await pool.query(
          'INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $5) RETURNING *',
          [id, cleanName, normalizedEmail, passwordHash, now]
        );
        if (res.rows && res.rows[0]) {
          user.id = String(res.rows[0].id);
        }
        const accountTableId = crypto.randomUUID();
        await pool.query(
          'INSERT INTO accounts (id, user_id, provider_id, account_id, password_hash, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $6) ON CONFLICT (provider_id, account_id) DO NOTHING',
          [accountTableId, user.id, 'credential', normalizedEmail, passwordHash, now]
        );
      }
    } catch {}

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      onboardingSeenAt: null,
      onboardingDismissedAt: null,
      createdAt: user.createdAt,
    };
  }

  async markOnboardingSeen(userId) {
    if (!userId) return null;
    const now = new Date().toISOString();

    const local = this.readLocalUsers();
    const memUser = local.users.find(u => String(u.id) === String(userId));
    if (memUser && !memUser.onboardingSeenAt) {
      memUser.onboardingSeenAt = now;
      this.writeLocalUsers(local);
    }

    try {
      if (pool && typeof pool.query === 'function') {
        const uuid = toUuid(userId);
        const res = await pool.query(
          `UPDATE users
           SET onboarding_seen_at = COALESCE(onboarding_seen_at, $2),
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [uuid, now]
        );
        if (res.rows && res.rows[0]) {
          const r = res.rows[0];
          return {
            id: String(r.id),
            name: r.name,
            email: r.email,
            onboardingSeenAt: r.onboarding_seen_at ? new Date(r.onboarding_seen_at).toISOString() : now,
            onboardingDismissedAt: r.onboarding_dismissed_at ? new Date(r.onboarding_dismissed_at).toISOString() : null,
          };
        }
      }
    } catch {}

    return memUser
      ? {
          id: memUser.id,
          name: memUser.name,
          email: memUser.email,
          onboardingSeenAt: memUser.onboardingSeenAt || now,
          onboardingDismissedAt: memUser.onboardingDismissedAt || null,
        }
      : { id: userId, onboardingSeenAt: now, onboardingDismissedAt: null };
  }

  async markOnboardingDismissed(userId) {
    if (!userId) return null;
    const now = new Date().toISOString();

    const local = this.readLocalUsers();
    const memUser = local.users.find(u => String(u.id) === String(userId));
    if (memUser) {
      memUser.onboardingSeenAt = memUser.onboardingSeenAt || now;
      memUser.onboardingDismissedAt = now;
      this.writeLocalUsers(local);
    }

    try {
      if (pool && typeof pool.query === 'function') {
        const uuid = toUuid(userId);
        const res = await pool.query(
          `UPDATE users
           SET onboarding_seen_at = COALESCE(onboarding_seen_at, $2),
               onboarding_dismissed_at = $2,
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [uuid, now]
        );
        if (res.rows && res.rows[0]) {
          const r = res.rows[0];
          return {
            id: String(r.id),
            name: r.name,
            email: r.email,
            onboardingSeenAt: r.onboarding_seen_at ? new Date(r.onboarding_seen_at).toISOString() : now,
            onboardingDismissedAt: r.onboarding_dismissed_at ? new Date(r.onboarding_dismissed_at).toISOString() : now,
          };
        }
      }
    } catch {}

    return memUser
      ? {
          id: memUser.id,
          name: memUser.name,
          email: memUser.email,
          onboardingSeenAt: memUser.onboardingSeenAt,
          onboardingDismissedAt: memUser.onboardingDismissedAt,
        }
      : { id: userId, onboardingSeenAt: now, onboardingDismissedAt: now };
  }

  // ── Session Management ──
  async createSession(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    const sessionId = crypto.randomUUID();
    const now = Date.now();
    const expiresAt = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 days
    const userUuid = toUuid(userId);

    const session = {
      id: sessionId,
      token,
      userId: userUuid,
      expiresAt,
      createdAt: new Date(now).toISOString(),
    };

    // Save to local JSON
    const local = this.readLocalSessions();
    // Clean up expired sessions while we are here
    local.sessions = local.sessions.filter(s => new Date(s.expiresAt).getTime() > now);
    local.sessions.push(session);
    this.writeLocalSessions(local);

    // Save to PostgreSQL
    try {
      if (pool && typeof pool.query === 'function') {
        await pool.query(
          'INSERT INTO user_sessions (id, token, user_id, expires_at, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $5)',
          [sessionId, token, userUuid, expiresAt, session.createdAt]
        );
      }
    } catch {}

    return session;
  }

  async validateSession(token) {
    if (!token || typeof token !== 'string') return null;
    const now = Date.now();

    // Try PostgreSQL
    try {
      if (pool && typeof pool.query === 'function') {
        const res = await pool.query(
          'SELECT * FROM user_sessions WHERE token = $1 AND expires_at > NOW() LIMIT 1',
          [token]
        );
        if (res.rows && res.rows[0]) {
          const user = await this.findById(res.rows[0].user_id);
          if (user) {
            return {
              id: user.id,
              name: user.name,
              email: user.email,
              onboardingSeenAt: user.onboardingSeenAt || null,
              onboardingDismissedAt: user.onboardingDismissedAt || null,
              sessionToken: token,
            };
          }
        }
      }
    } catch {}

    // Fallback to local JSON
    const local = this.readLocalSessions();
    const match = local.sessions.find(s => s.token === token && new Date(s.expiresAt).getTime() > now);
    if (!match) return null;

    const user = await this.findById(match.userId);
    if (!user) return null;

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      onboardingSeenAt: user.onboardingSeenAt || null,
      onboardingDismissedAt: user.onboardingDismissedAt || null,
      sessionToken: token,
    };
  }

  async destroySession(token) {
    if (!token) return;

    // Remove from local JSON
    const local = this.readLocalSessions();
    local.sessions = local.sessions.filter(s => s.token !== token);
    this.writeLocalSessions(local);

    // Remove from PostgreSQL
    try {
      if (pool && typeof pool.query === 'function') {
        await pool.query('DELETE FROM user_sessions WHERE token = $1', [token]);
      }
    } catch {}
  }

  async updatePassword(userId, newPassword) {
    const newHash = this.hashPassword(newPassword);
    const uuid = toUuid(userId);

    // Update PostgreSQL
    try {
      if (pool && typeof pool.query === 'function') {
        await pool.query(
          'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
          [newHash, uuid]
        );
        // Also update accounts table
        await pool.query(
          'UPDATE accounts SET password_hash = $1, updated_at = NOW() WHERE user_id = $2',
          [newHash, uuid]
        );
      }
    } catch (err) {
      throw new Error('Failed to update password: ' + err.message);
    }

    // Update local fallback
    const local = this.readLocalUsers();
    const user = local.users.find(u => String(u.id) === String(userId));
    if (user) {
      user.passwordHash = newHash;
      this.writeLocalUsers(local);
    }
  }
}

module.exports = AuthStore;
