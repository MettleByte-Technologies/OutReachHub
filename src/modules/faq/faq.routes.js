const express = require('express');
const { getFaqsHandler } = require('./faq.controller');

/**
 * Public router for FAQ data.
 * No authentication required — FAQs are visible to all visitors.
 */
function createFaqRouter() {
  const router = express.Router();

  // GET /api/faq — returns all active FAQs grouped by category
  router.get('/', getFaqsHandler);

  return router;
}

module.exports = createFaqRouter;
