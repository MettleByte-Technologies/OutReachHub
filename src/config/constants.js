/**
 * Application Constants and Default Configurations
 */

module.exports = {
  // Authentication & Security
  AUTH: {
    COOKIE_NAME: 'auth_token',
    SESSION_MAX_AGE_SECONDS: 7 * 24 * 60 * 60, // 7 days
    MIN_PASSWORD_LENGTH: 6,
    SALT_ROUNDS: 10,
  },

  // Bulk Email Settings
  EMAIL: {
    BATCH_SIZE: 10,
    BATCH_DELAY_MS: 1000,
    DEFAULT_PORT: 3000,
  },

  // LinkedIn Outreach & Automation Settings
  LINKEDIN: {
    DEFAULT_DAILY_LIMIT: 20,
    DEFAULT_DELAY_MIN_SEC: 60,
    DEFAULT_DELAY_MAX_SEC: 180,
    AUTOMATION_INTERVAL_MS: 30000, // 30 seconds
    MAX_HISTORY_DAYS: 21,
  },

  // Default System UUID
  DEFAULT_SYSTEM_UUID: '00000000-0000-0000-0000-000000000000',
};
