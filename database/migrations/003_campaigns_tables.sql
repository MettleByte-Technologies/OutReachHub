-- ============================================================================
-- OutReachHub — Campaigns, Steps & Enrollments Tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS campaigns (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         VARCHAR(255) NOT NULL,
  type         VARCHAR(50) NOT NULL DEFAULT 'sequence',
  from_email   VARCHAR(255),
  display_name VARCHAR(255),
  status       VARCHAR(50) NOT NULL DEFAULT 'active',
  start_at     TIMESTAMPTZ DEFAULT NOW(),
  source_name  VARCHAR(255) DEFAULT 'Campaign',
  api_key_enc  TEXT,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_campaigns_user ON campaigns(user_id);

CREATE TABLE IF NOT EXISTS campaign_steps (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id   UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  step_number   INT NOT NULL,
  subject       VARCHAR(500) NOT NULL,
  body          TEXT NOT NULL,
  delay_days    INT NOT NULL DEFAULT 0,
  delay_hours   INT NOT NULL DEFAULT 0,
  delay_minutes INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (campaign_id, step_number)
);
CREATE INDEX IF NOT EXISTS idx_campaign_steps_campaign ON campaign_steps(campaign_id);

CREATE TABLE IF NOT EXISTS campaign_enrollments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id  UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lead_id      UUID REFERENCES leads(id) ON DELETE SET NULL,
  email        VARCHAR(255) NOT NULL,
  first_name   VARCHAR(255),
  last_name    VARCHAR(255),
  company_name VARCHAR(255),
  current_step INT NOT NULL DEFAULT 1,
  status       VARCHAR(50) NOT NULL DEFAULT 'active',
  next_send_at TIMESTAMPTZ DEFAULT NOW(),
  last_sent_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_campaign_enrollments_campaign_email
  ON campaign_enrollments(campaign_id, LOWER(email));
CREATE INDEX IF NOT EXISTS idx_campaign_enrollments_user
  ON campaign_enrollments(user_id);
CREATE INDEX IF NOT EXISTS idx_campaign_enrollments_lead
  ON campaign_enrollments(lead_id);
CREATE INDEX IF NOT EXISTS idx_campaign_enrollments_due
  ON campaign_enrollments(status, next_send_at);
