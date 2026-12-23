const { getFaqsGrouped } = require('./faq.service');

/**
 * GET /api/faq
 * Returns all active FAQs grouped by category.
 */
async function getFaqsHandler(req, res) {
  try {
    const faqs = await getFaqsGrouped();
    res.json({ faqs });
  } catch (err) {
    console.error('FAQ fetch error:', err.message);
    res.status(500).json({ error: 'Failed to load FAQs.' });
  }
}

module.exports = { getFaqsHandler };
