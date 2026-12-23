const express = require('express');
const multer = require('multer');
const RequestStore = require('./requestStore');
const OutreachHistoryStore = require('./outreachHistoryStore');
const { createLinkedInService } = require('./linkedin.service');
const { createLinkedInController } = require('./linkedin.controller');
const { createUnipileClient } = require('./unipile.client');
const { createAutomationService } = require('./automation.service');

function createLinkedInRouter(options = {}) {
  const router = express.Router();
  const store = options.store || new RequestStore();
  const historyStore = options.historyStore || new OutreachHistoryStore();
  const unipileClient = options.unipileClient || createUnipileClient();
  const service = options.service || createLinkedInService({ store, historyStore, unipileClient });
  const automationService = options.automationService !== undefined
    ? options.automationService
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
    fileFilter(req, file, callback) {
      if (/\.(xlsx|csv)$/i.test(file.originalname)) return callback(null, true);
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

  // ── Account Connection (Hosted Onboarding with UI API Key) ──
  router.post('/account/connect', controller.connectWithApiKey);
  router.get('/account/connect-link', controller.getConnectLink);
  router.get('/account/status', controller.getAccountStatus);
  router.post('/account/callback', controller.connectAccountCallback);
  router.post('/webhook', controller.connectAccountCallback);
  router.post('/account/disconnect', controller.disconnectAccount);

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    return res.status(statusCode).json({
      error: error.message || 'LinkedIn request failed',
      ...(error.retryAfterSeconds ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
    });
  });

  return router;
}

module.exports = createLinkedInRouter;
