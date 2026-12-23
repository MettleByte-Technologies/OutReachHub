const { getAllFaqs } = require('./faq.repository');

/**
 * Returns FAQs grouped by category.
 */
async function getFaqsGrouped() {
  const rows = await getAllFaqs();

  // Group rows by category preserving sort order
  const grouped = {};
  for (const row of rows) {
    if (!grouped[row.category]) {
      grouped[row.category] = [];
    }
    grouped[row.category].push({
      id: row.id,
      question: row.question,
      answer: row.answer,
    });
  }

  // Return as array of { category, items }
  return Object.entries(grouped).map(([category, items]) => ({ category, items }));
}

module.exports = { getFaqsGrouped };
