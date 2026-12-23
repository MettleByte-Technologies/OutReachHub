const express = require('express');
const { pool, toUuid } = require('../../config/db');
const { suppressLead, getSuppressedMap } = require('./suppression.store');

function createLeadsRouter() {
  const router = express.Router();

  router.post('/suppress', async (req, res, next) => {
    try {
      const userId = req.user?.id || 'usr_default';
      const { email = '', linkedinSlug = '', reason = 'Replied' } = req.body || {};
      if (!email && !linkedinSlug) {
        return res.status(400).json({ error: 'Email or LinkedIn slug is required.' });
      }
      const saved = await suppressLead({ userId, email, linkedinSlug, reason });
      res.status(201).json({ message: `Lead marked as ${saved.reason}.`, ...saved });
    } catch (err) {
      next(err);
    }
  });

  router.post('/link', async (req, res, next) => {
    try {
      const userId = toUuid(req.user?.id || 'usr_default');
      const userEmail = req.user?.email || null;
      const email = String(req.body?.email || '').trim().toLowerCase();
      const linkedinSlug = String(req.body?.linkedinSlug || '').trim().toLowerCase();
      if (!email || !linkedinSlug) {
        return res.status(400).json({ error: 'Both email and linkedinSlug are required.' });
      }
      await pool.query(
        `INSERT INTO lead_links (user_id, email, linkedin_slug)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, email, linkedin_slug) DO NOTHING`,
        [userId, email, linkedinSlug]
      );
      res.status(201).json({ message: 'Leads linked successfully.' });
    } catch (err) {
      next(err);
    }
  });

  router.get('/tracker', async (req, res, next) => {
    try {
      const userId = toUuid(req.user?.id || 'usr_default');
      const userEmail = req.user?.email || null;
      const search = String(req.query.search || '').trim().toLowerCase();
      const emailFilter = String(req.query.emailStatus || 'all');
      const linkedinFilter = String(req.query.linkedinStatus || 'all');

      const [emailRes, liHistRes, liReqRes, linksRes, suppressed] = await Promise.all([
        pool.query(
          `SELECT s.recipient, COALESCE(s.from_email, (SELECT c.from_email FROM campaigns c WHERE c.id = s.campaign_id LIMIT 1)) AS from_email, s.subject, s.sent_at, s.campaign_id, s.step_number,
                  COALESCE(s.source_name, (SELECT c.source_name FROM campaigns c WHERE c.id = s.campaign_id LIMIT 1), 'Manual') AS source_name,
                  COALESCE(s.body, (SELECT cs.body FROM campaign_steps cs WHERE cs.campaign_id = s.campaign_id AND cs.step_number = s.step_number LIMIT 1)) AS step_body,
                  MAX(CASE WHEN e.event_type = 'email.delivered' THEN e.occurred_at END) AS delivered_at,
                  MAX(CASE WHEN e.event_type = 'email.opened' THEN e.occurred_at END) AS opened_at,
                  MAX(CASE WHEN e.event_type = 'email.clicked' THEN e.occurred_at END) AS clicked_at,
                  MAX(CASE WHEN e.event_type = 'email.complained' THEN e.occurred_at END) AS complained_at
           FROM email_sends s
           LEFT JOIN email_events e ON e.resend_id = s.resend_id
           WHERE (
             s.user_id = $1
             OR ($2::VARCHAR IS NOT NULL AND LOWER(s.user_email) = LOWER($2))
           )
           GROUP BY s.id, s.recipient, s.from_email, s.subject, s.sent_at, s.campaign_id, s.step_number, s.body, s.source_name
           ORDER BY s.sent_at DESC`,
          [userId, userEmail]
        ).catch(() => ({ rows: [] })),
        pool.query(
          `SELECT public_identifier, profile_url, status, sent_at
           FROM linkedin_outreach_history
           WHERE user_id = $1
           ORDER BY sent_at DESC`,
          [userId]
        ).catch(() => ({ rows: [] })),
        pool.query(
          `SELECT public_identifier, profile_url, status, created_at
           FROM linkedin_requests
           WHERE user_id = $1
           ORDER BY created_at DESC`,
          [userId]
        ).catch(() => ({ rows: [] })),
        pool.query(
          `SELECT email, linkedin_slug FROM lead_links WHERE user_id = $1`,
          [userId]
        ).catch(() => ({ rows: [] })),
        getSuppressedMap(userId),
      ]);

      const emailToSlug = new Map();
      const slugToEmail = new Map();
      for (const link of linksRes.rows) {
        const em = String(link.email || '').trim().toLowerCase();
        const sl = String(link.linkedin_slug || '').trim().toLowerCase();
        if (em && sl) {
          emailToSlug.set(em, sl);
          slugToEmail.set(sl, em);
        }
      }

      const emailRows = [];
      for (const row of emailRes.rows) {
        const addr = String(row.recipient || '').trim().toLowerCase();
        if (!addr) continue;
        let emailStatus = 'Sent';
        if (row.complained_at) emailStatus = 'Complained';
        else if (row.clicked_at) emailStatus = 'Clicked';
        else if (row.opened_at) emailStatus = 'Opened';
        else if (row.delivered_at) emailStatus = 'Delivered';
        emailRows.push({
          addr,
          email: row.recipient,
          fromEmail: row.from_email || '',
          emailStatus,
          campaignId: row.campaign_id || null,
          stepNumber: row.step_number || null,
          sourceName: row.source_name || 'Manual',
          subject: row.subject || '',
          body: row.step_body || '',
          lastActivityAt: row.clicked_at || row.opened_at || row.delivered_at || row.sent_at,
        });
      }

      const liBySlug = new Map();
      for (const row of liHistRes.rows) {
        const slug = String(row.public_identifier || '').trim().toLowerCase();
        if (!slug || liBySlug.has(slug)) continue;
        liBySlug.set(slug, {
          linkedin: row.public_identifier || row.profile_url,
          linkedinUrl: row.profile_url || '',
          linkedinStatus: row.status || 'Sent',
          lastActivityAt: row.sent_at,
        });
      }
      for (const row of liReqRes.rows) {
        const slug = String(row.public_identifier || '').trim().toLowerCase();
        if (!slug || liBySlug.has(slug)) continue;
        liBySlug.set(slug, {
          linkedin: row.public_identifier || row.profile_url,
          linkedinUrl: row.profile_url || '',
          linkedinStatus: row.status === 'sent' ? 'Sent' : 'Queued',
          lastActivityAt: row.created_at,
        });
      }

      const [campRes, campSentRes] = await Promise.all([
        pool.query(
          `SELECT LOWER(e.email) AS addr, c.id AS campaign_id, c.name AS campaign_name, c.status AS campaign_status, e.status AS enrollment_status,
                  (SELECT COUNT(*)::int FROM campaign_steps cs WHERE cs.campaign_id = c.id) AS total_steps
           FROM campaign_enrollments e
           JOIN campaigns c ON c.id = e.campaign_id
           WHERE c.user_id = $1
           ORDER BY e.created_at DESC`,
          [toUuid(userId)]
        ).catch(() => ({ rows: [] })),
        pool.query(
          `SELECT LOWER(recipient) AS addr, campaign_id, COUNT(*)::int AS cnt
           FROM email_sends
           WHERE user_id = $1 AND campaign_id IS NOT NULL
           GROUP BY LOWER(recipient), campaign_id`,
          [toUuid(userId)]
        ).catch(() => ({ rows: [] })),
      ]);

      const campSentMap = new Map();
      for (const r of campSentRes.rows) {
        campSentMap.set(`${r.addr}::${r.campaign_id}`, r.cnt);
      }
      const campByKey = new Map();
      for (const r of campRes.rows) {
        const key = `${r.addr}::${r.campaign_id}`;
        if (!campByKey.has(key)) {
          campByKey.set(key, {
            campaignName: r.campaign_name,
            campaignStatus: r.campaign_status,
            enrollmentStatus: r.enrollment_status,
            campaignEmailsSent: campSentMap.get(key) || 0,
            campaignTotalSteps: r.total_steps || 0,
          });
        }
      }

      const items = [];
      const consumedSlugs = new Set();

      for (const emData of emailRows) {
        const linkedSlug = emailToSlug.get(emData.addr);
        const liData = linkedSlug ? liBySlug.get(linkedSlug) : null;
        if (linkedSlug && liData) consumedSlugs.add(linkedSlug);

        const emTime = new Date(emData.lastActivityAt || 0).getTime();
        const liTime = liData ? new Date(liData.lastActivityAt || 0).getTime() : 0;
        const supEmailInfo = suppressed.byEmailInfo?.get(emData.addr);
        const appliedEmailSup = supEmailInfo && supEmailInfo.at >= emTime ? supEmailInfo.reason : null;
        const campInfo = emData.campaignId ? campByKey.get(`${emData.addr}::${emData.campaignId}`) : null;
        items.push({
          contact: emData.email,
          email: emData.email,
          fromEmail: emData.fromEmail || '',
          emailStatus: appliedEmailSup || emData.emailStatus,
          emailSource: campInfo ? 'Campaign' : 'One-time',
          campaignName: campInfo?.campaignName || '',
          campaignStatus: campInfo?.campaignStatus || '',
          campaignEmailsSent: campInfo?.campaignEmailsSent || 0,
          campaignTotalSteps: campInfo?.campaignTotalSteps || 0,
          stepNumber: emData.stepNumber || null,
          sourceName: emData.sourceName || 'Manual',
          linkedin: liData ? liData.linkedin : '',
          linkedinUrl: liData ? liData.linkedinUrl : '',
          linkedinStatus: liData ? (suppressed.bySlug.get(linkedSlug) || liData.linkedinStatus) : '—',
          subject: emData.subject,
          body: emData.body || '',
          lastActivityAt: liTime > emTime ? liData.lastActivityAt : emData.lastActivityAt,
        });
      }

      for (const [slug, liData] of liBySlug.entries()) {
        if (consumedSlugs.has(slug)) continue;
        items.push({
          contact: liData.linkedin,
          email: '',
          emailStatus: '—',
          linkedin: liData.linkedin,
          linkedinUrl: liData.linkedinUrl,
          linkedinStatus: suppressed.bySlug.get(slug) || liData.linkedinStatus,
          subject: '',
          lastActivityAt: liData.lastActivityAt,
        });
      }

      const filtered = items
        .filter((item) => {
          if (search) {
            const hay = `${item.contact} ${item.email} ${item.linkedin} ${item.subject}`.toLowerCase();
            if (!hay.includes(search)) return false;
          }
          if (emailFilter !== 'all' && item.emailStatus !== emailFilter) return false;
          if (linkedinFilter !== 'all' && item.linkedinStatus !== linkedinFilter) return false;
          return true;
        })
        .sort((a, b) => new Date(b.lastActivityAt || 0) - new Date(a.lastActivityAt || 0));

      res.json({ leads: filtered });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createLeadsRouter };
