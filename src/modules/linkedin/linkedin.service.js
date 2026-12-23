const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const ExcelJS = require('exceljs');
const { parseProfiles } = require('./profileParser');
const OutreachHistoryStore = require('./outreachHistoryStore');
const { pool, toUuid } = require('../../config/db');

const MIN_REQUEST_INTERVAL_MS = 5 * 60 * 1000;

function createLinkedInService({
  store,
  historyStore = new OutreachHistoryStore(),
  unipileClient,
  now = () => Date.now(),
}) {
  let isSending = false;
  const userSheets = new Map();

  async function ensureWorkbookLoaded(userId = 'usr_default') {
    let entry = userSheets.get(userId) || (userId !== 'usr_default' ? userSheets.get('usr_default') : null);
    if (entry && entry.workbook) return entry;

    if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
      try {
        const uid = toUuid(userId);
        const { rows } = await pool.query(
          'SELECT filename, content_type, is_csv, buffer FROM linkedin_user_sheets WHERE user_id = $1 LIMIT 1',
          [uid]
        );
        if (rows && rows.length > 0) {
          const r = rows[0];
          const wb = new ExcelJS.Workbook();
          if (r.is_csv) {
            const stream = new Readable();
            stream.push(r.buffer);
            stream.push(null);
            await wb.csv.read(stream);
          } else {
            await wb.xlsx.load(r.buffer);
          }
          entry = {
            buffer: r.buffer,
            filename: r.filename,
            contentType: r.content_type,
            isCsv: Boolean(r.is_csv),
            workbook: wb,
          };
          userSheets.set(userId, entry);
          return entry;
        }
      } catch (err) {
        console.warn('Could not load user sheet from DB:', err.message);
      }
    }
    return entry || null;
  }

  async function updateWorkbookCell(sheetInfo, newStatus, userId = 'usr_default') {
    if (!sheetInfo || !sheetInfo.rowNumber || !sheetInfo.statusColIndex) return;
    try {
      const entry = await ensureWorkbookLoaded(userId);
      if (!entry || !entry.workbook) return;
      const wb = entry.workbook;
      const sheet = (sheetInfo.sheetName && wb.getWorksheet(sheetInfo.sheetName)) || wb.worksheets[0];
      if (sheet) {
        sheet.getRow(sheetInfo.rowNumber).getCell(sheetInfo.statusColIndex).value = newStatus;
        const isCsv = entry.isCsv;
        if (!isCsv) {
          for (const ws of wb.worksheets) {
            ws.eachRow({ includeEmpty: true }, r => {
              r.eachCell({ includeEmpty: true }, c => {
                if (c && c.model && c.model.value === null) {
                  c.model.value = '';
                }
              });
            });
          }
        }
        const buffer = isCsv ? await wb.csv.writeBuffer() : await wb.xlsx.writeBuffer();
        entry.buffer = buffer;
        userSheets.set(userId, entry);
        if (userId !== 'usr_default') {
          userSheets.set('usr_default', entry);
        }

        if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
          try {
            const uid = toUuid(userId);
            await pool.query(
              'UPDATE linkedin_user_sheets SET buffer = $1, updated_at = NOW() WHERE user_id = $2',
              [buffer, uid]
            );
          } catch {}
        }
      }
    } catch (err) {
      console.warn('Could not update cell in workbook:', err.message);
    }
  }

  async function resolveUserCredentials(userId = 'usr_default') {
    try {
      const linkedinRepository = require('./linkedin.repository');
      const userAccount = await linkedinRepository.getUserAccount(userId);
      if (userAccount) {
        return {
          accountId: (userAccount.account_id && userAccount.status === 'CONNECTED') ? userAccount.account_id : null,
          apiKey: userAccount.api_key || null,
          baseUrl: userAccount.base_url || null,
        };
      }
    } catch {}
    return { accountId: null, apiKey: null, baseUrl: null };
  }

  return {
    async importProfiles(buffer, filename, options = {}) {
      const userId = options.userId || 'usr_default';
      if (historyStore && typeof historyStore.loadCache === 'function') {
        await historyStore.loadCache(userId);
      }
      const result = await parseProfiles(buffer, filename, { unipileClient, historyStore, userId });
      const items = result.items && result.items.length ? result.items : (result.profiles || []);
      const companyPagesCount = result.companyPagesCount || 0;
      const alreadySentSkippedCount = result.alreadySentSkippedCount || 0;
      const updatedBuffer = result.updatedBuffer || null;
      const activeWorkbook = result.workbook || null;

      const ext = path.extname(filename).toLowerCase();
      const activeWorkbookFormat = ext === '.csv' ? 'csv' : 'xlsx';

      if (!items.length && companyPagesCount === 0 && alreadySentSkippedCount === 0) {
        throw Object.assign(new Error('No valid LinkedIn profile URLs were found'), { statusCode: 400 });
      }

      if (updatedBuffer) {
        const isCsv = activeWorkbookFormat === 'csv';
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
        if (userId !== 'usr_default') {
          userSheets.set('usr_default', entry);
        }

        if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
          try {
            const uid = toUuid(userId);
            await pool.query(`
              INSERT INTO linkedin_user_sheets (user_id, filename, content_type, is_csv, buffer, updated_at)
              VALUES ($1, $2, $3, $4, $5, NOW())
              ON CONFLICT (user_id) DO UPDATE SET
                filename = EXCLUDED.filename,
                content_type = EXCLUDED.content_type,
                is_csv = EXCLUDED.is_csv,
                buffer = EXCLUDED.buffer,
                updated_at = NOW()
            `, [uid, updatedFilename, contentType, isCsv, updatedBuffer]);
          } catch (dbErr) {
            console.warn('Could not persist sheet to DB:', dbErr.message);
          }
        }
      }

      const storeResult = store.addProfiles(items, new Date(now()).toISOString(), userId);
      return {
        ...storeResult,
        added: alreadySentSkippedCount > 0 ? storeResult.added.filter(r => r.status === 'Pending') : storeResult.added,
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
      if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
        try {
          const uid = toUuid(userId);
          pool.query('DELETE FROM linkedin_user_sheets WHERE user_id = $1', [uid]).catch(() => {});
        } catch {}
      }
      return store.clear ? store.clear(userId) : { requests: [], lastAttemptAt: null };
    },

    async getLatestUpdatedSheet(userId = 'usr_default') {
      // 1. Check in-memory
      let entry = userSheets.get(userId) || (userId !== 'usr_default' ? userSheets.get('usr_default') : null);
      if (entry && entry.buffer) {
        return {
          buffer: entry.buffer,
          filename: entry.filename,
          contentType: entry.contentType,
        };
      }

      // 2. Check DB
      if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
        try {
          const uid = toUuid(userId);
          const { rows } = await pool.query(
            'SELECT filename, content_type, is_csv, buffer FROM linkedin_user_sheets WHERE user_id = $1 LIMIT 1',
            [uid]
          );
          if (rows && rows.length > 0) {
            const r = rows[0];
            const wb = new ExcelJS.Workbook();
            if (r.is_csv) {
              const stream = new Readable();
              stream.push(r.buffer);
              stream.push(null);
              await wb.csv.read(stream);
            } else {
              await wb.xlsx.load(r.buffer);
            }
            entry = {
              buffer: r.buffer,
              filename: r.filename,
              contentType: r.content_type,
              isCsv: Boolean(r.is_csv),
              workbook: wb,
            };
            userSheets.set(userId, entry);
            return {
              buffer: entry.buffer,
              filename: entry.filename,
              contentType: entry.contentType,
            };
          }
        } catch (dbErr) {
          console.warn('Could not load sheet from DB:', dbErr.message);
        }
      }

      // 3. Fallback: If user has items in queue, dynamically generate a clean updated Excel sheet
      try {
        let requests = [];
        if (store.list) {
          const queueData = store.list(userId);
          requests = (queueData && queueData.requests) || [];
        }
        if (requests.length === 0 && pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
          const uid = toUuid(userId);
          const { rows } = await pool.query(
            'SELECT type, profile_url, status, status_message, sent_at FROM linkedin_queue WHERE user_id = $1 ORDER BY created_at ASC',
            [uid]
          );
          requests = rows.map(r => ({
            type: r.type,
            profileUrl: r.profile_url,
            status: r.status,
            statusMessage: r.status_message,
            sentAt: r.sent_at,
          }));
        }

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
          const buf = await fallbackWb.xlsx.writeBuffer();
          return {
            buffer: buf,
            filename: 'updated_queue.xlsx',
            contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          };
        }
      } catch {}

      return null;
    },

    async listSentRequests(userId = 'usr_default') {
      if (!unipileClient || typeof unipileClient.listSentRequests !== 'function') {
        return [];
      }
      const creds = await resolveUserCredentials(userId);
      return unipileClient.listSentRequests(creds);
    },

    listRequests(userId = 'usr_default') {
      const data = store.list(userId);
      const lastAttempt = data.lastAttemptAt ? new Date(data.lastAttemptAt).getTime() : null;
      const nextAvailableAt = lastAttempt === null
        ? null
        : new Date(lastAttempt + MIN_REQUEST_INTERVAL_MS).toISOString();
      return { requests: data.requests, nextAvailableAt };
    },

    async sendRequest(id, options = {}) {
      if (isSending) {
        throw Object.assign(new Error('A request is already being processed'), { statusCode: 409 });
      }

      const userId = options.userId || 'usr_default';
      const allRequests = (store.list(userId).requests || []).concat(store.list().requests || []);
      const request = allRequests.find(item => item.id === id);
      if (!request) throw Object.assign(new Error('Request not found'), { statusCode: 404 });
      if (request.status !== 'Pending') {
        throw Object.assign(new Error(`Only pending requests can be sent (current status: ${request.status})`), { statusCode: 409 });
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
        // Resolve accountId & API credentials: user-specific DB record first, then env fallback
        const userCreds = await resolveUserCredentials(userId);

        store.recordAttempt(new Date(now()).toISOString());
        let finalStatusMessage = 'Request sent';

        if (request.type === 'company') {
          const msg = options.messageText || options.message || 'Hi, I would love to connect and discuss collaboration.';
          try {
            await unipileClient.sendCompanyMessage({
              companySlug: request.publicIdentifier,
              messageText: msg,
              accountId: userCreds.accountId,
              apiKey: userCreds.apiKey,
              baseUrl: userCreds.baseUrl,
            });
            finalStatusMessage = 'Message sent';
          } catch (err) {
            if (err.isCompanyDisabled || (err.message && err.message.includes('Company disabled message feature'))) {
              store.updateRequest(id, {
                status: 'Disabled',
                statusMessage: 'Company disabled message feature',
                error: 'Company disabled message feature',
              });
              await updateWorkbookCell(request.sheetInfo, 'Company disabled message feature', userId);
            }
            throw err;
          }
        } else {
          await unipileClient.sendConnectionRequest(request.publicIdentifier, {
            accountId: userCreds.accountId,
            apiKey: userCreds.apiKey,
            baseUrl: userCreds.baseUrl,
          });
          finalStatusMessage = 'Request sent';
        }

        const updated = store.updateRequest(id, {
          status: 'Sent',
          statusMessage: finalStatusMessage,
          sentAt: new Date(now()).toISOString(),
          error: null,
        });

        await updateWorkbookCell(request.sheetInfo, finalStatusMessage, userId);

        // Record in permanent history
        try {
          if (historyStore && typeof historyStore.record === 'function') {
            await historyStore.record({
              userId,
              publicIdentifier: request.publicIdentifier,
              profileUrl: request.profileUrl,
              displayName: request.companyName || request.publicIdentifier,
              type: request.type,
              messageText: request.type === 'company' ? (options.messageText || options.message) : null,
              status: request.type === 'company' ? 'Sent' : 'Pending acceptance',
              statusDetails: finalStatusMessage,
              sentAt: new Date(now()).toISOString(),
            }, userId);
          }
        } catch {}

        return updated;
      } catch (error) {
        const isCompDisabled = error.isCompanyDisabled || (error.message && error.message.includes('Company disabled message feature'));
        store.updateRequest(id, {
          status: isCompDisabled ? 'Disabled' : 'Failed',
          statusMessage: isCompDisabled ? 'Company disabled message feature' : null,
          error: error.message,
        });
        if (isCompDisabled) {
          await updateWorkbookCell(request.sheetInfo, 'Company disabled message feature', userId);
          try {
            if (historyStore && typeof historyStore.record === 'function') {
              await historyStore.record({
                userId,
                publicIdentifier: request.publicIdentifier,
                profileUrl: request.profileUrl,
                displayName: request.companyName || request.publicIdentifier,
                type: request.type,
                status: 'Disabled',
                statusDetails: 'Company disabled message feature',
                sentAt: new Date(now()).toISOString(),
              }, userId);
            }
          } catch {}
        }
        throw error;
      } finally {
        isSending = false;
      }
    },

    async listHistory(filters = {}, userId = 'usr_default') {
      if (historyStore && typeof historyStore.list === 'function') {
        return historyStore.list(filters, userId);
      }
      return [];
    },

    async getHistoryStats(userId = 'usr_default') {
      if (historyStore && typeof historyStore.getStats === 'function') {
        return historyStore.getStats(userId);
      }
      return { total: 0, personal: 0, company: 0, pending: 0, accepted: 0, read: 0, sent: 0, failed: 0 };
    },

    async syncOutreachStatuses(userId = 'usr_default') {
      if (!historyStore || !unipileClient) return { updatedCount: 0 };
      const records = await this.listHistory({}, userId);
      const pendingPersonal = records.filter(r => r.outreachType === 'personal' && (r.status === 'Pending acceptance' || r.status === 'Sent'));
      let updatedCount = 0;

      let sentList = [];
      try {
        if (typeof unipileClient.listSentRequests === 'function') {
          const creds = await resolveUserCredentials(userId);
          sentList = await unipileClient.listSentRequests(creds);
        }
      } catch {}

      if (!Array.isArray(sentList) || sentList.length === 0) {
        // If Unipile returned no items or had a connection issue, do not falsely assume all invites were accepted
        return { updatedCount: 0 };
      }

      const pendingMap = new Map();
      sentList.forEach(item => {
        if (item.publicIdentifier) pendingMap.set(item.publicIdentifier.toLowerCase(), item);
      });

      for (const record of pendingPersonal) {
        const key = (record.publicIdentifier || '').toLowerCase();
        // If no longer in Unipile pending list, it may have been accepted!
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

    async searchLeadsFromUrl({ url, category = 'people', maxResults = 25, cursor = null, userId = 'usr_default' } = {}) {
      if (!unipileClient || typeof unipileClient.searchLeads !== 'function') {
        throw Object.assign(new Error('Unipile search integration is not configured'), { statusCode: 503 });
      }

      const trimmedUrl = String(url || '').trim();
      if (!trimmedUrl) {
        throw Object.assign(new Error('Please enter a LinkedIn search URL'), { statusCode: 400 });
      }

      const targetLimit = Math.max(1, Math.min(100, Number(maxResults) || 25));
      const userCreds = await resolveUserCredentials(userId);

      if (historyStore && typeof historyStore.loadCache === 'function') {
        await historyStore.loadCache(userId);
      }

      const queuedSet = new Set(
        (store.list(userId).requests || []).map(r => (r.publicIdentifier || '').toLowerCase()).filter(Boolean)
      );

      const collected = [];
      const seen = new Set();
      let nextCursor = cursor || null;
      const maxPages = 5;
      const pageDelayMs = process.env.NODE_ENV === 'test' ? 0 : 750;

      for (let page = 0; page < maxPages; page++) {
        if (page > 0 && pageDelayMs > 0) {
          await new Promise(resolve => setTimeout(resolve, pageDelayMs));
        }

        const remaining = targetLimit - collected.length;
        const pageRes = await unipileClient.searchLeads({
          url: trimmedUrl,
          category,
          cursor: nextCursor,
          limit: Math.min(100, remaining),
          accountId: userCreds.accountId,
          apiKey: userCreds.apiKey,
          baseUrl: userCreds.baseUrl,
        });

        const pageItems = Array.isArray(pageRes?.items) ? pageRes.items : [];
        for (const item of pageItems) {
          const key = (item.publicIdentifier || item.profileUrl || '').toLowerCase();
          if (!key || seen.has(key)) continue;
          seen.add(key);

          const alreadySent = Boolean(
            historyStore && typeof historyStore.isAlreadySent === 'function' &&
            historyStore.isAlreadySent(item.publicIdentifier, userId)
          );
          const inQueue = queuedSet.has((item.publicIdentifier || '').toLowerCase());

          collected.push({
            ...item,
            alreadySent,
            inQueue,
          });
          if (collected.length >= targetLimit) break;
        }

        nextCursor = pageRes?.cursor || null;
        if (!nextCursor || collected.length >= targetLimit || pageItems.length === 0) {
          break;
        }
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

      if (historyStore && typeof historyStore.loadCache === 'function') {
        await historyStore.loadCache(userId);
      }

      const itemsToQueue = [];
      let alreadySentSkippedCount = 0;

      for (const lead of leads) {
        if (!lead || !lead.publicIdentifier || !lead.profileUrl) continue;
        const alreadySent = Boolean(
          historyStore && typeof historyStore.isAlreadySent === 'function' &&
          historyStore.isAlreadySent(lead.publicIdentifier, userId)
        );
        if (alreadySent) {
          alreadySentSkippedCount++;
          continue;
        }

        itemsToQueue.push({
          type: lead.type === 'company' ? 'company' : 'personal',
          publicIdentifier: lead.publicIdentifier,
          profileUrl: lead.profileUrl,
          companyName: lead.type === 'company' ? (lead.name || lead.publicIdentifier) : null,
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
    unipileClient,
  };
}

module.exports = { createLinkedInService, MIN_REQUEST_INTERVAL_MS };
