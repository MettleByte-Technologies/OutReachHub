const { pool, toUuid } = require('../../config/db');
const linkedinRepository = require('../linkedin/linkedin.repository');

const GUIDE_STEPS = {
  linkedin: ['connect', 'leads', 'send', 'history'],
  email: ['sender', 'domain', 'webhook', 'recipients', 'compose', 'tracking'],
};

function firstIncomplete(steps, order) {
  for (let i = 0; i < order.length; i++) {
    if (!steps[order[i]]) return i + 1;
  }
  return 1;
}

class OnboardingService {
  constructor({ authStore = null, linkedinStore = null, linkedinHistoryStore = null } = {}) {
    this.authStore = authStore;
    this.linkedinStore = linkedinStore;
    this.linkedinHistoryStore = linkedinHistoryStore;
    this.memoryProgress = new Map();
  }

  _memKey(userId, guide) {
    return `${toUuid(userId)}:${guide}`;
  }

  async getManualProgress(userId) {
    const uid = toUuid(userId);
    const result = {
      linkedin: {},
      email: {},
      latestTimestamps: { linkedin: null, email: null },
    };

    // Seed from memory fallback first
    ['linkedin', 'email'].forEach(guide => {
      const mem = this.memoryProgress.get(this._memKey(uid, guide));
      if (mem) {
        for (const [k, ts] of mem.entries()) {
          result[guide][k] = ts;
          if (!result.latestTimestamps[guide] || ts > result.latestTimestamps[guide]) {
            result.latestTimestamps[guide] = ts;
          }
        }
      }
    });

    if (pool && typeof pool.query === 'function') {
      try {
        const { rows } = await pool.query(
          'SELECT guide, step_key, completed_at FROM onboarding_progress WHERE user_id = $1',
          [uid]
        );
        for (const r of rows) {
          const g = r.guide === 'email' ? 'email' : 'linkedin';
          const ts = r.completed_at ? new Date(r.completed_at).toISOString() : new Date().toISOString();
          result[g][r.step_key] = ts;
          if (!result.latestTimestamps[g] || ts > result.latestTimestamps[g]) {
            result.latestTimestamps[g] = ts;
          }
        }
      } catch {}
    }

    return result;
  }

  async markStepComplete(userId, guide, stepKey) {
    if (!GUIDE_STEPS[guide] || !GUIDE_STEPS[guide].includes(stepKey)) {
      const err = new Error(`Invalid guide (${guide}) or stepKey (${stepKey})`);
      err.statusCode = 400;
      throw err;
    }

    const uid = toUuid(userId);
    const now = new Date().toISOString();
    const key = this._memKey(uid, guide);
    if (!this.memoryProgress.has(key)) {
      this.memoryProgress.set(key, new Map());
    }
    if (!this.memoryProgress.get(key).has(stepKey)) {
      this.memoryProgress.get(key).set(stepKey, now);
    }

    if (pool && typeof pool.query === 'function') {
      try {
        await pool.query(
          `INSERT INTO onboarding_progress (user_id, guide, step_key, completed_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, guide, step_key) DO NOTHING`,
          [uid, guide, stepKey, now]
        );
      } catch {}
    }

    return this.getStatus(userId);
  }

  async resetGuide(userId, guide) {
    if (!GUIDE_STEPS[guide]) {
      const err = new Error(`Invalid guide (${guide})`);
      err.statusCode = 400;
      throw err;
    }

    const uid = toUuid(userId);
    this.memoryProgress.delete(this._memKey(uid, guide));

    if (pool && typeof pool.query === 'function') {
      try {
        await pool.query(
          'DELETE FROM onboarding_progress WHERE user_id = $1 AND guide = $2',
          [uid, guide]
        );
      } catch {}
    }

    return this.getStatus(userId);
  }

  async getLinkedInRealSignals(userId) {
    const uid = toUuid(userId);
    let hasConnectedAccount = false;
    let queueCount = 0;
    let sentCount = 0;

    try {
      const acc = await linkedinRepository.getUserAccount(uid);
      hasConnectedAccount = Boolean(acc && acc.account_id && acc.status === 'CONNECTED');
    } catch {}

    // Memory store counts
    if (this.linkedinStore && typeof this.linkedinStore.list === 'function') {
      try {
        const memList = this.linkedinStore.list(userId)?.requests || [];
        queueCount = Math.max(queueCount, memList.length);
        const memSent = memList.filter(r => r.status === 'Sent' || r.sentAt).length;
        sentCount = Math.max(sentCount, memSent);
      } catch {}
    }
    if (this.linkedinHistoryStore && Array.isArray(this.linkedinHistoryStore.memoryRecords)) {
      try {
        const memHistory = this.linkedinHistoryStore.memoryRecords.filter(
          r => String(r.userId || 'usr_default') === String(userId) && r.status !== 'Failed'
        ).length;
        sentCount = Math.max(sentCount, memHistory);
      } catch {}
    }

    // PostgreSQL counts
    if (pool && typeof pool.query === 'function') {
      try {
        const qRes = await pool.query(
          `SELECT
             COUNT(*)::int AS total_cnt,
             COUNT(*) FILTER (WHERE status = 'Sent' OR sent_at IS NOT NULL)::int AS sent_cnt
           FROM linkedin_queue
           WHERE user_id = $1`,
          [uid]
        );
        if (qRes.rows && qRes.rows[0]) {
          queueCount = Math.max(queueCount, qRes.rows[0].total_cnt || 0);
          sentCount = Math.max(sentCount, qRes.rows[0].sent_cnt || 0);
        }
      } catch {}

      try {
        const hRes = await pool.query(
          `SELECT COUNT(*)::int AS cnt
           FROM linkedin_outreach_history
           WHERE user_id = $1 AND status != 'Failed'`,
          [uid]
        );
        if (hRes.rows && hRes.rows[0]) {
          sentCount = Math.max(sentCount, hRes.rows[0].cnt || 0);
        }
      } catch {}
    }

    return { hasConnectedAccount, queueCount, sentCount };
  }

  async getEmailRealSignals(userId, userEmail = null) {
    const uid = toUuid(userId);
    let emailSentCount = 0;
    let customDomainSentCount = 0;
    let emailEventsCount = 0;

    if (pool && typeof pool.query === 'function') {
      try {
        const { rows } = await pool.query(
          `SELECT
             COUNT(*)::int AS cnt,
             COUNT(*) FILTER (
               WHERE from_email IS NOT NULL
                 AND TRIM(from_email) != ''
                 AND LOWER(from_email) NOT LIKE '%@resend.dev%'
             )::int AS custom_domain_cnt
           FROM email_sends
           WHERE user_id = $1
              OR ($2::VARCHAR IS NOT NULL AND LOWER(user_email) = LOWER($2))`,
          [uid, userEmail || null]
        );
        if (rows && rows[0]) {
          emailSentCount = rows[0].cnt || 0;
          customDomainSentCount = rows[0].custom_domain_cnt || 0;
        }
      } catch {}

      try {
        const evRes = await pool.query(
          `SELECT COUNT(*)::int AS cnt
           FROM email_events e
           INNER JOIN email_sends s ON s.resend_id = e.resend_id
           WHERE s.user_id = $1
              OR ($2::VARCHAR IS NOT NULL AND LOWER(s.user_email) = LOWER($2))`,
          [uid, userEmail || null]
        );
        if (evRes.rows && evRes.rows[0]) {
          emailEventsCount = evRes.rows[0].cnt || 0;
        }
      } catch {}
    }

    return { emailSentCount, customDomainSentCount, emailEventsCount };
  }

  async getStatus(user, preferredGuide = null) {
    const userObj = typeof user === 'object' && user !== null ? user : { id: user };
    const userId = userObj.id;
    const userEmail = userObj.email || null;

    let dbUser = userObj;
    if (this.authStore && typeof this.authStore.findById === 'function' && userId) {
      const found = await this.authStore.findById(userId);
      if (found) dbUser = found;
    }

    const [manual, liSignals, emailSignals] = await Promise.all([
      this.getManualProgress(userId),
      this.getLinkedInRealSignals(userId),
      this.getEmailRealSignals(userId, userEmail),
    ]);

    const liAuto = {
      connect: liSignals.hasConnectedAccount,
      leads: liSignals.queueCount > 0 || liSignals.sentCount > 0,
      send: liSignals.sentCount > 0,
      history: liSignals.sentCount > 0,
    };
    const liSteps = {
      connect: liAuto.connect || Boolean(manual.linkedin.connect),
      leads: liAuto.leads || Boolean(manual.linkedin.leads),
      send: liAuto.send || Boolean(manual.linkedin.send),
      history: Boolean(manual.linkedin.history) || liAuto.history,
    };
    const liCompletedCount = GUIDE_STEPS.linkedin.filter(k => liSteps[k]).length;

    const emailAuto = {
      sender: emailSignals.emailSentCount > 0,
      domain: emailSignals.customDomainSentCount > 0,
      webhook: emailSignals.emailEventsCount > 0,
      recipients: emailSignals.emailSentCount > 0,
      compose: emailSignals.emailSentCount > 0,
      tracking: emailSignals.emailEventsCount > 0 || emailSignals.emailSentCount > 0,
    };
    const emailSteps = {
      sender: emailAuto.sender || Boolean(manual.email.sender),
      domain: emailAuto.domain || Boolean(manual.email.domain),
      webhook: emailAuto.webhook || Boolean(manual.email.webhook),
      recipients: emailAuto.recipients || Boolean(manual.email.recipients),
      compose: emailAuto.compose || Boolean(manual.email.compose),
      tracking: Boolean(manual.email.tracking) || emailAuto.tracking,
    };
    const emailCompletedCount = GUIDE_STEPS.email.filter(k => emailSteps[k]).length;

    const guides = {
      linkedin: {
        guide: 'linkedin',
        steps: liSteps,
        autoSteps: liAuto,
        manualSteps: manual.linkedin,
        order: GUIDE_STEPS.linkedin,
        completedCount: liCompletedCount,
        totalCount: GUIDE_STEPS.linkedin.length,
        isComplete: liCompletedCount >= GUIDE_STEPS.linkedin.length,
        activeStep: firstIncomplete(liSteps, GUIDE_STEPS.linkedin),
        signals: liSignals,
      },
      email: {
        guide: 'email',
        steps: emailSteps,
        autoSteps: emailAuto,
        manualSteps: manual.email,
        order: GUIDE_STEPS.email,
        completedCount: emailCompletedCount,
        totalCount: GUIDE_STEPS.email.length,
        isComplete: emailCompletedCount >= GUIDE_STEPS.email.length,
        activeStep: firstIncomplete(emailSteps, GUIDE_STEPS.email),
        signals: emailSignals,
      },
    };

    // Determine nav progress pill & resume state across both guides
    const liDone = guides.linkedin.isComplete;
    const emailDone = guides.email.isComplete;
    const liInProgress = liCompletedCount > 0 && !liDone;
    const emailInProgress = emailCompletedCount > 0 && !emailDone;

    let navGuide = 'linkedin';
    if (preferredGuide === 'email' || preferredGuide === 'linkedin') {
      navGuide = preferredGuide;
    } else if (emailInProgress && !liInProgress) {
      navGuide = 'email';
    } else if (liInProgress && !emailInProgress) {
      navGuide = 'linkedin';
    } else if (emailInProgress && liInProgress) {
      const liTs = manual.latestTimestamps.linkedin || '';
      const emailTs = manual.latestTimestamps.email || '';
      navGuide = emailTs > liTs ? 'email' : 'linkedin';
    } else if (emailDone && !liDone) {
      navGuide = 'email';
    }

    const activeGuideSummary = guides[navGuide];
    const anyGuideComplete = liDone || emailDone;
    const navIsComplete = activeGuideSummary.isComplete || (anyGuideComplete && !liInProgress && !emailInProgress);

    return {
      user: {
        id: dbUser.id || userId,
        onboardingSeenAt: dbUser.onboardingSeenAt || null,
        onboardingDismissedAt: dbUser.onboardingDismissedAt || null,
      },
      guides,
      nav: {
        guide: navGuide,
        completedCount: navIsComplete ? activeGuideSummary.totalCount : activeGuideSummary.completedCount,
        totalCount: activeGuideSummary.totalCount,
        isComplete: navIsComplete,
        showChip: !navIsComplete,
        label: navIsComplete ? 'Onboarding' : 'Resume',
      },
    };
  }
}

module.exports = {
  OnboardingService,
  GUIDE_STEPS,
  firstIncomplete,
};
