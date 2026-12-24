-- ============================================================================
-- OutReachHub — LinkedIn Supporting Tables (Accounts, Automation State, Sheets)
-- ============================================================================

CREATE TABLE IF NOT EXISTS linkedin_user_accounts (
  user_id      UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  account_id   VARCHAR(255),
  api_key      TEXT,
  base_url     TEXT,
  provider     VARCHAR(50) NOT NULL DEFAULT 'LINKEDIN',
  status       VARCHAR(50) NOT NULL DEFAULT 'CONNECTED',
  account_name VARCHAR(255),
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS linkedin_automation_state (
  user_id       UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  is_running    BOOLEAN NOT NULL DEFAULT FALSE,
  daily_limit   INT NOT NULL DEFAULT 20,
  sent_today    INT NOT NULL DEFAULT 0,
  delay_min_sec INT NOT NULL DEFAULT 60,
  delay_max_sec INT NOT NULL DEFAULT 180,
  last_sent_at  TIMESTAMPTZ,
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS linkedin_user_sheets (
  user_id      UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  filename     VARCHAR(255) NOT NULL,
  content_type VARCHAR(255) NOT NULL,
  is_csv       BOOLEAN NOT NULL DEFAULT FALSE,
  file_data    BYTEA NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);
