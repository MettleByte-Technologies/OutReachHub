const fs = require('fs');
const path = require('path');
const { pool, toUuid } = require('../../config/db');

const DEFAULT_CONFIG = {
  dailyLimit: 15, // Safe cap: 15-20 per day
  minDelayMs: 6 * 60 * 1000, // 6 minutes minimum
  maxDelayMs: 12 * 60 * 1000, // 12 minutes maximum
  daytimeStartHour: 9, // 9:00 AM
  daytimeEndHour: 19, // 7:00 PM
};

function createAutomationService({
  service,
  store,
  historyStore,
  unipileClient,
  now = () => Date.now(),
  config = {},
}) {
  const mergedConfig = { ...DEFAULT_CONFIG, ...config };
  let isRunning = false;
  let timerId = null;
  let nextRunAt = null;
  let statusText = 'Automation is stopped';
  let companyMessageText = '';
  let currentAction = null;
  let activeUserId = 'usr_default';

  let memoryState = {
    dateStr: new Date(now()).toDateString(),
    sentTodayCount: 0,
    lastCleanupDate: null,
    users: {},
  };

  function loadState() {
    return memoryState;
  }

  function saveState(state) {
    memoryState = state;

    if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
      const userIds = Object.keys(state.users || {});
      if (!userIds.includes('usr_default')) userIds.push('usr_default');
      for (const uid of userIds) {
        const uStats = (state.users && state.users[uid]) || {
          dateStr: state.dateStr,
          sentTodayCount: state.sentTodayCount,
          lastCleanupDate: state.lastCleanupDate,
        };
        pool.query(`
          INSERT INTO linkedin_automation_state (user_id, is_running, sent_today_count, daily_limit, date_str, next_run_at, last_cleanup_date, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
          ON CONFLICT (user_id) DO UPDATE SET
            is_running = EXCLUDED.is_running,
            sent_today_count = EXCLUDED.sent_today_count,
            daily_limit = EXCLUDED.daily_limit,
            date_str = EXCLUDED.date_str,
            next_run_at = EXCLUDED.next_run_at,
            last_cleanup_date = EXCLUDED.last_cleanup_date,
            updated_at = NOW()
        `, [
          toUuid(uid),
          isRunning,
          uStats.sentTodayCount || 0,
          mergedConfig.dailyLimit,
          uStats.dateStr || null,
          nextRunAt ? new Date(nextRunAt).toISOString() : null,
          uStats.lastCleanupDate || null,
        ]).catch(() => {});
      }
    }
  }

  async function syncSentTodayFromDb(userId = activeUserId || 'usr_default') {
    if (pool && typeof pool.query === 'function' && process.env.NODE_ENV !== 'test') {
      try {
        const uid = toUuid(userId);
        const { rows } = await pool.query(`
          SELECT COUNT(*) as count
          FROM linkedin_outreach_history
          WHERE user_id = $1
            AND sent_at >= CURRENT_DATE
            AND status != 'Failed'
        `, [uid]);
        const dbCount = parseInt(rows[0]?.count || 0, 10);
        const state = loadState();
        if (!state.users) state.users = {};
        const today = new Date(now()).toDateString();
        if (!state.users[userId]) {
          state.users[userId] = { dateStr: today, sentTodayCount: 0 };
        }
        if (state.users[userId].dateStr !== today) {
          state.users[userId].dateStr = today;
          state.users[userId].sentTodayCount = 0;
        }
        state.users[userId].sentTodayCount = Math.max(state.users[userId].sentTodayCount || 0, dbCount);
        saveState(state);
        return state.users[userId].sentTodayCount;
      } catch {}
    }
    return 0;
  }

  function getDailyStats(userId = activeUserId || 'usr_default') {
    const state = loadState();
    if (!state.users || typeof state.users !== 'object') {
      state.users = {
        usr_default: {
          dateStr: state.dateStr || new Date(now()).toDateString(),
          sentTodayCount: state.sentTodayCount || 0,
          lastCleanupDate: state.lastCleanupDate || null,
        },
      };
    }
    const today = new Date(now()).toDateString();
    if (!state.users[userId]) {
      state.users[userId] = {
        dateStr: today,
        sentTodayCount: 0,
        lastCleanupDate: null,
      };
    } else if (state.users[userId].dateStr !== today) {
      state.users[userId].dateStr = today;
      state.users[userId].sentTodayCount = 0;
    }

    if (historyStore && typeof historyStore.readLocal === 'function') {
      try {
        const local = historyStore.readLocal();
        const todayStr = new Date(now()).toDateString();
        const sentTodayLocal = (local.records || []).filter(r => {
          const rUser = r.userId || 'usr_default';
          const matchUser = rUser === userId || toUuid(rUser) === toUuid(userId);
          return matchUser && r.sentAt && new Date(r.sentAt).toDateString() === todayStr && r.status !== 'Failed';
        }).length;
        if (sentTodayLocal > (state.users[userId].sentTodayCount || 0)) {
          state.users[userId].sentTodayCount = sentTodayLocal;
        }
      } catch {}
    }

    if (userId === 'usr_default') {
      state.dateStr = state.users[userId].dateStr;
      state.sentTodayCount = state.users[userId].sentTodayCount;
      state.lastCleanupDate = state.users[userId].lastCleanupDate;
    }
    saveState(state);
    return state.users[userId];
  }

  function incrementSentCount(userId = activeUserId || 'usr_default') {
    const userStats = getDailyStats(userId);
    userStats.sentTodayCount = (userStats.sentTodayCount || 0) + 1;
    const state = loadState();
    if (state.users && state.users[userId]) {
      state.users[userId].sentTodayCount = userStats.sentTodayCount;
      if (userId === 'usr_default') {
        state.sentTodayCount = userStats.sentTodayCount;
      }
      saveState(state);
    }
    return userStats.sentTodayCount;
  }

  function isWithinDaytimeWindow(dateObj) {
    const hour = dateObj.getHours();
    return hour >= mergedConfig.daytimeStartHour && hour < mergedConfig.daytimeEndHour;
  }

  function getNextDaytimeStartTime(dateObj) {
    const next = new Date(dateObj);
    if (next.getHours() >= mergedConfig.daytimeEndHour) {
      next.setDate(next.getDate() + 1);
      next.setHours(mergedConfig.daytimeStartHour, 0, 0, 0);
    } else if (next.getHours() < mergedConfig.daytimeStartHour) {
      next.setHours(mergedConfig.daytimeStartHour, 0, 0, 0);
    }
    return next;
  }

  function getTomorrowMorning(dateObj) {
    const tomorrow = new Date(dateObj);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(mergedConfig.daytimeStartHour, 0, 0, 0);
    return tomorrow;
  }

  function getRandomDelayMs() {
    const min = mergedConfig.minDelayMs;
    const max = mergedConfig.maxDelayMs;
    return Math.floor(min + Math.random() * (max - min));
  }

  function scheduleNext(delayMs) {
    if (timerId) clearTimeout(timerId);
    nextRunAt = new Date(now() + delayMs).toISOString();
    timerId = setTimeout(() => executeStep(), delayMs);
  }

  async function maybeCleanupOldRequests() {
    const state = getDailyStats();
    const today = new Date(now()).toDateString();
    if (state.lastCleanupDate === today) return; // already cleaned up today

    if (unipileClient && typeof unipileClient.cleanupOldPendingRequests === 'function') {
      try {
        await unipileClient.cleanupOldPendingRequests(21);
        state.lastCleanupDate = today;
        saveState(state);
      } catch (err) {
        console.error('Failed to cleanup old requests:', err.message);
      }
    }
  }

  async function executeStep() {
    if (!isRunning) return;

    // 1. Check daily limit
    const stats = getDailyStats(activeUserId);
    if (stats.sentTodayCount >= mergedConfig.dailyLimit) {
      const tomorrow9AM = getTomorrowMorning(new Date(now()));
      const waitMs = Math.max(1000, tomorrow9AM.getTime() - now());
      statusText = `Daily limit reached (${stats.sentTodayCount}/${mergedConfig.dailyLimit}). Resting until tomorrow 9:00 AM.`;
      scheduleNext(waitMs);
      return;
    }

    // 2. Check daytime window (9 AM - 7 PM)
    const currentDate = new Date(now());
    if (!isWithinDaytimeWindow(currentDate)) {
      const nextStart = getNextDaytimeStartTime(currentDate);
      const waitMs = Math.max(1000, nextStart.getTime() - now());
      statusText = 'Outside daytime window (9 AM - 7 PM). Paused until 9:00 AM.';
      scheduleNext(waitMs);
      return;
    }

    // 3. Find next pending request for active user
    const pendingRequests = store.list(activeUserId).requests.filter(r => r.status === 'Pending');
    if (!pendingRequests.length) {
      isRunning = false;
      statusText = 'All pending requests and messages have been sent!';
      nextRunAt = null;
      currentAction = null;
      return;
    }

    const target = pendingRequests[0];
    currentAction = {
      id: target.id,
      type: target.type,
      profileUrl: target.profileUrl,
      startedAt: new Date(now()).toISOString(),
    };
    statusText = `Currently automation is running: sending to ${target.publicIdentifier}...`;

    // 4. Send action
    try {
      await service.sendRequest(target.id, { messageText: companyMessageText, userId: activeUserId });
      incrementSentCount(activeUserId);
    } catch (err) {
      console.error('Automation step error:', err.message);
    }

    if (!isRunning) return;

    // 5. Check if more requests remain
    const remaining = store.list(activeUserId).requests.filter(r => r.status === 'Pending');
    if (!remaining.length) {
      isRunning = false;
      statusText = 'All pending requests and messages have been sent!';
      nextRunAt = null;
      currentAction = null;
      return;
    }

    // 6. Schedule next with human randomized 6-12 min delay
    const delayMs = getRandomDelayMs();
    statusText = 'Currently automation is running';
    scheduleNext(delayMs);
  }

  return {
    async start(options = {}) {
      if (options.companyMessageText) {
        companyMessageText = options.companyMessageText;
      }
      if (options.userId) {
        activeUserId = options.userId;
      }
      isRunning = true;
      statusText = 'Currently automation is running';

      // Perform background cleanup of pending requests older than 3 weeks (21 days)
      maybeCleanupOldRequests().catch(() => {});

      // Execute first step after a brief safety delay (3 seconds or immediate)
      scheduleNext(options.initialDelayMs !== undefined ? options.initialDelayMs : 3000);

      return this.getStatus(activeUserId);
    },

    stop() {
      isRunning = false;
      if (timerId) clearTimeout(timerId);
      timerId = null;
      nextRunAt = null;
      statusText = 'Automation stopped';
      currentAction = null;
      return this.getStatus(activeUserId);
    },

    getStatus(userId = activeUserId || 'usr_default') {
      const stats = getDailyStats(userId);
      return {
        isRunning,
        statusText,
        sentTodayCount: stats.sentTodayCount || 0,
        dailyLimit: mergedConfig.dailyLimit,
        nextRunAt,
        currentAction,
        isDaytime: isWithinDaytimeWindow(new Date(now())),
      };
    },

    syncSentTodayFromDb,
    incrementSentCount,
    async triggerCleanup(maxAgeDays = 21) {
      if (!unipileClient || typeof unipileClient.cleanupOldPendingRequests !== 'function') {
        return { cancelledCount: 0, totalChecked: 0 };
      }
      return unipileClient.cleanupOldPendingRequests(maxAgeDays);
    },
  };
}

module.exports = { createAutomationService, DEFAULT_CONFIG };
