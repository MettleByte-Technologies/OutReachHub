/**
 * Auth Repository
 * Encapsulates direct database queries for users and user_sessions.
 */

const { pool, toUuid, DEFAULT_UUID } = require('../../config/db');

class AuthRepository {
  async findUserByEmail(email) {
    if (!pool || typeof pool.query !== 'function') return null;
    const { rows } = await pool.query(
      'SELECT id, name, email, password_hash FROM users WHERE LOWER(email) = LOWER($1)',
      [email]
    );
    if (!rows[0]) return null;
    return {
      id: String(rows[0].id),
      name: rows[0].name,
      email: rows[0].email,
      passwordHash: rows[0].password_hash,
    };
  }

  async findUserById(id) {
    if (!pool || typeof pool.query !== 'function') return null;
    const userUuid = toUuid(id);
    const { rows } = await pool.query(
      'SELECT id, name, email, password_hash FROM users WHERE id = $1',
      [userUuid]
    );
    if (!rows[0]) return null;
    return {
      id: String(rows[0].id),
      name: rows[0].name,
      email: rows[0].email,
      passwordHash: rows[0].password_hash,
    };
  }

  async createUser({ name, email, passwordHash }) {
    if (!pool || typeof pool.query !== 'function') return null;
    const { rows } = await pool.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
      [name || email.split('@')[0], email, passwordHash]
    );
    return {
      id: String(rows[0].id),
      name: rows[0].name,
      email: rows[0].email,
    };
  }

  async createSession(token, userId, expiresAt) {
    if (!pool || typeof pool.query !== 'function') return;
    const userUuid = toUuid(userId);
    await pool.query(
      'INSERT INTO user_sessions (token, user_id, expires_at) VALUES ($1, $2, $3)',
      [token, userUuid, expiresAt]
    );
  }

  async findSessionWithUser(token) {
    if (!pool || typeof pool.query !== 'function') return null;
    const { rows } = await pool.query(
      `SELECT s.token, s.user_id, s.expires_at, u.name, u.email
       FROM user_sessions s
       JOIN users u ON s.user_id = u.id
       WHERE s.token = $1 AND s.expires_at > NOW()`,
      [token]
    );
    if (!rows[0]) return null;
    return {
      token: rows[0].token,
      userId: String(rows[0].user_id),
      expiresAt: rows[0].expires_at,
      user: {
        id: String(rows[0].user_id),
        name: rows[0].name,
        email: rows[0].email,
      },
    };
  }

  async deleteSession(token) {
    if (!pool || typeof pool.query !== 'function') return;
    await pool.query('DELETE FROM user_sessions WHERE token = $1', [token]);
  }
}

module.exports = new AuthRepository();
