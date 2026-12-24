import crypto from 'crypto';
import { getPool, toUuid } from '../../config/db.js';
export class LinkedInRepository {
    mockSheets = new Map();
    mockAccounts = new Map();
    mockAutomationState = new Map();
    async getUserSheet(userId) {
        const uid = toUuid(userId);
        const pool = getPool();
        if (!pool) {
            return this.mockSheets.get(uid) || this.mockSheets.get(userId) || null;
        }
        const { rows } = await pool.query('SELECT * FROM fn_linkedin_get_user_sheet($1)', [uid]);
        return rows[0] || null;
    }
    async saveUserSheet(userId, params) {
        const uid = toUuid(userId);
        const pool = getPool();
        if (!pool) {
            const record = {
                filename: params.filename,
                content_type: params.contentType,
                is_csv: Boolean(params.isCsv),
                buffer: params.buffer,
            };
            this.mockSheets.set(uid, record);
            return record;
        }
        const { rows } = await pool.query('SELECT * FROM fn_linkedin_save_user_sheet($1, $2, $3, $4, $5)', [uid, params.filename, params.contentType, Boolean(params.isCsv), params.buffer]);
        return rows[0] || null;
    }
    async deleteUserSheet(userId) {
        const uid = toUuid(userId);
        const pool = getPool();
        if (!pool) {
            this.mockSheets.delete(uid);
            return;
        }
        await pool.query('SELECT fn_linkedin_delete_user_sheet($1)', [uid]);
    }
    async getAutomationState(userId) {
        const uid = toUuid(userId);
        const pool = getPool();
        if (!pool) {
            return this.mockAutomationState.get(uid) || null;
        }
        const { rows } = await pool.query('SELECT * FROM fn_linkedin_get_automation_state($1)', [uid]);
        return rows[0] || null;
    }
    async saveAutomationState(userId, state) {
        const uid = toUuid(userId);
        const pool = getPool();
        if (!pool) {
            const row = {
                is_running: Boolean(state.isRunning),
                daily_limit: state.dailyLimit || 20,
                sent_today: state.sentToday || 0,
                delay_min_sec: state.delayMinSec || 60,
                delay_max_sec: state.delayMaxSec || 180,
                last_sent_at: state.lastSentAt || null,
            };
            this.mockAutomationState.set(uid, row);
            return row;
        }
        const { rows } = await pool.query('SELECT * FROM fn_linkedin_save_automation_state($1, $2, $3, $4, $5, $6, $7)', [
            uid,
            Boolean(state.isRunning),
            state.dailyLimit || 20,
            state.sentToday || 0,
            state.delayMinSec || 60,
            state.delayMaxSec || 180,
            state.lastSentAt || null,
        ]);
        return rows[0] || null;
    }
    async getUserAccount(userId) {
        const uid = toUuid(userId);
        const pool = getPool();
        if (!pool) {
            return this.mockAccounts.get(uid) || this.mockAccounts.get(userId) || null;
        }
        const { rows } = await pool.query('SELECT * FROM fn_linkedin_get_user_account($1)', [uid]);
        return rows[0] || null;
    }
    async saveUserAccount(userId, params) {
        const uid = toUuid(userId);
        const pool = getPool();
        if (!pool) {
            const existing = this.mockAccounts.get(uid);
            const record = {
                account_id: params.accountId !== undefined ? params.accountId : (existing?.account_id ?? null),
                api_key: params.apiKey !== undefined ? params.apiKey : (existing?.api_key ?? null),
                base_url: params.baseUrl !== undefined ? params.baseUrl : (existing?.base_url ?? null),
                provider: params.provider || 'LINKEDIN',
                status: params.status || 'CONNECTED',
                account_name: params.accountName !== undefined ? params.accountName : (existing?.account_name ?? null),
                updated_at: new Date().toISOString(),
            };
            this.mockAccounts.set(uid, record);
            return record;
        }
        const { rows } = await pool.query('SELECT * FROM fn_linkedin_save_user_account($1, $2, $3, $4, $5, $6, $7)', [
            uid,
            params.accountId ?? null,
            params.apiKey ?? null,
            params.baseUrl ?? null,
            params.provider || 'LINKEDIN',
            params.status || 'CONNECTED',
            params.accountName ?? null,
        ]);
        return rows[0] || null;
    }
    async deleteUserAccount(userId) {
        const uid = toUuid(userId);
        const pool = getPool();
        if (!pool) {
            this.mockAccounts.delete(uid);
            return true;
        }
        const { rows } = await pool.query('SELECT fn_linkedin_delete_user_account($1) AS deleted', [uid]);
        return Boolean(rows[0]?.deleted);
    }
    async getSentTodayCount(userId) {
        const pool = getPool();
        if (!pool)
            return 0;
        const uid = toUuid(userId);
        const { rows } = await pool.query('SELECT fn_linkedin_get_sent_today_count($1) AS cnt', [uid]);
        return rows[0]?.cnt || 0;
    }
}
export class RequestStore {
    memoryRequests = [];
    lastAttemptAt = null;
    hydratedUsers = new Set();
    async loadFromDb(userId = 'usr_default') {
        const pool = getPool();
        if (!pool)
            return;
        const uid = toUuid(userId);
        if (this.hydratedUsers.has(uid))
            return;
        try {
            const { rows } = await pool.query('SELECT * FROM fn_linkedin_list_queue($1)', [uid]);
            this.memoryRequests = [
                ...this.memoryRequests.filter((r) => toUuid(r.userId || 'usr_default') !== uid),
                ...rows.map((r) => ({ ...r, userId })),
            ];
            this.hydratedUsers.add(uid);
        }
        catch {
            // Ignore hydration errors on startup
        }
    }
    list(userId = 'usr_default') {
        const filtered = this.memoryRequests.filter((r) => (r.userId || 'usr_default') === userId);
        return { requests: filtered, lastAttemptAt: this.lastAttemptAt || null };
    }
    addProfiles(profiles, now = new Date().toISOString(), userId = 'usr_default') {
        const userRequests = this.memoryRequests.filter((r) => (r.userId || 'usr_default') === userId);
        const existing = new Set(userRequests.map((r) => (r.publicIdentifier || '').toLowerCase()));
        const added = [];
        let skipped = 0;
        for (const profile of profiles) {
            const key = (profile.publicIdentifier || '').toLowerCase();
            if (!key)
                continue;
            if (existing.has(key)) {
                skipped++;
                continue;
            }
            const item = {
                id: crypto.randomUUID(),
                userId,
                type: profile.type === 'company' ? 'company' : 'personal',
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
            this.memoryRequests.push(item);
            added.push(item);
            existing.add(key);
        }
        const pool = getPool();
        if (pool) {
            for (const req of added) {
                pool
                    .query(`SELECT fn_linkedin_queue_add($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12)`, [
                    toUuid(req.id),
                    toUuid(req.userId || userId),
                    req.publicIdentifier,
                    req.profileUrl,
                    req.type,
                    req.companyId ?? null,
                    req.companyName ?? null,
                    req.status,
                    req.statusMessage ?? null,
                    req.sheetInfo ? JSON.stringify(req.sheetInfo) : null,
                    req.error ?? null,
                    req.createdAt,
                ])
                    .catch(() => { });
            }
        }
        return { added, skipped };
    }
    recordAttempt(attemptAt) {
        this.lastAttemptAt = attemptAt;
    }
    clear(userId = 'usr_default') {
        this.memoryRequests = this.memoryRequests.filter((r) => (r.userId || 'usr_default') !== userId);
        const pool = getPool();
        if (pool) {
            pool.query('SELECT fn_linkedin_queue_clear($1)', [toUuid(userId)]).catch(() => { });
        }
        return { requests: [], lastAttemptAt: null };
    }
    updateRequest(id, updates) {
        const index = this.memoryRequests.findIndex((r) => r.id === id);
        if (index === -1)
            return null;
        this.memoryRequests[index] = { ...this.memoryRequests[index], ...updates };
        const pool = getPool();
        if (pool) {
            pool
                .query(`SELECT fn_linkedin_queue_update($1, $2, $3, $4, $5)`, [
                toUuid(id),
                updates.status || null,
                updates.statusMessage || null,
                updates.sentAt || null,
                updates.error || null,
            ])
                .catch(() => { });
        }
        return this.memoryRequests[index];
    }
}
export class OutreachHistoryStore {
    sentCache = new Set();
    memoryRecords = [];
    async loadCache(_userId = 'usr_default') {
        const pool = getPool();
        if (!pool)
            return;
        try {
            const { rows } = await pool.query(`SELECT user_id, public_identifier FROM fn_linkedin_get_sent_cache()`);
            for (const r of rows) {
                if (r.public_identifier) {
                    this.sentCache.add(`${String(r.user_id)}:${r.public_identifier}`);
                    this.sentCache.add(`usr_default:${r.public_identifier}`);
                    this.sentCache.add(r.public_identifier);
                }
            }
        }
        catch {
            // Ignore
        }
    }
    readLocal() {
        return { records: this.memoryRecords };
    }
    async record(item, userId = item?.userId || 'usr_default') {
        const key = (item.publicIdentifier || '').toLowerCase().trim();
        if (!key)
            return null;
        const record = {
            userId,
            publicIdentifier: key,
            profileUrl: item.profileUrl || `https://www.linkedin.com/in/${key}`,
            displayName: item.displayName || item.name || key,
            outreachType: item.type === 'company' || item.outreachType === 'company' ? 'company' : 'personal',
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
        const existingIndex = this.memoryRecords.findIndex((r) => r.publicIdentifier.toLowerCase() === key && (r.userId || 'usr_default') === userId);
        if (existingIndex >= 0) {
            this.memoryRecords[existingIndex] = { ...this.memoryRecords[existingIndex], ...record };
        }
        else {
            this.memoryRecords.unshift(record);
        }
        const pool = getPool();
        if (pool) {
            const uid = toUuid(userId);
            await pool
                .query(`SELECT fn_linkedin_record_history($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`, [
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
            ])
                .catch(() => { });
        }
        this.sentCache.add(`${userId}:${key}`);
        return record;
    }
    isAlreadySent(publicIdentifier, userId = 'usr_default') {
        const key = (publicIdentifier || '').toLowerCase().trim();
        if (!key)
            return false;
        const cacheKey = `${userId}:${key}`;
        if (this.sentCache.has(cacheKey) || this.sentCache.has(`usr_default:${key}`) || this.sentCache.has(key)) {
            return true;
        }
        const found = this.memoryRecords.find((r) => r.publicIdentifier.toLowerCase() === key &&
            ((r.userId || 'usr_default') === userId || (r.userId || 'usr_default') === 'usr_default'));
        if (found && found.status !== 'Failed') {
            this.sentCache.add(cacheKey);
            this.sentCache.add(key);
            return true;
        }
        return false;
    }
    async list(filters = {}, userId = 'usr_default') {
        const pool = getPool();
        if (pool) {
            try {
                const uid = toUuid(userId);
                const { rows } = await pool.query(`SELECT * FROM fn_linkedin_list_history($1)`, [uid]);
                return this.applyFilters(rows, filters);
            }
            catch {
                // Fall back
            }
        }
        const userRecords = this.memoryRecords.filter((r) => (r.userId || 'usr_default') === userId);
        return this.applyFilters(userRecords, filters);
    }
    applyFilters(records, { search, type, status } = {}) {
        let result = [...records];
        if (search) {
            const q = search.toLowerCase().trim();
            result = result.filter((r) => (r.displayName && r.displayName.toLowerCase().includes(q)) ||
                (r.publicIdentifier && r.publicIdentifier.toLowerCase().includes(q)) ||
                (r.profileUrl && r.profileUrl.toLowerCase().includes(q)));
        }
        if (type && type !== 'all') {
            result = result.filter((r) => r.outreachType === type);
        }
        if (status && status !== 'all') {
            result = result.filter((r) => (r.status || '').toLowerCase() === status.toLowerCase());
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
        for (const r of records) {
            if (r.outreachType === 'company')
                stats.company++;
            else
                stats.personal++;
            const s = (r.status || '').toLowerCase();
            if (s.includes('pending'))
                stats.pending++;
            else if (s.includes('accept') && !s.includes('pending'))
                stats.accepted++;
            else if (s.includes('read') || s.includes('seen'))
                stats.read++;
            else if (s.includes('fail') || s.includes('disable'))
                stats.failed++;
            else
                stats.sent++;
        }
        return stats;
    }
}
export const linkedinRepository = new LinkedInRepository();
