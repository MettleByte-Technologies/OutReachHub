import { env } from '../../config/env.js';
import { linkedinRepository } from './linkedin.repo.js';
export function createLinkedInController(service, automationService) {
    return {
        async importProfiles(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                if (!req.file)
                    return res.status(400).json({ error: 'Upload an .xlsx or .csv file' });
                const result = await service.importProfiles(req.file.buffer, req.file.originalname, { userId });
                const parts = [];
                if (result.added && result.added.length > 0)
                    parts.push(`${result.added.length} item(s) imported to queue`);
                if (result.alreadySentSkippedCount > 0) {
                    parts.push(`${result.alreadySentSkippedCount} already sent/messaged in past (skipped)`);
                }
                if (result.companyDisabledCount > 0) {
                    parts.push(`${result.companyDisabledCount} company page(s) with messaging disabled marked`);
                }
                if (result.skipped > 0)
                    parts.push(`${result.skipped} duplicate(s) in current queue skipped`);
                if (!parts.length)
                    parts.push('0 new items imported');
                return res.status(201).json({
                    message: parts.join('; '),
                    ...result,
                    downloadUrl: result.hasUpdatedFile ? '/api/linkedin/download-updated-sheet' : null,
                });
            }
            catch (error) {
                return next(error);
            }
        },
        async downloadUpdatedSheet(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const file = await service.getLatestUpdatedSheet(userId);
                if (!file || !file.buffer) {
                    return res.status(404).json({ error: 'No updated sheet available for download' });
                }
                res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.filename)}"`);
                res.setHeader('Content-Type', file.contentType || 'application/octet-stream');
                return res.send(file.buffer);
            }
            catch (error) {
                return next(error);
            }
        },
        async listRequests(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                return res.json(await service.listRequests(userId));
            }
            catch (error) {
                return next(error);
            }
        },
        clearQueue(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const result = service.clearQueue(userId);
                return res.json({ message: 'Queue cleared successfully', ...result });
            }
            catch (error) {
                return next(error);
            }
        },
        async listSentRequests(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const sentRequests = await service.listSentRequests(userId);
                return res.json({ sentRequests });
            }
            catch (error) {
                return next(error);
            }
        },
        async sendRequest(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const request = await service.sendRequest(String(req.params.id), {
                    messageText: req.body?.messageText,
                    userId,
                });
                automationService?.incrementSentCount(userId);
                return res.json({ request, ...(await service.listRequests(userId)) });
            }
            catch (error) {
                return next(error);
            }
        },
        async startAutomation(req, res, next) {
            try {
                if (!automationService) {
                    return res.status(503).json({ error: 'Automation service is not initialized' });
                }
                const userId = req.user?.id || 'usr_default';
                const acc = await linkedinRepository.getUserAccount(userId);
                if (!acc || !acc.account_id) {
                    return res.status(400).json({
                        error: 'Please connect your LinkedIn account first before starting automation.',
                    });
                }
                const body = (req.body || {});
                const status = await automationService.start({
                    companyMessageText: body.companyMessageText,
                    initialDelayMs: body.initialDelayMs,
                    userId,
                });
                return res.json(status);
            }
            catch (error) {
                return next(error);
            }
        },
        stopAutomation(req, res, next) {
            try {
                if (!automationService) {
                    return res.status(503).json({ error: 'Automation service is not initialized' });
                }
                const userId = req.user?.id || 'usr_default';
                return res.json(automationService.stop(userId));
            }
            catch (error) {
                return next(error);
            }
        },
        async getAutomationStatus(req, res, next) {
            try {
                if (!automationService) {
                    return res.json({ isRunning: false, statusText: 'Automation unavailable' });
                }
                const userId = req.user?.id || 'usr_default';
                await automationService.syncSentTodayFromDb(userId);
                return res.json(automationService.getStatus(userId));
            }
            catch (error) {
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
            }
            catch (error) {
                return next(error);
            }
        },
        async listHistory(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const filters = {
                    search: typeof req.query.search === 'string' ? req.query.search : undefined,
                    type: typeof req.query.type === 'string' ? req.query.type : undefined,
                    status: typeof req.query.status === 'string' ? req.query.status : undefined,
                };
                const records = await service.listHistory(filters, userId);
                const stats = await service.getHistoryStats(userId);
                return res.json({ records, stats });
            }
            catch (error) {
                return next(error);
            }
        },
        async syncHistory(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const result = await service.syncOutreachStatuses(userId);
                const stats = await service.getHistoryStats(userId);
                return res.json({
                    message: `Synced successfully. ${result.updatedCount || 0} status(es) updated.`,
                    stats,
                });
            }
            catch (error) {
                return next(error);
            }
        },
        async connectWithApiKey(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const { apiKey, baseUrl: customBaseUrl } = (req.body || {});
                const cleanApiKey = String(apiKey || '').trim();
                const cleanBaseUrl = String(customBaseUrl || '').trim() || env.UNIPILE_BASE_URL || 'https://api.unipile.com/v2/';
                if (!cleanApiKey) {
                    return res.status(400).json({ error: 'Unipile API Key is required' });
                }
                const client = service.unipileClient || automationService?.unipileClient;
                if (!client || typeof client.createHostedAuthLink !== 'function') {
                    return res.status(503).json({ error: 'Unipile integration is not configured' });
                }
                if (typeof client.listAccounts === 'function') {
                    const accList = await client.listAccounts({
                        apiKey: cleanApiKey,
                        baseUrl: cleanBaseUrl,
                        throwOnAuthError: true,
                    });
                    const accounts = Array.isArray(accList) ? accList : [];
                    const liveLinkedInAcc = accounts.find((a) => {
                        const p = String(a.provider || a.type || a.account_type || '').toUpperCase();
                        const s = String(a.status || '').toLowerCase();
                        const isLi = p.includes('LINKEDIN') || p === '' || !a.provider;
                        const isOk = ['running', 'ok', 'connected', 'creating', 'connecting', 'valid', 'syncing'].includes(s);
                        return isLi && isOk;
                    });
                    if (liveLinkedInAcc?.id) {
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
                await linkedinRepository.saveUserAccount(userId, {
                    accountId: null,
                    apiKey: cleanApiKey,
                    baseUrl: cleanBaseUrl,
                    provider: 'LINKEDIN',
                    status: 'PENDING',
                });
                const host = req.get('host') || 'localhost:3000';
                const protocol = req.protocol || 'http';
                const appBaseUrl = `${protocol}://${host}`;
                const frontendBaseUrl = (env.FRONTEND_URL || appBaseUrl).replace(/\/+$/, '');
                const linkData = await client.createHostedAuthLink({
                    name: userId,
                    apiKey: cleanApiKey,
                    baseUrl: cleanBaseUrl,
                    redirectUri: `${frontendBaseUrl}/linkedin`,
                    successRedirectUrl: `${frontendBaseUrl}/linkedin`,
                    failureRedirectUrl: `${frontendBaseUrl}/linkedin?connection=failed`,
                    notifyUrl: `${appBaseUrl}/api/linkedin/webhook`,
                });
                return res.json({ connected: false, ...linkData });
            }
            catch (error) {
                return next(error);
            }
        },
        async getConnectLink(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const client = service.unipileClient || automationService?.unipileClient;
                if (!client || typeof client.createHostedAuthLink !== 'function') {
                    return res.status(503).json({ error: 'Unipile integration is not configured' });
                }
                const userAccount = await linkedinRepository.getUserAccount(userId);
                const activeApiKey = userAccount?.api_key || env.UNIPILE_API_KEY;
                const activeBaseUrl = userAccount?.base_url || env.UNIPILE_BASE_URL || 'https://api.unipile.com/v2/';
                if (!activeApiKey) {
                    return res.status(400).json({ error: 'Please enter your Unipile API key to connect LinkedIn.' });
                }
                const host = req.get('host') || 'localhost:3000';
                const protocol = req.protocol || 'http';
                const baseUrl = `${protocol}://${host}`;
                const frontendBaseUrl = (env.FRONTEND_URL || baseUrl).replace(/\/+$/, '');
                const linkData = await client.createHostedAuthLink({
                    name: userId,
                    apiKey: activeApiKey,
                    baseUrl: activeBaseUrl,
                    redirectUri: `${frontendBaseUrl}/linkedin`,
                    successRedirectUrl: `${frontendBaseUrl}/linkedin`,
                    failureRedirectUrl: `${frontendBaseUrl}/linkedin?connection=failed`,
                    notifyUrl: `${baseUrl}/api/linkedin/webhook`,
                });
                return res.json(linkData);
            }
            catch (error) {
                return next(error);
            }
        },
        async getAccountStatus(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const userAccount = await linkedinRepository.getUserAccount(userId);
                const activeApiKey = userAccount?.api_key || env.UNIPILE_API_KEY || null;
                const activeBaseUrl = userAccount?.base_url || env.UNIPILE_BASE_URL || 'https://api.unipile.com/v2/';
                const client = service.unipileClient || automationService?.unipileClient;
                if (userAccount?.account_id) {
                    let isLiveConnected = userAccount.status === 'CONNECTED';
                    if (client && typeof client.getAccount === 'function') {
                        try {
                            const liveAcc = (await client.getAccount(userAccount.account_id, {
                                apiKey: activeApiKey,
                                baseUrl: activeBaseUrl,
                            }));
                            const s = String(liveAcc?.status || '').toLowerCase();
                            isLiveConnected = ['running', 'ok', 'connected', 'valid', 'creating', 'connecting', 'syncing'].includes(s);
                            if (liveAcc?.name) {
                                userAccount.account_name = liveAcc.name;
                                await linkedinRepository.saveUserAccount(userId, {
                                    accountId: userAccount.account_id,
                                    status: isLiveConnected ? 'CONNECTED' : 'DISCONNECTED',
                                    accountName: liveAcc.name,
                                });
                            }
                        }
                        catch {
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
                if (activeApiKey && client && typeof client.listAccounts === 'function') {
                    try {
                        const accList = await client.listAccounts({ apiKey: activeApiKey, baseUrl: activeBaseUrl });
                        const liveLinkedInAcc = accList.find((a) => {
                            const p = String(a.provider || a.type || a.account_type || '').toUpperCase();
                            const s = String(a.status || '').toLowerCase();
                            const isLi = p.includes('LINKEDIN') || p === '' || !a.provider;
                            const isOk = ['running', 'ok', 'connected', 'creating', 'connecting', 'valid', 'syncing'].includes(s);
                            return isLi && isOk;
                        });
                        if (liveLinkedInAcc?.id) {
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
                    }
                    catch {
                        // Ignore
                    }
                }
                const envAccountId = env.UNIPILE_ACCOUNT_ID;
                if (envAccountId && /^acc_.+$/.test(envAccountId)) {
                    let isLiveConnected = false;
                    if (client && typeof client.getAccount === 'function') {
                        try {
                            const liveAcc = (await client.getAccount(envAccountId, {
                                apiKey: activeApiKey,
                                baseUrl: activeBaseUrl,
                            }));
                            const s = String(liveAcc?.status || '').toLowerCase();
                            isLiveConnected = ['running', 'ok', 'connected'].includes(s);
                        }
                        catch {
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
            }
            catch (error) {
                return next(error);
            }
        },
        async connectAccountCallback(req, res, next) {
            try {
                const body = (req.body || {});
                const accountId = (body.account_id || body.accountId);
                const targetUserId = body.name || req.user?.id || 'usr_default';
                const rawStatus = String(body.status || 'CONNECTED').toUpperCase();
                const isSuccess = ['CREATION_SUCCESS', 'RECONNECTED', 'CONNECTED', 'OK'].includes(rawStatus);
                if (!accountId) {
                    return res.status(400).json({ error: 'account_id is required' });
                }
                const saved = await linkedinRepository.saveUserAccount(targetUserId, {
                    accountId,
                    status: isSuccess ? 'CONNECTED' : rawStatus,
                    accountName: (body.account_name || body.accountName) || null,
                });
                return res.json({ message: 'LinkedIn account connected successfully', account: saved });
            }
            catch (error) {
                return next(error);
            }
        },
        async disconnectAccount(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const userAccount = await linkedinRepository.getUserAccount(userId);
                const accountId = userAccount?.account_id || env.UNIPILE_ACCOUNT_ID;
                const activeApiKey = userAccount?.api_key || env.UNIPILE_API_KEY;
                const activeBaseUrl = userAccount?.base_url || env.UNIPILE_BASE_URL || 'https://api.unipile.com/v2/';
                const client = service.unipileClient || automationService?.unipileClient;
                if (accountId && client && typeof client.deleteAccount === 'function') {
                    await client.deleteAccount(accountId, { apiKey: activeApiKey, baseUrl: activeBaseUrl }).catch(() => { });
                }
                await linkedinRepository.deleteUserAccount(userId);
                return res.json({ message: 'LinkedIn account disconnected successfully' });
            }
            catch (error) {
                return next(error);
            }
        },
        async searchLeads(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const body = (req.body || {});
                const result = await service.searchLeadsFromUrl({ ...body, userId });
                return res.json(result);
            }
            catch (error) {
                return next(error);
            }
        },
        async queueLeads(req, res, next) {
            try {
                const userId = req.user?.id || 'usr_default';
                const leads = req.body?.leads || [];
                const result = await service.addLeadsToQueue(leads, userId);
                const parts = [];
                if (result.addedCount > 0)
                    parts.push(`${result.addedCount} lead(s) added to queue`);
                if (result.alreadySentSkippedCount > 0)
                    parts.push(`${result.alreadySentSkippedCount} already sent in past (skipped)`);
                if (result.skipped > 0)
                    parts.push(`${result.skipped} already in queue (skipped)`);
                if (!parts.length)
                    parts.push('0 new leads added');
                return res.status(201).json({ message: parts.join('; '), ...result });
            }
            catch (error) {
                return next(error);
            }
        },
    };
}
