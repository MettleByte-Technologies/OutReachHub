import path from 'path';
import { Readable } from 'stream';
import ExcelJS from 'exceljs';
import { env } from '../../config/env.js';
import { linkedinRepository, OutreachHistoryStore, } from './linkedin.repo.js';
import { parseProfiles } from './profileParser.js';
export const MIN_REQUEST_INTERVAL_MS = 5 * 60 * 1000;
export function createLinkedInService({ store, historyStore = new OutreachHistoryStore(), unipileClient, now = () => Date.now(), }) {
    let isSending = false;
    const userSheets = new Map();
    async function ensureWorkbookLoaded(userId = 'usr_default') {
        let entry = userSheets.get(userId) || (userId !== 'usr_default' ? userSheets.get('usr_default') : null) || null;
        if (entry && entry.workbook)
            return entry;
        if (env.NODE_ENV !== 'test') {
            const dbSheet = await linkedinRepository.getUserSheet(userId).catch(() => null);
            if (dbSheet) {
                const wb = new ExcelJS.Workbook();
                if (dbSheet.is_csv) {
                    const stream = new Readable();
                    stream.push(dbSheet.buffer);
                    stream.push(null);
                    await wb.csv.read(stream);
                }
                else {
                    await wb.xlsx.load(dbSheet.buffer);
                }
                entry = {
                    buffer: dbSheet.buffer,
                    filename: dbSheet.filename,
                    contentType: dbSheet.content_type,
                    isCsv: Boolean(dbSheet.is_csv),
                    workbook: wb,
                };
                userSheets.set(userId, entry);
                return entry;
            }
        }
        return entry;
    }
    async function updateWorkbookCell(sheetInfo, newStatus, userId = 'usr_default') {
        if (!sheetInfo || !sheetInfo.rowNumber || !sheetInfo.statusColIndex)
            return;
        try {
            const entry = await ensureWorkbookLoaded(userId);
            if (!entry || !entry.workbook)
                return;
            const wb = entry.workbook;
            const sheet = (sheetInfo.sheetName && wb.getWorksheet(sheetInfo.sheetName)) || wb.worksheets[0];
            if (!sheet)
                return;
            sheet.getRow(sheetInfo.rowNumber).getCell(sheetInfo.statusColIndex).value = newStatus;
            if (!entry.isCsv) {
                for (const ws of wb.worksheets) {
                    ws.eachRow({ includeEmpty: true }, (r) => {
                        r.eachCell({ includeEmpty: true }, (c) => {
                            if (c && c.model && c.model.value === null) {
                                c.model.value = '';
                            }
                        });
                    });
                }
            }
            const buffer = Buffer.from(entry.isCsv ? await wb.csv.writeBuffer() : await wb.xlsx.writeBuffer());
            entry.buffer = buffer;
            userSheets.set(userId, entry);
            if (userId !== 'usr_default')
                userSheets.set('usr_default', entry);
            if (env.NODE_ENV !== 'test') {
                await linkedinRepository.saveUserSheet(userId, {
                    filename: entry.filename,
                    contentType: entry.contentType,
                    isCsv: entry.isCsv,
                    buffer,
                }).catch(() => { });
            }
        }
        catch {
            // Non-fatal workbook update error
        }
    }
    async function resolveUserCredentials(userId = 'usr_default') {
        try {
            const userAccount = await linkedinRepository.getUserAccount(userId);
            if (userAccount) {
                return {
                    accountId: userAccount.account_id && userAccount.status === 'CONNECTED' ? userAccount.account_id : null,
                    apiKey: userAccount.api_key || null,
                    baseUrl: userAccount.base_url || null,
                };
            }
        }
        catch {
            // Fall back
        }
        return { accountId: null, apiKey: null, baseUrl: null };
    }
    return {
        unipileClient,
        async importProfiles(buffer, filename, options = {}) {
            const userId = options.userId || 'usr_default';
            await historyStore.loadCache(userId);
            const result = await parseProfiles(buffer, filename, { historyStore, userId });
            const items = result.items.length ? result.items : result.profiles;
            const companyPagesCount = result.companyPagesCount || 0;
            const alreadySentSkippedCount = result.alreadySentSkippedCount || 0;
            const updatedBuffer = result.updatedBuffer || null;
            const activeWorkbook = result.workbook || undefined;
            const ext = path.extname(filename).toLowerCase();
            const isCsv = ext === '.csv';
            if (!items.length && companyPagesCount === 0 && alreadySentSkippedCount === 0) {
                throw Object.assign(new Error('No valid LinkedIn profile URLs were found'), { statusCode: 400 });
            }
            if (updatedBuffer) {
                const baseName = path.basename(filename, ext);
                const updatedFilename = `updated_${baseName}${ext || '.xlsx'}`;
                const contentType = isCsv
                    ? 'text/csv; charset=utf-8'
                    : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
                const entry = {
                    buffer: updatedBuffer,
                    filename: updatedFilename,
                    contentType,
                    isCsv,
                    workbook: activeWorkbook,
                };
                userSheets.set(userId, entry);
                if (userId !== 'usr_default')
                    userSheets.set('usr_default', entry);
                if (env.NODE_ENV !== 'test') {
                    await linkedinRepository.saveUserSheet(userId, {
                        filename: updatedFilename,
                        contentType,
                        isCsv,
                        buffer: updatedBuffer,
                    }).catch(() => { });
                }
            }
            const storeResult = store.addProfiles(result.items.length ? result.items : result.profiles.map((p) => ({ ...p, type: 'personal' })), new Date(now()).toISOString(), userId);
            return {
                ...storeResult,
                added: alreadySentSkippedCount > 0 ? storeResult.added.filter((r) => r.status === 'Pending') : storeResult.added,
                companyPagesCount,
                companyDisabledCount: result.companyDisabledCount || 0,
                companyEnabledCount: result.companyEnabledCount || 0,
                alreadySentSkippedCount,
                hasUpdatedFile: Boolean(updatedBuffer),
            };
        },
        clearQueue(userId = 'usr_default') {
            userSheets.delete(userId);
            userSheets.delete('usr_default');
            if (env.NODE_ENV !== 'test') {
                linkedinRepository.deleteUserSheet(userId).catch(() => { });
            }
            return store.clear(userId);
        },
        async getLatestUpdatedSheet(userId = 'usr_default') {
            const mem = userSheets.get(userId) || (userId !== 'usr_default' ? userSheets.get('usr_default') : null);
            if (mem?.buffer) {
                return { buffer: mem.buffer, filename: mem.filename, contentType: mem.contentType };
            }
            const loaded = await ensureWorkbookLoaded(userId);
            if (loaded?.buffer) {
                return { buffer: loaded.buffer, filename: loaded.filename, contentType: loaded.contentType };
            }
            const requests = store.list(userId).requests || [];
            if (requests.length > 0) {
                const fallbackWb = new ExcelJS.Workbook();
                const fallbackSheet = fallbackWb.addWorksheet('Queue');
                fallbackSheet.addRow(['Type', 'Profile URL', 'Status', 'Sent At']);
                for (const req of requests) {
                    fallbackSheet.addRow([
                        req.type || 'personal',
                        req.profileUrl || '',
                        req.statusMessage || req.status || 'Pending',
                        req.sentAt || '',
                    ]);
                }
                const buf = Buffer.from(await fallbackWb.xlsx.writeBuffer());
                return {
                    buffer: buf,
                    filename: 'updated_queue.xlsx',
                    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                };
            }
            return null;
        },
        async listSentRequests(userId = 'usr_default') {
            const creds = await resolveUserCredentials(userId);
            return unipileClient.listSentRequests(creds);
        },
        async listRequests(userId = 'usr_default') {
            await store.loadFromDb(userId);
            const data = store.list(userId);
            const lastAttempt = data.lastAttemptAt ? new Date(data.lastAttemptAt).getTime() : null;
            const nextAvailableAt = lastAttempt === null ? null : new Date(lastAttempt + MIN_REQUEST_INTERVAL_MS).toISOString();
            return { requests: data.requests, nextAvailableAt };
        },
        async sendRequest(id, options = {}) {
            if (isSending) {
                throw Object.assign(new Error('A request is already being processed'), { statusCode: 409 });
            }
            const userId = options.userId || 'usr_default';
            const allRequests = (store.list(userId).requests || []).concat(store.list().requests || []);
            const request = allRequests.find((item) => item.id === id);
            if (!request)
                throw Object.assign(new Error('Request not found'), { statusCode: 404 });
            if (request.status !== 'Pending') {
                throw Object.assign(new Error(`Only pending requests can be sent (current status: ${request.status})`), {
                    statusCode: 409,
                });
            }
            const data = store.list(userId);
            if (data.lastAttemptAt) {
                const elapsed = now() - new Date(data.lastAttemptAt).getTime();
                if (elapsed < MIN_REQUEST_INTERVAL_MS) {
                    const retryAfterSeconds = Math.ceil((MIN_REQUEST_INTERVAL_MS - elapsed) / 1000);
                    throw Object.assign(new Error('Please wait five minutes between requests'), {
                        statusCode: 429,
                        retryAfterSeconds,
                    });
                }
            }
            isSending = true;
            try {
                const userCreds = await resolveUserCredentials(userId);
                store.recordAttempt(new Date(now()).toISOString());
                let finalStatusMessage = 'Request sent';
                if (request.type === 'company') {
                    const msg = options.messageText ||
                        options.message ||
                        'Hi, I would love to connect and discuss collaboration.';
                    try {
                        await unipileClient.sendCompanyMessage({
                            companySlug: request.publicIdentifier,
                            messageText: msg,
                            accountId: userCreds.accountId,
                            apiKey: userCreds.apiKey,
                            baseUrl: userCreds.baseUrl,
                        });
                        finalStatusMessage = 'Message sent';
                    }
                    catch (err) {
                        const errorObj = err;
                        if (errorObj.isCompanyDisabled || errorObj.message?.includes('Company disabled message feature')) {
                            store.updateRequest(id, {
                                status: 'Disabled',
                                statusMessage: 'Company disabled message feature',
                                error: 'Company disabled message feature',
                            });
                            await updateWorkbookCell(request.sheetInfo, 'Company disabled message feature', userId);
                        }
                        throw err;
                    }
                }
                else {
                    await unipileClient.sendConnectionRequest(request.publicIdentifier, {
                        accountId: userCreds.accountId,
                        apiKey: userCreds.apiKey,
                        baseUrl: userCreds.baseUrl,
                    });
                    finalStatusMessage = 'Request sent';
                }
                const sentAt = new Date(now()).toISOString();
                const updated = store.updateRequest(id, {
                    status: 'Sent',
                    statusMessage: finalStatusMessage,
                    sentAt,
                    error: null,
                });
                await updateWorkbookCell(request.sheetInfo, finalStatusMessage, userId);
                await historyStore
                    .record({
                    userId,
                    publicIdentifier: request.publicIdentifier,
                    profileUrl: request.profileUrl,
                    displayName: request.companyName || request.publicIdentifier,
                    type: request.type,
                    messageText: request.type === 'company' ? options.messageText || options.message : null,
                    status: request.type === 'company' ? 'Sent' : 'Pending acceptance',
                    statusDetails: finalStatusMessage,
                    sentAt,
                }, userId)
                    .catch(() => { });
                return updated;
            }
            catch (error) {
                const errObj = error;
                const isCompDisabled = errObj.isCompanyDisabled || errObj.message?.includes('Company disabled message feature');
                store.updateRequest(id, {
                    status: isCompDisabled ? 'Disabled' : 'Failed',
                    statusMessage: isCompDisabled ? 'Company disabled message feature' : null,
                    error: errObj.message,
                });
                if (isCompDisabled) {
                    await updateWorkbookCell(request.sheetInfo, 'Company disabled message feature', userId);
                    await historyStore
                        .record({
                        userId,
                        publicIdentifier: request.publicIdentifier,
                        profileUrl: request.profileUrl,
                        displayName: request.companyName || request.publicIdentifier,
                        type: request.type,
                        status: 'Disabled',
                        statusDetails: 'Company disabled message feature',
                        sentAt: new Date(now()).toISOString(),
                    }, userId)
                        .catch(() => { });
                }
                throw error;
            }
            finally {
                isSending = false;
            }
        },
        async listHistory(filters = {}, userId = 'usr_default') {
            return historyStore.list(filters, userId);
        },
        async getHistoryStats(userId = 'usr_default') {
            return historyStore.getStats(userId);
        },
        async syncOutreachStatuses(userId = 'usr_default') {
            const records = await this.listHistory({}, userId);
            const pendingPersonal = records.filter((r) => r.outreachType === 'personal' && (r.status === 'Pending acceptance' || r.status === 'Sent'));
            let updatedCount = 0;
            let sentList = [];
            try {
                const creds = await resolveUserCredentials(userId);
                sentList = await unipileClient.listSentRequests(creds);
            }
            catch {
                // Ignore
            }
            if (!Array.isArray(sentList) || sentList.length === 0) {
                return { updatedCount: 0 };
            }
            const pendingMap = new Map();
            for (const item of sentList) {
                if (item.publicIdentifier)
                    pendingMap.set(item.publicIdentifier.toLowerCase(), item);
            }
            for (const record of pendingPersonal) {
                const key = (record.publicIdentifier || '').toLowerCase();
                if (key && !pendingMap.has(key)) {
                    await historyStore.record({
                        ...record,
                        userId,
                        status: 'Accepted',
                        statusDetails: 'Accepted on LinkedIn',
                        acceptedAt: new Date(now()).toISOString(),
                    }, userId);
                    updatedCount++;
                }
            }
            return { updatedCount };
        },
        async searchLeadsFromUrl(params = {}) {
            const userId = params.userId || 'usr_default';
            const trimmedUrl = String(params.url || '').trim();
            if (!trimmedUrl) {
                throw Object.assign(new Error('Please enter a LinkedIn search URL'), { statusCode: 400 });
            }
            const targetLimit = Math.max(1, Math.min(100, Number(params.maxResults) || 25));
            const userCreds = await resolveUserCredentials(userId);
            await historyStore.loadCache(userId);
            const queuedSet = new Set((store.list(userId).requests || [])
                .map((r) => (r.publicIdentifier || '').toLowerCase())
                .filter(Boolean));
            const collected = [];
            const seen = new Set();
            let nextCursor = params.cursor || null;
            const maxPages = 5;
            const pageDelayMs = env.NODE_ENV === 'test' ? 0 : 750;
            for (let page = 0; page < maxPages; page++) {
                if (page > 0 && pageDelayMs > 0) {
                    await new Promise((resolve) => setTimeout(resolve, pageDelayMs));
                }
                const remaining = targetLimit - collected.length;
                const pageRes = await unipileClient.searchLeads({
                    url: trimmedUrl,
                    category: params.category,
                    cursor: nextCursor,
                    limit: Math.min(100, remaining),
                    accountId: userCreds.accountId,
                    apiKey: userCreds.apiKey,
                    baseUrl: userCreds.baseUrl,
                });
                const pageItems = Array.isArray(pageRes?.items) ? pageRes.items : [];
                for (const item of pageItems) {
                    const key = (item.publicIdentifier || item.profileUrl || '').toLowerCase();
                    if (!key || seen.has(key))
                        continue;
                    seen.add(key);
                    const alreadySent = historyStore.isAlreadySent(item.publicIdentifier, userId);
                    const inQueue = queuedSet.has((item.publicIdentifier || '').toLowerCase());
                    collected.push({ ...item, alreadySent, inQueue });
                    if (collected.length >= targetLimit)
                        break;
                }
                nextCursor = pageRes?.cursor || null;
                if (!nextCursor || collected.length >= targetLimit || pageItems.length === 0)
                    break;
            }
            return {
                leads: collected,
                totalFound: collected.length,
                nextCursor,
                hasMore: Boolean(nextCursor),
            };
        },
        async addLeadsToQueue(leads = [], userId = 'usr_default') {
            if (!Array.isArray(leads) || leads.length === 0) {
                throw Object.assign(new Error('Select at least one lead to add to the queue'), { statusCode: 400 });
            }
            await historyStore.loadCache(userId);
            const itemsToQueue = [];
            let alreadySentSkippedCount = 0;
            for (const lead of leads) {
                if (!lead || !lead.publicIdentifier || !lead.profileUrl)
                    continue;
                if (historyStore.isAlreadySent(lead.publicIdentifier, userId)) {
                    alreadySentSkippedCount++;
                    continue;
                }
                itemsToQueue.push({
                    type: lead.type === 'company' ? 'company' : 'personal',
                    publicIdentifier: lead.publicIdentifier,
                    profileUrl: lead.profileUrl,
                    companyName: lead.type === 'company' ? lead.name || lead.publicIdentifier : null,
                    status: 'Pending',
                    statusMessage: 'Pending',
                });
            }
            const storeResult = itemsToQueue.length > 0
                ? store.addProfiles(itemsToQueue, new Date(now()).toISOString(), userId)
                : { added: [], skipped: 0 };
            return {
                added: storeResult.added,
                addedCount: storeResult.added.length,
                skipped: storeResult.skipped,
                alreadySentSkippedCount,
            };
        },
    };
}
