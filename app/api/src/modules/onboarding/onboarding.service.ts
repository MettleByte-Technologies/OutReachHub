import { toUuid } from '../../config/db.js';
import type { AuthStore } from '../auth/auth.store.js';
import { emailRepository } from '../email/email.repo.js';
import {
  linkedinRepository,
  type OutreachHistoryStore,
  type RequestStore,
} from '../linkedin/linkedin.repo.js';
import { trackingRepository } from '../tracking/tracking.repo.js';
import { GUIDE_STEPS, onboardingRepository, type GuideName } from './onboarding.repo.js';

export { GUIDE_STEPS, type GuideName };

export function firstIncomplete(steps: Record<string, boolean>, order: readonly string[]): number {
  for (let i = 0; i < order.length; i++) {
    if (!steps[order[i]]) return i + 1;
  }
  return 1;
}

export class OnboardingService {
  public authStore: AuthStore | null;
  public linkedinStore: RequestStore | null;
  public linkedinHistoryStore: OutreachHistoryStore | null;

  constructor(options: {
    authStore?: AuthStore | null;
    linkedinStore?: RequestStore | null;
    linkedinHistoryStore?: OutreachHistoryStore | null;
  } = {}) {
    this.authStore = options.authStore ?? null;
    this.linkedinStore = options.linkedinStore ?? null;
    this.linkedinHistoryStore = options.linkedinHistoryStore ?? null;
  }

  async getManualProgress(userId: string): Promise<{
    linkedin: Record<string, string>;
    email: Record<string, string>;
    latestTimestamps: { linkedin: string | null; email: string | null };
  }> {
    return onboardingRepository.getManualProgress(userId);
  }

  async markStepComplete(userId: string, guide: GuideName, stepKey: string) {
    if (!GUIDE_STEPS[guide] || !(GUIDE_STEPS[guide] as readonly string[]).includes(stepKey)) {
      throw Object.assign(new Error(`Invalid guide (${guide}) or stepKey (${stepKey})`), { statusCode: 400 });
    }

    await onboardingRepository.markStepComplete(userId, guide, stepKey);
    return this.getStatus(userId);
  }

  async resetGuide(userId: string, guide: GuideName) {
    if (!GUIDE_STEPS[guide]) {
      throw Object.assign(new Error(`Invalid guide (${guide})`), { statusCode: 400 });
    }

    await onboardingRepository.resetGuide(userId, guide);
    return this.getStatus(userId);
  }

  async getLinkedInRealSignals(userId: string): Promise<{
    hasConnectedAccount: boolean;
    queueCount: number;
    sentCount: number;
  }> {
    const uid = toUuid(userId);
    let hasConnectedAccount = false;
    let queueCount = 0;
    let sentCount = 0;

    try {
      const acc = await linkedinRepository.getUserAccount(uid);
      hasConnectedAccount = Boolean(acc && acc.account_id && acc.status === 'CONNECTED');
    } catch {
      // Ignore
    }

    if (this.linkedinStore) {
      const memList = this.linkedinStore.list(userId)?.requests || [];
      queueCount = Math.max(queueCount, memList.length);
      const memSent = memList.filter((r) => r.status === 'Sent' || r.sentAt).length;
      sentCount = Math.max(sentCount, memSent);
    }

    if (this.linkedinHistoryStore) {
      const memHistory = this.linkedinHistoryStore.memoryRecords.filter(
        (r) => String(r.userId || 'usr_default') === String(userId) && r.status !== 'Failed'
      ).length;
      sentCount = Math.max(sentCount, memHistory);
    }

    const dbSignals = await onboardingRepository.getLinkedInDbSignals(uid);
    queueCount = Math.max(queueCount, dbSignals.queueCount);
    sentCount = Math.max(sentCount, dbSignals.sentCount);

    return { hasConnectedAccount, queueCount, sentCount };
  }

  async getEmailRealSignals(userId: string, userEmail: string | null = null): Promise<{
    emailSentCount: number;
    customDomainSentCount: number;
    emailEventsCount: number;
  }> {
    const [{ emailSentCount, customDomainSentCount }, emailEventsCount] = await Promise.all([
      emailRepository.getSignalsForUser(userId, userEmail).catch(() => ({
        emailSentCount: 0,
        customDomainSentCount: 0,
      })),
      trackingRepository.getEventCountForUser(userId, userEmail).catch(() => 0),
    ]);
    return { emailSentCount, customDomainSentCount, emailEventsCount };
  }

  async getStatus(
    user: string | { id: string; email?: string | null; onboardingSeenAt?: string | null; onboardingDismissedAt?: string | null },
    preferredGuide: GuideName | null = null
  ) {
    const userObj = typeof user === 'object' && user !== null ? user : { id: user };
    const userId = userObj.id;
    const userEmail = userObj.email || null;

    let dbUser: {
      id: string;
      onboardingSeenAt?: string | null;
      onboardingDismissedAt?: string | null;
    } = userObj;

    if (this.authStore && userId) {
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
    const liCompletedCount = GUIDE_STEPS.linkedin.filter((k) => liSteps[k]).length;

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
    const emailCompletedCount = GUIDE_STEPS.email.filter((k) => emailSteps[k]).length;

    const guides = {
      linkedin: {
        guide: 'linkedin' as const,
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
        guide: 'email' as const,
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

    const liDone = guides.linkedin.isComplete;
    const emailDone = guides.email.isComplete;
    const liInProgress = liCompletedCount > 0 && !liDone;
    const emailInProgress = emailCompletedCount > 0 && !emailDone;

    let navGuide: GuideName = 'linkedin';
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
