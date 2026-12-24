import { Router } from 'express';
import multer from 'multer';
import { createAutomationService } from './automation.service.js';
import { createLinkedInController } from './linkedin.controller.js';
import { OutreachHistoryStore, RequestStore } from './linkedin.repo.js';
import { createLinkedInService } from './linkedin.service.js';
import { createUnipileClient } from './unipile.client.js';
export function createLinkedInRouter(options = {}) {
    const router = Router();
    const store = options.store || new RequestStore();
    const historyStore = options.historyStore || new OutreachHistoryStore();
    const unipileClient = options.unipileClient || createUnipileClient();
    const service = options.service || createLinkedInService({ store, historyStore, unipileClient });
    const automationService = options.automationService !== undefined
        ? options.automationService || undefined
        : createAutomationService({
            service,
            store,
            historyStore,
            unipileClient,
            config: options.automationConfig,
        });
    const controller = createLinkedInController(service, automationService);
    const upload = multer({
        storage: multer.memoryStorage(),
        limits: { fileSize: 5 * 1024 * 1024 },
        fileFilter(_req, file, callback) {
            if (/\.(xlsx|csv)$/i.test(file.originalname))
                return callback(null, true);
            return callback(Object.assign(new Error('Only .xlsx and .csv files are supported'), { statusCode: 400 }));
        },
    });
    router.post('/import', upload.single('file'), controller.importProfiles);
    router.get('/download-updated-sheet', controller.downloadUpdatedSheet);
    router.post('/leads/search', controller.searchLeads);
    router.post('/leads/queue', controller.queueLeads);
    router.get('/requests', controller.listRequests);
    router.post('/requests/clear', controller.clearQueue);
    router.get('/sent-requests', controller.listSentRequests);
    router.get('/history', controller.listHistory);
    router.post('/history/sync', controller.syncHistory);
    router.post('/requests/:id/send', controller.sendRequest);
    router.post('/automation/start', controller.startAutomation);
    router.post('/automation/stop', controller.stopAutomation);
    router.get('/automation/status', controller.getAutomationStatus);
    router.post('/cleanup-old-requests', controller.cleanupOldRequests);
    router.post('/account/connect', controller.connectWithApiKey);
    router.get('/account/connect-link', controller.getConnectLink);
    router.get('/account/status', controller.getAccountStatus);
    router.post('/account/callback', controller.connectAccountCallback);
    router.post('/webhook', controller.connectAccountCallback);
    router.post('/account/disconnect', controller.disconnectAccount);
    router.use((error, _req, res, next) => {
        if (res.headersSent)
            return next(error);
        const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
        return res.status(statusCode).json({
            error: error.message || 'LinkedIn request failed',
            ...(error.retryAfterSeconds ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
        });
    });
    return router;
}
