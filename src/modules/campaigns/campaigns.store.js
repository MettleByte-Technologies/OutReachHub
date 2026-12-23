const crypto = require('crypto');
const { Resend } = require('resend');
const { pool, toUuid } = require('../../config/db');
const { getSuppressedMap } = require('../leads/suppression.store');

// In-memory Resend API keys per active campaign (with encrypted DB fallback)
const campaignApiKeys = new Map();

function getEncKey() {
  const secret = process.env.SESSION_SECRET || process.env.JWT_SECRET || 'outreach-hub-default-secret';
  return crypto.createHash('sha256').update(String(secret)).digest();
}

function encryptApiKey(plain) {
  if (!plain) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function decryptApiKey(payload) {
  if (!payload) return '';
  try {
    const [ivHex, tagHex, encHex] = String(payload).split(':');
    if (!ivHex || !tagHex || !encHex) return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncKey(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

function personalizeText(template = '', contact = {}) {
  return String(template || '')
    .replace(/\{\{\s*first_name\s*\}\}/gi, contact.first_name || contact.firstName || '')
    .replace(/\{\{\s*last_name\s*\}\}/gi, contact.last_name || contact.lastName || '')
    .replace(/\{\{\s*email\s*\}\}/gi, contact.email || '')
    .replace(/\{\{\s*company_name\s*\}\}/gi, contact.company_name || contact.companyName || '');
}

async function createCampaign({
  userId = 'usr_default',
  userEmail = null,
  name,
  type = 'sequence',
  fromEmail,
  displayName = '',
  startAt = null,
  steps = [],
  contacts = [],
  apiKey = '',
  sourceName = 'Manual',
}) {
  const uid = toUuid(userId);
  const startDate = startAt ? new Date(startAt) : new Date();
  const status = 'Active';

  const campRes = await pool.query(
    `INSERT INTO campaigns (user_id, name, type, from_email, display_name, status, start_at, api_key_enc, source_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [uid, name.trim(), type, fromEmail, displayName, status, startDate, encryptApiKey(apiKey), sourceName || 'Manual']
  );
  const campaign = campRes.rows[0];

  if (apiKey) {
    campaignApiKeys.set(campaign.id, { apiKey, userEmail });
  }

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    await pool.query(
      `INSERT INTO campaign_steps (campaign_id, step_number, subject, body, delay_days, delay_hours, delay_minutes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        campaign.id,
        i + 1,
        String(s.subject || '').trim(),
        String(s.body || ''),
        Math.max(0, parseInt(s.delayDays || 0, 10) || 0),
        Math.max(0, parseInt(s.delayHours || 0, 10) || 0),
        Math.max(0, parseInt(s.delayMinutes || 0, 10) || 0),
      ]
    );
  }

  const seenEmails = new Set();
  for (const c of contacts) {
    const email = String(typeof c === 'string' ? c : c.email || '').trim().toLowerCase();
    if (!email || seenEmails.has(email)) continue;
    seenEmails.add(email);
    await pool.query(
      `INSERT INTO campaign_enrollments (campaign_id, user_id, email, first_name, last_name, company_name, current_step, status, next_send_at)
       VALUES ($1, $2, $3, $4, $5, $6, 1, 'scheduled', $7)`,
      [
        campaign.id,
        uid,
        email,
        String(c.firstName || c.first_name || ''),
        String(c.lastName || c.last_name || ''),
        String(c.companyName || c.company_name || ''),
        startDate,
      ]
    );
  }

  if (startDate.getTime() <= Date.now() + 5000 && apiKey) {
    await processDueEnrollments();
  }

  return campaign;
}

async function listCampaigns(userId = 'usr_default') {
  const uid = toUuid(userId);
  const res = await pool.query(
    `SELECT c.*,
       (SELECT COUNT(*)::int FROM campaign_enrollments e WHERE e.campaign_id = c.id) AS contact_count,
       (SELECT COUNT(*)::int FROM email_sends s WHERE s.campaign_id = c.id) AS sent_count,
       (SELECT COUNT(*)::int FROM campaign_enrollments e WHERE e.campaign_id = c.id AND e.status = 'scheduled') AS scheduled_count
     FROM campaigns c
     WHERE c.user_id = $1
     ORDER BY c.created_at DESC`,
    [uid]
  );
  return res.rows;
}

async function getCampaignDetails(userId = 'usr_default', campaignId) {
  const uid = toUuid(userId);
  const campRes = await pool.query('SELECT * FROM campaigns WHERE id = $1 AND user_id = $2', [campaignId, uid]);
  if (!campRes.rows.length) return null;
  const campaign = campRes.rows[0];

  const [stepsRes, enrollRes, statsRes] = await Promise.all([
    pool.query('SELECT * FROM campaign_steps WHERE campaign_id = $1 ORDER BY step_number ASC', [campaignId]),
    pool.query('SELECT * FROM campaign_enrollments WHERE campaign_id = $1 ORDER BY created_at ASC', [campaignId]),
    pool.query(
      `SELECT
         COUNT(DISTINCT s.resend_id)::int AS total_sent,
         COUNT(DISTINCT CASE WHEN ev.event_type = 'email.delivered' THEN s.resend_id END)::int AS delivered,
         COUNT(DISTINCT CASE WHEN ev.event_type = 'email.opened' THEN s.resend_id END)::int AS opened,
         COUNT(DISTINCT CASE WHEN ev.event_type = 'email.clicked' THEN s.resend_id END)::int AS clicked,
         COUNT(DISTINCT CASE WHEN ev.event_type = 'email.complained' THEN s.resend_id END)::int AS complained
       FROM email_sends s
       LEFT JOIN email_events ev ON ev.resend_id = s.resend_id
       WHERE s.campaign_id = $1`,
      [campaignId]
    ),
  ]);

  const st = statsRes.rows[0] || { total_sent: 0, delivered: 0, opened: 0, clicked: 0, complained: 0 };
  const totalContacts = enrollRes.rows.length;
  const completedContacts = enrollRes.rows.filter((e) => e.status === 'completed').length;

  return {
    campaign,
    steps: stepsRes.rows,
    enrollments: enrollRes.rows,
    analytics: {
      totalContacts,
      totalSent: st.total_sent,
      delivered: st.delivered,
      opened: st.opened,
      clicked: st.clicked,
      complained: st.complained,
      openRate: st.total_sent > 0 ? Math.round((st.opened / st.total_sent) * 100) : 0,
      clickRate: st.total_sent > 0 ? Math.round((st.clicked / st.total_sent) * 100) : 0,
      completionRate: totalContacts > 0 ? Math.round((completedContacts / totalContacts) * 100) : 0,
    },
  };
}

async function updateCampaignStatus(userId, campaignId, status) {
  const uid = toUuid(userId);
  const res = await pool.query(
    'UPDATE campaigns SET status = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3 RETURNING *',
    [status, campaignId, uid]
  );
  return res.rows[0] || null;
}

async function duplicateCampaign(userId, campaignId) {
  const details = await getCampaignDetails(userId, campaignId);
  if (!details) return null;
  const { campaign, steps } = details;
  return createCampaign({
    userId,
    name: `${campaign.name} (Copy)`,
    type: campaign.type,
    fromEmail: campaign.from_email,
    displayName: campaign.display_name,
    steps: steps.map((s) => ({
      subject: s.subject,
      body: s.body,
      delayDays: s.delay_days,
      delayHours: s.delay_hours,
    })),
    contacts: [],
  });
}

async function deleteCampaign(userId, campaignId) {
  const uid = toUuid(userId);
  campaignApiKeys.delete(campaignId);
  const res = await pool.query('DELETE FROM campaigns WHERE id = $1 AND user_id = $2', [campaignId, uid]);
  return res.rowCount > 0;
}

async function processDueEnrollments() {
  const dueRes = await pool.query(
    `SELECT e.*, c.from_email, c.display_name, c.user_id AS camp_user_id, c.api_key_enc
     FROM campaign_enrollments e
     JOIN campaigns c ON c.id = e.campaign_id
     WHERE c.status = 'Active' AND e.status = 'scheduled' AND e.next_send_at <= NOW()
     LIMIT 50`
  ).catch(() => ({ rows: [] }));

  for (const enrollment of dueRes.rows) {
    const memCreds = campaignApiKeys.get(enrollment.campaign_id);
    const apiKey = memCreds?.apiKey || decryptApiKey(enrollment.api_key_enc) || process.env.RESEND_API_KEY;
    if (!apiKey) continue;
    const creds = { apiKey, userEmail: memCreds?.userEmail || null };

    const suppressed = await getSuppressedMap(enrollment.camp_user_id);
    if (suppressed.byEmail.has(enrollment.email.toLowerCase())) {
      await pool.query("UPDATE campaign_enrollments SET status = 'stopped' WHERE id = $1", [enrollment.id]);
      continue;
    }

    const stepRes = await pool.query(
      'SELECT * FROM campaign_steps WHERE campaign_id = $1 AND step_number = $2',
      [enrollment.campaign_id, enrollment.current_step]
    );
    if (!stepRes.rows.length) {
      await pool.query("UPDATE campaign_enrollments SET status = 'completed' WHERE id = $1", [enrollment.id]);
      continue;
    }
    const step = stepRes.rows[0];
    const resend = new Resend(creds.apiKey);
    const fromHeader = enrollment.display_name
      ? `${enrollment.display_name} <${enrollment.from_email}>`
      : enrollment.from_email;

    try {
      const { data, error } = await resend.emails.send({
        from: fromHeader,
        to: [enrollment.email],
        subject: personalizeText(step.subject, enrollment),
        html: personalizeText(step.body, enrollment),
      });
      if (error || !data?.id) continue;

      await pool.query(
        `INSERT INTO email_sends (resend_id, recipient, subject, user_id, user_email, from_email, campaign_id, step_number)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (resend_id) DO NOTHING`,
        [
          data.id,
          enrollment.email,
          personalizeText(step.subject, enrollment),
          enrollment.camp_user_id,
          creds.userEmail || null,
          enrollment.from_email,
          enrollment.campaign_id,
          step.step_number,
        ]
      );

      const nextStepRes = await pool.query(
        'SELECT * FROM campaign_steps WHERE campaign_id = $1 AND step_number = $2',
        [enrollment.campaign_id, enrollment.current_step + 1]
      );
      if (nextStepRes.rows.length) {
        const nextStep = nextStepRes.rows[0];
        const delayMs = (((nextStep.delay_days || 0) * 24 + (nextStep.delay_hours || 0)) * 60 + (nextStep.delay_minutes || 0)) * 60 * 1000;
        const nextSendAt = new Date(Date.now() + delayMs);
        await pool.query(
          `UPDATE campaign_enrollments SET current_step = $1, last_sent_at = NOW(), next_send_at = $2 WHERE id = $3`,
          [enrollment.current_step + 1, nextSendAt, enrollment.id]
        );
      } else {
        await pool.query(
          `UPDATE campaign_enrollments SET status = 'completed', last_sent_at = NOW() WHERE id = $1`,
          [enrollment.id]
        );
        const rem = await pool.query(
          `SELECT 1 FROM campaign_enrollments WHERE campaign_id = $1 AND status = 'scheduled' LIMIT 1`,
          [enrollment.campaign_id]
        );
        if (!rem.rows.length) {
          await pool.query(
            `UPDATE campaigns SET status = 'Completed', updated_at = NOW() WHERE id = $1 AND status = 'Active'`,
            [enrollment.campaign_id]
          );
        }
      }
    } catch {}
  }
}

async function updateScheduledStep(userId, campaignId, stepNumber, { subject, body, nextSendAt } = {}) {
  const uid = toUuid(userId);
  const owned = await pool.query(`SELECT id FROM campaigns WHERE id = $1 AND user_id = $2`, [campaignId, uid]);
  if (!owned.rows.length) return false;

  if (typeof subject === 'string' || typeof body === 'string') {
    await pool.query(
      `UPDATE campaign_steps
       SET subject = COALESCE($1, subject), body = COALESCE($2, body)
       WHERE campaign_id = $3 AND step_number = $4`,
      [typeof subject === 'string' ? subject.trim() : null, typeof body === 'string' ? body : null, campaignId, Number(stepNumber)]
    );
  }
  if (nextSendAt) {
    const dt = new Date(nextSendAt);
    if (!Number.isNaN(dt.getTime())) {
      await pool.query(
        `UPDATE campaign_enrollments
         SET next_send_at = $1
         WHERE campaign_id = $2 AND current_step = $3 AND status = 'scheduled'`,
        [dt.toISOString(), campaignId, Number(stepNumber)]
      );
    }
  }
  return true;
}

module.exports = {
  createCampaign,
  listCampaigns,
  getCampaignDetails,
  updateCampaignStatus,
  updateScheduledStep,
  duplicateCampaign,
  deleteCampaign,
  processDueEnrollments,
  personalizeText,
};
