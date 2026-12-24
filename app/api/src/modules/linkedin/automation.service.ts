import { toUuid } from '../../config/db.js';
import { env } from '../../config/env.js';
import { linkedinRepository, type OutreachHistoryStore, type RequestStore } from './linkedin.repo.js';
import type { LinkedInService } from './linkedin.service.js';
import type { UnipileClient } from './unipile.client.js';

export interface AutomationConfig {
  dailyLimit: number;
  minDelayMs: number;
  maxDelayMs: number;
  daytimeStartHour: number;
  daytimeEndHour: number;
}

const DEFAULT_CONFIG: AutomationConfig = {
  dailyLimit: 15,
  minDelayMs: 6 * 60 * 1000,
  maxDelayMs: 12 * 60 * 1000,
  daytimeStartHour: 9,
  daytimeEndHour: 19,
};

interface UserDailyStats {
  dateStr: string;
  sentTodayCount: number;
  lastCleanupDate: string | null;
}

export function createAutomationService({
  service,
  store,
  historyStore,
  unipileClient,
  now = () => Date.now(),
  config = {},
}: {
  service: LinkedInService;
  store: RequestStore;
  historyStore?: OutreachHistoryStore;
  unipileClient?: UnipileClient;
  now?: () => number;
  config?: Partial<AutomationConfig>;
}) {
  const mergedConfig: AutomationConfig = { ...DEFAULT_CONFIG, ...config };
  let isRunning = false;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let nextRunAt: number | null = null;
  let statusText = 'Automation is stopped';
  let companyMessageText = '';
  let currentAction: string | null = null;
  let activeUserId = 'usr_default';

  const memoryState: {
    dateStr: string;
    sentTodayCount: number;
    lastCleanupDate: string | null;
    users: Record<string, UserDailyStats>;
  } = {
    dateStr: new Date(now()).toDateString(),
    sentTodayCount: 0,
    lastCleanupDate: null,
    users: {},
  };

  function getDailyStats(userId = activeUserId || 'usr_default'): UserDailyStats {
    const today = new Date(now()).toDateString();
    if (!memoryState.users[userId]) {
      memoryState.users[userId] = { dateStr: today, sentTodayCount: 0, lastCleanupDate: null };
    } else if (memoryState.users[userId].dateStr !== today) {
      memoryState.users[userId].dateStr = today;
      memoryState.users[userId].sentTodayCount = 0;
    }

    if (historyStore) {
      const local = historyStore.readLocal();
      const sentTodayLocal = (local.records || []).filter((r) => {
        const rUser = r.userId || 'usr_default';
        const matchUser = rUser === userId || toUuid(rUser) === toUuid(userId);
        return matchUser && r.sentAt && new Date(r.sentAt).toDateString() === today && r.status !== 'Failed';
      }).length;
      if (sentTodayLocal > memoryState.users[userId].sentTodayCount) {
        memoryState.users[userId].sentTodayCount = sentTodayLocal;
      }
    }

    return memoryState.users[userId];
  }

  function randomDelay(): number {
    const min = mergedConfig.minDelayMs;
    const max = mergedConfig.maxDelayMs;
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  async function processNext(): Promise<void> {
    if (!isRunning) return;
    const stats = getDailyStats(activeUserId);

    if (stats.sentTodayCount >= mergedConfig.dailyLimit) {
      isRunning = false;
      nextRunAt = null;
      statusText = `Daily limit of ${mergedConfig.dailyLimit} reached`;
      return;
    }

    const pending = (store.list(activeUserId).requests || []).filter((r) => r.status === 'Pending');
    if (pending.length === 0) {
      isRunning = false;
      nextRunAt = null;
      statusText = 'Queue is empty';
      return;
    }

    const nextItem = pending[0];
    currentAction = `Sending to ${nextItem.publicIdentifier}`;
    try {
      await service.sendRequest(nextItem.id, {
        messageText: companyMessageText,
        userId: activeUserId,
      });
      stats.sentTodayCount++;
      statusText = `Sent to ${nextItem.publicIdentifier}`;
    } catch (err) {
      statusText = `Error: ${(err as Error).message}`;
    } finally {
      currentAction = null;
    }

    if (!isRunning) return;
    const delay = randomDelay();
    nextRunAt = now() + delay;
    timerId = setTimeout(() => {
      processNext().catch(() => {});
    }, delay);
  }

  return {
    async syncSentTodayFromDb(userId = activeUserId || 'usr_default'): Promise<number> {
      if (env.DB_MODE === 'postgres' && env.NODE_ENV !== 'test') {
        try {
          const dbCount = await linkedinRepository.getSentTodayCount(userId);
          const stats = getDailyStats(userId);
          stats.sentTodayCount = Math.max(stats.sentTodayCount, dbCount);
          return stats.sentTodayCount;
        } catch {
          // Ignore
        }
      }
      return getDailyStats(userId).sentTodayCount;
    },

    incrementSentCount(userId = activeUserId || 'usr_default'): void {
      const stats = getDailyStats(userId);
      stats.sentTodayCount++;
    },

    async start(options: { companyMessageText?: string; initialDelayMs?: number; userId?: string } = {}) {
      activeUserId = options.userId || 'usr_default';
      companyMessageText = options.companyMessageText || '';
      const pending = (store.list(activeUserId).requests || []).filter((r) => r.status === 'Pending');
      if (pending.length === 0) {
        throw Object.assign(new Error('No pending requests in queue to automate'), { statusCode: 400 });
      }

      isRunning = true;
      statusText = 'Automation started';
      const initialDelay = options.initialDelayMs ?? 1000;
      nextRunAt = now() + initialDelay;
      if (timerId) clearTimeout(timerId);
      timerId = setTimeout(() => {
        processNext().catch(() => {});
      }, initialDelay);

      return this.getStatus(activeUserId);
    },

    stop(userId = activeUserId || 'usr_default') {
      isRunning = false;
      nextRunAt = null;
      currentAction = null;
      statusText = 'Automation stopped';
      if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
      return this.getStatus(userId);
    },

    getStatus(userId = activeUserId || 'usr_default') {
      const stats = getDailyStats(userId);
      const pendingCount = (store.list(userId).requests || []).filter((r) => r.status === 'Pending').length;
      return {
        isRunning,
        statusText,
        currentAction,
        nextRunAt: nextRunAt ? new Date(nextRunAt).toISOString() : null,
        sentToday: stats.sentTodayCount,
        dailyLimit: mergedConfig.dailyLimit,
        pendingCount,
      };
    },

    async triggerCleanup(maxAgeDays = 21) {
      if (!unipileClient || typeof unipileClient.cleanupOldPendingRequests !== 'function') {
        return { totalChecked: 0, cancelledCount: 0, cancelled: [] };
      }
      return unipileClient.cleanupOldPendingRequests(maxAgeDays);
    },

    unipileClient,
  };
}

export type AutomationService = ReturnType<typeof createAutomationService>;
