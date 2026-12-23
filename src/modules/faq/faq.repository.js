const { pool } = require('../../config/db');

/**
 * Fetch all active FAQs ordered by sort_order.
 */
async function getAllFaqs() {
  const { rows } = await pool.query(`
    SELECT id, category, question, answer, sort_order
    FROM faqs
    WHERE is_active = TRUE
    ORDER BY sort_order ASC, created_at ASC
  `);
  return rows;
}

module.exports = { getAllFaqs };
