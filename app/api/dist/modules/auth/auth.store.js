import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DEFAULT_UUID, getPool, toUuid } from '../../config/db.js';
import { env } from '../../config/env.js';
export class AuthStore {
    usersFile;
    sessionsFile;
    memUsers = [];
    memSessions = [];
    memVerifications = [];
    constructor(options = {}) {
        this.usersFile = options.usersFile ?? process.env.USERS_FILE ?? null;
        this.sessionsFile = options.sessionsFile ?? process.env.SESSIONS_FILE ?? null;
        this.initDefaultUser();
    }
    hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
        const hash = crypto.scryptSync(password, salt, 64).toString('hex');
        return `${salt}:${hash}`;
    }
    verifyPassword(password, storedHash) {
        if (!storedHash || !storedHash.includes(':'))
            return false;
        const [salt, originalHash] = storedHash.split(':');
        const hash = crypto.scryptSync(password, salt, 64).toString('hex');
        return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(originalHash, 'hex'));
    }
    readLocalUsers() {
        if (this.memUsers.length > 0)
            return { users: this.memUsers };
        if (this.usersFile && fs.existsSync(this.usersFile)) {
            try {
                const data = JSON.parse(fs.readFileSync(this.usersFile, 'utf8'));
                this.memUsers = Array.isArray(data.users) ? data.users : [];
                return { users: this.memUsers };
            }
            catch {
                // Ignore parse error
            }
        }
        return { users: this.memUsers };
    }
    writeLocalUsers(data) {
        this.memUsers = data.users || [];
        if (this.usersFile && env.NODE_ENV === 'test') {
            try {
                fs.mkdirSync(path.dirname(this.usersFile), { recursive: true });
                const tmp = `${this.usersFile}.${process.pid}.tmp`;
                fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
                fs.renameSync(tmp, this.usersFile);
            }
            catch {
                // Ignore fs errors in test cleanup races
            }
        }
    }
    readLocalSessions() {
        if (this.memSessions.length > 0)
            return { sessions: this.memSessions };
        if (this.sessionsFile && fs.existsSync(this.sessionsFile)) {
            try {
                const data = JSON.parse(fs.readFileSync(this.sessionsFile, 'utf8'));
                this.memSessions = Array.isArray(data.sessions) ? data.sessions : [];
                return { sessions: this.memSessions };
            }
            catch {
                // Ignore parse error
            }
        }
        return { sessions: this.memSessions };
    }
    writeLocalSessions(data) {
        this.memSessions = data.sessions || [];
        if (this.sessionsFile && env.NODE_ENV === 'test') {
            try {
                fs.mkdirSync(path.dirname(this.sessionsFile), { recursive: true });
                const tmp = `${this.sessionsFile}.${process.pid}.tmp`;
                fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
                fs.renameSync(tmp, this.sessionsFile);
            }
            catch {
                // Ignore fs errors
            }
        }
    }
    initDefaultUser() {
        const local = this.readLocalUsers();
        if (!local.users.some((u) => u.email.toLowerCase() === 'jigar.shah@mettlebyte.com')) {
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
    resetMemory() {
        this.memUsers = [];
        this.memSessions = [];
        this.memVerifications = [];
        this.initDefaultUser();
    }
    async findByEmail(email) {
        const normalized = (email || '').toLowerCase().trim();
        if (!normalized)
            return null;
        const pool = getPool();
        if (pool) {
            try {
                const res = await pool.query('SELECT * FROM fn_auth_find_user_by_email($1)', [normalized]);
                if (res.rows[0]) {
                    const r = res.rows[0];
                    return {
                        id: String(r.id),
                        name: r.name,
                        email: r.email,
                        passwordHash: r.password_hash,
                        onboardingSeenAt: r.onboarding_seen_at ? new Date(r.onboarding_seen_at).toISOString() : null,
                        onboardingDismissedAt: r.onboarding_dismissed_at ? new Date(r.onboarding_dismissed_at).toISOString() : null,
                        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
                    };
                }
            }
            catch {
                // Fall back to memory
            }
        }
        const local = this.readLocalUsers();
        return local.users.find((u) => u.email.toLowerCase() === normalized) || null;
    }
    async findById(id) {
        if (!id)
            return null;
        const pool = getPool();
        if (pool) {
            try {
                const uuid = toUuid(id);
                const res = await pool.query('SELECT * FROM fn_auth_find_user_by_id($1)', [uuid]);
                if (res.rows[0]) {
                    const r = res.rows[0];
                    return {
                        id: String(r.id),
                        name: r.name,
                        email: r.email,
                        passwordHash: r.password_hash,
                        onboardingSeenAt: r.onboarding_seen_at ? new Date(r.onboarding_seen_at).toISOString() : null,
                        onboardingDismissedAt: r.onboarding_dismissed_at ? new Date(r.onboarding_dismissed_at).toISOString() : null,
                        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
                    };
                }
            }
            catch {
                // Fall back to memory
            }
        }
        const local = this.readLocalUsers();
        return local.users.find((u) => String(u.id) === String(id)) || null;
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
        const pool = getPool();
        if (pool) {
            try {
                const res = await pool.query('SELECT * FROM fn_auth_create_user($1, $2, $3, $4, $5)', [id, cleanName, normalizedEmail, passwordHash, now]);
                if (res.rows[0]) {
                    user.id = String(res.rows[0].id);
                }
            }
            catch {
                // Ignore if mock/no-table
            }
        }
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
        if (!userId)
            return null;
        const now = new Date().toISOString();
        const local = this.readLocalUsers();
        const memUser = local.users.find((u) => String(u.id) === String(userId));
        if (memUser && !memUser.onboardingSeenAt) {
            memUser.onboardingSeenAt = now;
            this.writeLocalUsers(local);
        }
        const pool = getPool();
        if (pool) {
            try {
                const uuid = toUuid(userId);
                const res = await pool.query('SELECT * FROM fn_auth_mark_onboarding_seen($1, $2)', [uuid, now]);
                if (res.rows[0]) {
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
            catch {
                // Fall back
            }
        }
        return memUser
            ? {
                id: memUser.id,
                name: memUser.name,
                email: memUser.email,
                onboardingSeenAt: memUser.onboardingSeenAt || now,
                onboardingDismissedAt: memUser.onboardingDismissedAt || null,
            }
            : { id: userId, name: '', email: '', onboardingSeenAt: now, onboardingDismissedAt: null };
    }
    async markOnboardingDismissed(userId) {
        if (!userId)
            return null;
        const now = new Date().toISOString();
        const local = this.readLocalUsers();
        const memUser = local.users.find((u) => String(u.id) === String(userId));
        if (memUser) {
            memUser.onboardingSeenAt = memUser.onboardingSeenAt || now;
            memUser.onboardingDismissedAt = now;
            this.writeLocalUsers(local);
        }
        const pool = getPool();
        if (pool) {
            try {
                const uuid = toUuid(userId);
                const res = await pool.query('SELECT * FROM fn_auth_mark_onboarding_dismissed($1, $2)', [uuid, now]);
                if (res.rows[0]) {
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
            catch {
                // Fall back
            }
        }
        return memUser
            ? {
                id: memUser.id,
                name: memUser.name,
                email: memUser.email,
                onboardingSeenAt: memUser.onboardingSeenAt,
                onboardingDismissedAt: memUser.onboardingDismissedAt,
            }
            : { id: userId, name: '', email: '', onboardingSeenAt: now, onboardingDismissedAt: now };
    }
    async createSession(userId) {
        const token = crypto.randomBytes(32).toString('hex');
        const sessionId = crypto.randomUUID();
        const now = Date.now();
        const expiresAt = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
        const userUuid = toUuid(userId);
        const session = {
            id: sessionId,
            token,
            userId: userUuid,
            expiresAt,
            createdAt: new Date(now).toISOString(),
        };
        const local = this.readLocalSessions();
        local.sessions = local.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
        local.sessions.push(session);
        this.writeLocalSessions(local);
        const pool = getPool();
        if (pool) {
            try {
                await pool.query('SELECT fn_auth_create_session($1, $2, $3, $4, $5)', [sessionId, token, userUuid, expiresAt, session.createdAt]);
            }
            catch {
                // Fall back
            }
        }
        return session;
    }
    async validateSession(token) {
        if (!token || typeof token !== 'string')
            return null;
        const now = Date.now();
        const pool = getPool();
        if (pool) {
            try {
                const res = await pool.query('SELECT * FROM fn_auth_validate_session($1)', [token]);
                if (res.rows[0]) {
                    const u = res.rows[0];
                    return {
                        id: String(u.id),
                        name: u.name,
                        email: u.email,
                        onboardingSeenAt: u.onboarding_seen_at ? new Date(u.onboarding_seen_at).toISOString() : null,
                        onboardingDismissedAt: u.onboarding_dismissed_at ? new Date(u.onboarding_dismissed_at).toISOString() : null,
                        sessionToken: token,
                    };
                }
            }
            catch {
                // Fall back
            }
        }
        const local = this.readLocalSessions();
        const match = local.sessions.find((s) => s.token === token && new Date(s.expiresAt).getTime() > now);
        if (!match)
            return null;
        const user = await this.findById(match.userId);
        if (!user)
            return null;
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
        if (!token)
            return;
        const local = this.readLocalSessions();
        local.sessions = local.sessions.filter((s) => s.token !== token);
        this.writeLocalSessions(local);
        const pool = getPool();
        if (pool) {
            try {
                await pool.query('SELECT fn_auth_delete_session($1)', [token]);
            }
            catch {
                // Ignore
            }
        }
    }
    async destroyAllSessionsForUser(userId) {
        const uuid = toUuid(userId);
        const local = this.readLocalSessions();
        local.sessions = local.sessions.filter((s) => s.userId !== uuid);
        this.writeLocalSessions(local);
        const pool = getPool();
        if (pool) {
            try {
                await pool.query('SELECT fn_auth_delete_user_sessions($1)', [uuid]);
            }
            catch {
                // Ignore
            }
        }
    }
    async updatePassword(userId, newPassword) {
        const newHash = this.hashPassword(newPassword);
        const uuid = toUuid(userId);
        const pool = getPool();
        if (pool) {
            await pool.query('SELECT fn_auth_update_password($1, $2)', [uuid, newHash]);
        }
        const local = this.readLocalUsers();
        const user = local.users.find((u) => String(u.id) === String(userId));
        if (user) {
            user.passwordHash = newHash;
            this.writeLocalUsers(local);
        }
    }
    async saveResetToken(email, token, expiresAt) {
        const identifier = email.toLowerCase();
        const pool = getPool();
        if (pool) {
            await pool.query('SELECT fn_auth_save_reset_token($1, $2, $3)', [identifier, token, expiresAt]);
            return;
        }
        this.memVerifications = this.memVerifications.filter((v) => v.identifier !== identifier);
        this.memVerifications.push({ identifier, value: token, expiresAt });
    }
    async consumeResetToken(token) {
        const pool = getPool();
        if (pool) {
            const result = await pool.query('SELECT fn_auth_consume_reset_token($1) AS identifier', [token]);
            return result.rows[0]?.identifier ? String(result.rows[0].identifier) : null;
        }
        const now = Date.now();
        const match = this.memVerifications.find((v) => v.value === token && new Date(v.expiresAt).getTime() > now);
        if (!match)
            return null;
        this.memVerifications = this.memVerifications.filter((v) => v.value !== token);
        return match.identifier;
    }
}
