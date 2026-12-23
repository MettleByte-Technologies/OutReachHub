function createLinkedInController(service, automationService) {
  return {
    async importProfiles(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        if (!req.file) return res.status(400).json({ error: 'Upload an .xlsx or .csv file' });
        const result = await service.importProfiles(req.file.buffer, req.file.originalname, { userId });
        const parts = [];
        if (result.added && result.added.length > 0) parts.push(`${result.added.length} item(s) imported to queue`);
        if (result.alreadySentSkippedCount > 0) parts.push(`${result.alreadySentSkippedCount} already sent/messaged in past (skipped)`);
        if (result.companyDisabledCount > 0) parts.push(`${result.companyDisabledCount} company page(s) with messaging disabled marked`);
        if (result.skipped > 0) parts.push(`${result.skipped} duplicate(s) in current queue skipped`);
        if (!parts.length) parts.push('0 new items imported');

        return res.status(201).json({
          message: parts.join('; '),
          ...result,
          downloadUrl: result.hasUpdatedFile ? '/api/linkedin/download-updated-sheet' : null,
        });
      } catch (error) {
        return next(error);
      }
    },

    async downloadUpdatedSheet(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const file = typeof service.getLatestUpdatedSheet === 'function'
          ? await service.getLatestUpdatedSheet(userId)
          : null;
        if (!file || !file.buffer) {
          return res.status(404).json({ error: 'No updated sheet available for download' });
        }
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.filename)}"`);
        res.setHeader('Content-Type', file.contentType || 'application/octet-stream');
        return res.send(file.buffer);
      } catch (error) {
        return next(error);
      }
    },

    listRequests(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        return res.json(service.listRequests(userId));
      } catch (error) {
        return next(error);
      }
    },

    clearQueue(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const result = typeof service.clearQueue === 'function'
          ? service.clearQueue(userId)
          : { requests: [], lastAttemptAt: null };
        return res.json({ message: 'Queue cleared successfully', ...result });
      } catch (error) {
        return next(error);
      }
    },

    async listSentRequests(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const sentRequests = typeof service.listSentRequests === 'function'
          ? await service.listSentRequests(userId)
          : [];
        return res.json({ sentRequests });
      } catch (error) {
        return next(error);
      }
    },

    async sendRequest(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const request = await service.sendRequest(req.params.id, {
          messageText: req.body?.messageText,
          userId,
        });
        if (automationService && typeof automationService.incrementSentCount === 'function') {
          automationService.incrementSentCount(userId);
        }
        return res.json({ request, ...service.listRequests(userId) });
      } catch (error) {
        return next(error);
      }
    },

    async startAutomation(req, res, next) {
      try {
        if (!automationService) {
          return res.status(503).json({ error: 'Automation service is not initialized' });
        }
        const userId = req.user?.id || 'usr_default';
        const { pool, toUuid } = require('../../config/db');
        const accRes = await pool.query(
          'SELECT account_id FROM linkedin_user_accounts WHERE user_id = $1 AND account_id IS NOT NULL LIMIT 1',
          [toUuid(userId)]
        ).catch(() => ({ rows: [] }));
        if (!accRes.rows.length) {
          return res.status(400).json({ error: 'Please connect your LinkedIn account first before starting automation.' });
        }
        const status = await automationService.start({
          companyMessageText: req.body?.companyMessageText,
          initialDelayMs: req.body?.initialDelayMs,
          userId,
        });
        return res.json(status);
      } catch (error) {
        return next(error);
      }
    },

    stopAutomation(req, res, next) {
      try {
        if (!automationService) {
          return res.status(503).json({ error: 'Automation service is not initialized' });
        }
        const userId = req.user?.id || 'usr_default';
        const status = automationService.stop(userId);
        return res.json(status);
      } catch (error) {
        return next(error);
      }
    },

    async getAutomationStatus(req, res, next) {
      try {
        if (!automationService) {
          return res.json({ isRunning: false, statusText: 'Automation unavailable' });
        }
        const userId = req.user?.id || 'usr_default';
        if (automationService && typeof automationService.syncSentTodayFromDb === 'function') {
          await automationService.syncSentTodayFromDb(userId);
        }
        return res.json(automationService.getStatus(userId));
      } catch (error) {
        return next(error);
      }
    },

    async cleanupOldRequests(req, res, next) {
      try {
        if (!automationService) {
          return res.status(503).json({ error: 'Automation service is not initialized' });
        }
        const maxAgeDays = Number(req.body?.maxAgeDays) || 21;
        const result = await automationService.triggerCleanup(maxAgeDays);
        return res.json(result);
      } catch (error) {
        return next(error);
      }
    },

    async listHistory(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const filters = {
          search: req.query.search,
          type: req.query.type,
          status: req.query.status,
        };
        const records = await service.listHistory(filters, userId);
        const stats = await service.getHistoryStats(userId);
        return res.json({ records, stats });
      } catch (error) {
        return next(error);
      }
    },

    async syncHistory(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const result = await service.syncOutreachStatuses(userId);
        const stats = await service.getHistoryStats(userId);
        return res.json({ message: `Synced successfully. ${result.updatedCount || 0} status(es) updated.`, stats });
      } catch (error) {
        return next(error);
      }
    },

    /**
     * Save user's Unipile API key, auto-fetch active LinkedIn account if already linked,
     * or return a Unipile Hosted Auth link to connect LinkedIn.
     */
    async connectWithApiKey(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const { apiKey, baseUrl: customBaseUrl } = req.body || {};
        const cleanApiKey = String(apiKey || '').trim();
        const cleanBaseUrl = String(customBaseUrl || '').trim() || process.env.UNIPILE_BASE_URL || 'https://api.unipile.com/v2/';

        if (!cleanApiKey) {
          return res.status(400).json({ error: 'Unipile API Key is required' });
        }

        const client = service?.unipileClient || automationService?.unipileClient;
        if (!client || typeof client.createHostedAuthLink !== 'function') {
          return res.status(503).json({ error: 'Unipile integration is not configured' });
        }

        const linkedinRepository = require('./linkedin.repository');

        // 1. Check if this Unipile API key already has a live LinkedIn account connected
        if (typeof client.listAccounts === 'function') {
          const accList = await client.listAccounts({
            apiKey: cleanApiKey,
            baseUrl: cleanBaseUrl,
            throwOnAuthError: true,
          });
          const accounts = Array.isArray(accList) ? accList : (accList?.data || []);
          const liveLinkedInAcc = accounts.find(a => {
            const p = String(a.provider || a.type || a.account_type || '').toUpperCase();
            const s = String(a.status || '').toLowerCase();
            const isLi = p.includes('LINKEDIN') || p === '' || !a.provider;
            const isOk = s === 'running' || s === 'ok' || s === 'connected' || s === 'creating' || s === 'connecting' || s === 'valid' || s === 'syncing';
            return isLi && isOk;
          });

          if (liveLinkedInAcc && liveLinkedInAcc.id) {
            const accountName = liveLinkedInAcc.name || liveLinkedInAcc.account_name || 'LinkedIn User';
            await linkedinRepository.saveUserAccount(userId, {
              accountId: liveLinkedInAcc.id,
              apiKey: cleanApiKey,
              baseUrl: cleanBaseUrl,
              provider: 'LINKEDIN',
              status: 'CONNECTED',
              accountName,
            });
            return res.json({
              connected: true,
              accountId: liveLinkedInAcc.id,
              accountName,
              message: 'LinkedIn account connected automatically using your Unipile API key!',
            });
          }
        }

        // 2. Otherwise store the API key as PENDING and generate a Unipile Hosted Auth link
        await linkedinRepository.saveUserAccount(userId, {
          accountId: null,
          apiKey: cleanApiKey,
          baseUrl: cleanBaseUrl,
          provider: 'LINKEDIN',
          status: 'PENDING',
        });

        const host = req.get('host') || 'localhost:3000';
        const protocol = req.protocol || 'http';
        const appBaseUrl = `${protocol}://${host}`; // API host — webhooks only
        // Browser-facing URLs must land on the frontend origin. The request host
        // is the API domain, which no longer serves pages (see API-host guard in server.js).
        const frontendBaseUrl = (process.env.FRONTEND_URL || appBaseUrl).replace(/\/+$/, '');

        const linkData = await client.createHostedAuthLink({
          name: userId,
          apiKey: cleanApiKey,
          baseUrl: cleanBaseUrl,
          redirectUri: `${frontendBaseUrl}/linkedin.html`,
          successRedirectUrl: `${frontendBaseUrl}/linkedin.html`,
          failureRedirectUrl: `${frontendBaseUrl}/linkedin.html?connection=failed`,
          notifyUrl: `${appBaseUrl}/api/linkedin/webhook`,
        });

        return res.json({
          connected: false,
          ...linkData,
        });
      } catch (error) {
        return next(error);
      }
    },

    /**
     * Generate hosted onboarding link for connecting a user's LinkedIn account
     */
    async getConnectLink(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const client = service?.unipileClient || automationService?.unipileClient;

        if (!client || typeof client.createHostedAuthLink !== 'function') {
          return res.status(503).json({ error: 'Unipile integration is not configured' });
        }

        const linkedinRepository = require('./linkedin.repository');
        const userAccount = await linkedinRepository.getUserAccount(userId);
        const activeApiKey = userAccount?.api_key || process.env.UNIPILE_API_KEY;
        const activeBaseUrl = userAccount?.base_url || process.env.UNIPILE_BASE_URL || 'https://api.unipile.com/v2/';

        if (!activeApiKey) {
          return res.status(400).json({ error: 'Please enter your Unipile API key to connect LinkedIn.' });
        }

        const host = req.get('host') || 'localhost:3000';
        const protocol = req.protocol || 'http';
        const baseUrl = `${protocol}://${host}`; // API host — webhooks only
        const frontendBaseUrl = (process.env.FRONTEND_URL || baseUrl).replace(/\/+$/, '');

        const linkData = await client.createHostedAuthLink({
          name: userId,
          apiKey: activeApiKey,
          baseUrl: activeBaseUrl,
          redirectUri: `${frontendBaseUrl}/linkedin.html`,
          successRedirectUrl: `${frontendBaseUrl}/linkedin.html`,
          failureRedirectUrl: `${frontendBaseUrl}/linkedin.html?connection=failed`,
          notifyUrl: `${baseUrl}/api/linkedin/webhook`,
        });

        return res.json(linkData);
      } catch (error) {
        return next(error);
      }
    },

    /**
     * Check current connected LinkedIn account status for the logged-in user
     */
    async getAccountStatus(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const linkedinRepository = require('./linkedin.repository');
        const userAccount = await linkedinRepository.getUserAccount(userId);
        const activeApiKey = userAccount?.api_key || process.env.UNIPILE_API_KEY || null;
        const activeBaseUrl = userAccount?.base_url || process.env.UNIPILE_BASE_URL || 'https://api.unipile.com/v2/';
        const client = service?.unipileClient || automationService?.unipileClient;

        // 1. If user has a connected accountId stored in DB, verify live status with Unipile
        if (userAccount && userAccount.account_id) {
          let isLiveConnected = userAccount.status === 'CONNECTED';

          if (client && typeof client.getAccount === 'function') {
            try {
              const liveAcc = await client.getAccount(userAccount.account_id, {
                apiKey: activeApiKey,
                baseUrl: activeBaseUrl,
              });
              const s = String(liveAcc?.status || '').toLowerCase();
              isLiveConnected = s === 'running' || s === 'ok' || s === 'connected' || s === 'valid' || s === 'creating' || s === 'connecting' || s === 'syncing';
              if (liveAcc?.name) {
                userAccount.account_name = liveAcc.name;
                await linkedinRepository.saveUserAccount(userId, {
                  accountId: userAccount.account_id,
                  status: isLiveConnected ? 'CONNECTED' : 'DISCONNECTED',
                  accountName: liveAcc.name,
                });
              }
            } catch {
              isLiveConnected = false;
            }
          }

          return res.json({
            connected: isLiveConnected,
            isGlobal: false,
            hasApiKey: Boolean(activeApiKey),
            accountId: userAccount.account_id,
            status: isLiveConnected ? 'CONNECTED' : 'DISCONNECTED',
            accountName: userAccount.account_name,
          });
        }

        // 2. If user has an API key (e.g. just finished Hosted Auth or pre-linked on Unipile),
        // fetch accounts directly via Unipile API key and save account_id automatically
        if (activeApiKey && client && typeof client.listAccounts === 'function') {
          try {
            const accList = await client.listAccounts({
              apiKey: activeApiKey,
              baseUrl: activeBaseUrl,
            });
            const accounts = Array.isArray(accList) ? accList : (accList?.data || []);
            const liveLinkedInAcc = accounts.find(a => {
              const p = String(a.provider || a.type || a.account_type || '').toUpperCase();
              const s = String(a.status || '').toLowerCase();
              const isLi = p.includes('LINKEDIN') || p === '' || !a.provider;
              const isOk = s === 'running' || s === 'ok' || s === 'connected' || s === 'creating' || s === 'connecting' || s === 'valid' || s === 'syncing';
              return isLi && isOk;
            });
            if (liveLinkedInAcc && liveLinkedInAcc.id) {
              const accountName = liveLinkedInAcc.name || liveLinkedInAcc.account_name || 'LinkedIn User';
              await linkedinRepository.saveUserAccount(userId, {
                accountId: liveLinkedInAcc.id,
                apiKey: activeApiKey,
                baseUrl: activeBaseUrl,
                provider: 'LINKEDIN',
                status: 'CONNECTED',
                accountName,
              });
              return res.json({
                connected: true,
                isGlobal: false,
                hasApiKey: true,
                accountId: liveLinkedInAcc.id,
                status: 'CONNECTED',
                accountName,
              });
            }
          } catch {
            // Ignore Unipile fetch error
          }
        }

        // 3. Check if a global UNIPILE_ACCOUNT_ID is set in .env AND verify if it actually exists in Unipile
        const envAccountId = process.env.UNIPILE_ACCOUNT_ID;
        if (envAccountId && /^acc_.+$/.test(envAccountId)) {
          let isLiveConnected = false;

          if (client && typeof client.getAccount === 'function') {
            try {
              const liveAcc = await client.getAccount(envAccountId, {
                apiKey: activeApiKey,
                baseUrl: activeBaseUrl,
              });
              const s = String(liveAcc?.status || '').toLowerCase();
              isLiveConnected = s === 'running' || s === 'ok' || s === 'connected';
            } catch {
              isLiveConnected = false;
            }
          }

          return res.json({
            connected: isLiveConnected,
            isGlobal: true,
            hasApiKey: Boolean(activeApiKey),
            accountId: isLiveConnected ? envAccountId : null,
            status: isLiveConnected ? 'CONNECTED' : 'DISCONNECTED',
          });
        }

        return res.json({
          connected: false,
          isGlobal: false,
          hasApiKey: Boolean(activeApiKey),
          accountId: null,
          status: 'DISCONNECTED',
        });
      } catch (error) {
        return next(error);
      }
    },

    /**
     * Handle incoming webhook or manual account save
     * Supports Unipile notify_url webhook payload: { status, account_id, name }
     */
    async connectAccountCallback(req, res, next) {
      try {
        const body = req.body || {};
        const accountId = body.account_id || body.accountId;
        const targetUserId = body.name || req.user?.id || 'usr_default';
        const rawStatus = String(body.status || 'CONNECTED').toUpperCase();
        const isSuccess = rawStatus === 'CREATION_SUCCESS' || rawStatus === 'RECONNECTED' || rawStatus === 'CONNECTED' || rawStatus === 'OK';

        if (!accountId) {
          return res.status(400).json({ error: 'account_id is required' });
        }

        const linkedinRepository = require('./linkedin.repository');
        const saved = await linkedinRepository.saveUserAccount(targetUserId, {
          accountId,
          status: isSuccess ? 'CONNECTED' : rawStatus,
          accountName: body.account_name || body.accountName || null,
        });

        return res.json({ message: 'LinkedIn account connected successfully', account: saved });
      } catch (error) {
        return next(error);
      }
    },

    /**
     * Disconnect LinkedIn account for current user
     */
    async disconnectAccount(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const linkedinRepository = require('./linkedin.repository');
        const userAccount = await linkedinRepository.getUserAccount(userId);

        // Disconnect from Unipile remote API if accountId is present
        const accountId = userAccount?.account_id || (process.env.UNIPILE_ACCOUNT_ID);
        const activeApiKey = userAccount?.api_key || process.env.UNIPILE_API_KEY;
        const activeBaseUrl = userAccount?.base_url || process.env.UNIPILE_BASE_URL || 'https://api.unipile.com/v2/';
        const client = service?.unipileClient || automationService?.unipileClient;
        if (accountId && client && typeof client.deleteAccount === 'function') {
          try {
            await client.deleteAccount(accountId, { apiKey: activeApiKey, baseUrl: activeBaseUrl });
          } catch (e) {
            console.warn('Unipile account deletion warning:', e.message);
          }
        }

        // Delete from local database
        await linkedinRepository.deleteUserAccount(userId);
        return res.json({ message: 'LinkedIn account disconnected successfully' });
      } catch (error) {
        return next(error);
      }
    },

    /**
     * Find leads from a LinkedIn search URL via Unipile
     */
    async searchLeads(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const { url, category, maxResults, cursor } = req.body || {};
        const result = await service.searchLeadsFromUrl({
          url,
          category,
          maxResults,
          cursor,
          userId,
        });
        return res.json(result);
      } catch (error) {
        return next(error);
      }
    },

    /**
     * Add selected leads from LinkedIn search into the outreach queue
     */
    async queueLeads(req, res, next) {
      try {
        const userId = req.user?.id || 'usr_default';
        const { leads } = req.body || {};
        const result = await service.addLeadsToQueue(leads, userId);

        const parts = [];
        if (result.addedCount > 0) parts.push(`${result.addedCount} lead(s) added to queue`);
        if (result.alreadySentSkippedCount > 0) parts.push(`${result.alreadySentSkippedCount} already sent in past (skipped)`);
        if (result.skipped > 0) parts.push(`${result.skipped} already in queue (skipped)`);
        if (!parts.length) parts.push('0 new leads added');

        return res.status(201).json({
          message: parts.join('; '),
          ...result,
        });
      } catch (error) {
        return next(error);
      }
    },
  };
}

module.exports = { createLinkedInController };
