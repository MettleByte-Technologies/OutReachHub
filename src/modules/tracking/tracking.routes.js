const express = require('express');
const {
  webhookHandler,
  getTrackingEmailsHandler,
  getTrackingStatsHandler,
} = require('./tracking.controller');

/**
 * Express router for Resend incoming webhook and tracking analytics
 */
function createTrackingRouter({ requireAuth }) {
  const router = express.Router();

  // ── POST /api/webhook (Public endpoint called by Resend cloud) ──────────────
  router.post('/webhook', webhookHandler);

  // ── GET /api/tracking & /api/tracking/emails (Protected sent emails list) ───
  router.get(['/tracking', '/tracking/emails'], requireAuth, getTrackingEmailsHandler);

  // ── GET /api/tracking/stats (Protected KPI summary) ─────────────────────────
  router.get('/tracking/stats', requireAuth, getTrackingStatsHandler);

  return router;
}

module.exports = createTrackingRouter;
