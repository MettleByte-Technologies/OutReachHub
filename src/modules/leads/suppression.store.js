const { pool, toUuid } = require('../../config/db');

async function suppressLead({ userId = 'usr_default', email = '', linkedinSlug = '', reason = 'Replied' } = {}) {
  const uid = toUuid(userId);
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanSlug = String(linkedinSlug || '').trim().toLowerCase();
  const cleanReason = String(reason || 'Replied').trim();

  if (!cleanEmail && !cleanSlug) return null;

  await pool.query(
    `INSERT INTO suppressed_leads (user_id, email, linkedin_slug, reason)
     VALUES ($1, $2, $3, $4)`,
    [uid, cleanEmail, cleanSlug, cleanReason]
  );

  if (cleanSlug) {
    await pool.query(
      `UPDATE linkedin_outreach_history SET status = $1, updated_at = NOW()
       WHERE user_id = $2 AND LOWER(public_identifier) = $3`,
      [cleanReason, uid, cleanSlug]
    ).catch(() => {});
    await pool.query(
      `DELETE FROM linkedin_queue WHERE user_id = $1 AND LOWER(public_identifier) = $2`,
      [uid, cleanSlug]
    ).catch(() => {});
  }

  return { email: cleanEmail, linkedinSlug: cleanSlug, reason: cleanReason };
}

async function getSuppressedMap(userId = 'usr_default') {
  const uid = toUuid(userId);
  const res = await pool.query(
    `SELECT email, linkedin_slug, reason, created_at FROM suppressed_leads WHERE user_id = $1 ORDER BY created_at DESC`,
    [uid]
  ).catch(() => ({ rows: [] }));

  const byEmail = new Map();
  const byEmailInfo = new Map();
  const bySlug = new Map();
  for (const row of res.rows) {
    if (row.email && !byEmail.has(row.email)) {
      byEmail.set(row.email, row.reason);
      byEmailInfo.set(row.email, { reason: row.reason, at: new Date(row.created_at || 0).getTime() });
    }
    if (row.linkedin_slug && !bySlug.has(row.linkedin_slug)) bySlug.set(row.linkedin_slug, row.reason);
  }
  return { byEmail, byEmailInfo, bySlug };
}

module.exports = { suppressLead, getSuppressedMap };
