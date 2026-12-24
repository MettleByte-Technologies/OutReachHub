-- ============================================================================
-- OutReachHub — Initial PostgreSQL Schema (3-Core-Table Architecture)
-- ============================================================================
-- Idempotent DDL for standard PostgreSQL (not Supabase).
-- Core tables: leads, emails, linkedin_outreach
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ── 1. Users & Auth ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                    VARCHAR(255) NOT NULL,
  email                   VARCHAR(255) UNIQUE NOT NULL,
  password_hash           TEXT,
  email_verified          BOOLEAN DEFAULT FALSE,
  image                   TEXT,
  onboarding_seen_at      TIMESTAMPTZ,
  onboarding_dismissed_at TIMESTAMPTZ,
  created_at              TIMESTAMPTZ DEFAULT NOW(),
  updated_at              TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accounts (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id               VARCHAR(255) NOT NULL,
  provider_id              VARCHAR(50) NOT NULL DEFAULT 'credential',
  access_token             TEXT,
  refresh_token            TEXT,
  access_token_expires_at  TIMESTAMPTZ,
  refresh_token_expires_at TIMESTAMPTZ,
  scope                    TEXT,
  id_token                 TEXT,
  password_hash            TEXT,
  created_at               TIMESTAMPTZ DEFAULT NOW(),
  updated_at               TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (provider_id, account_id)
);
CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id);

CREATE TABLE IF NOT EXISTS user_sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token         VARCHAR(255) UNIQUE NOT NULL,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at    TIMESTAMPTZ NOT NULL,
  ip_address    VARCHAR(100),
  user_agent    TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);

CREATE TABLE IF NOT EXISTS verifications (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier    VARCHAR(255) NOT NULL,
  value         VARCHAR(255) NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- Better Auth Compatibility Views
CREATE OR REPLACE VIEW "user" AS SELECT * FROM users;
CREATE OR REPLACE VIEW "session" AS SELECT * FROM user_sessions;
CREATE OR REPLACE VIEW "account" AS SELECT * FROM accounts;
CREATE OR REPLACE VIEW "verification" AS SELECT * FROM verifications;

-- ── 2. Onboarding & FAQs ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS onboarding_progress (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guide        VARCHAR(50) NOT NULL CHECK (guide IN ('linkedin', 'email')),
  step_key     VARCHAR(50) NOT NULL,
  completed_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, guide, step_key)
);
CREATE INDEX IF NOT EXISTS idx_onboarding_progress_user ON onboarding_progress(user_id, guide);

CREATE TABLE IF NOT EXISTS faqs (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category   VARCHAR(100) NOT NULL,
  question   TEXT NOT NULL,
  answer     TEXT NOT NULL,
  sort_order INT DEFAULT 0,
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ── 3. Core Table 1: Leads (Identity & Suppression Only) ─────────────────────
CREATE TABLE IF NOT EXISTS leads (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email             VARCHAR(255),
  linkedin_slug     VARCHAR(255),
  profile_url       TEXT,
  first_name        VARCHAR(255),
  last_name         VARCHAR(255),
  company_name      VARCHAR(255),
  source_name       VARCHAR(255) DEFAULT 'Manual',
  is_suppressed     BOOLEAN DEFAULT FALSE,
  suppressed_reason VARCHAR(255),
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_leads_user ON leads(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_user_email
  ON leads(user_id, LOWER(email))
  WHERE email IS NOT NULL AND email <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_user_linkedin
  ON leads(user_id, LOWER(linkedin_slug))
  WHERE linkedin_slug IS NOT NULL AND linkedin_slug <> '';

-- ── 4. Core Table 2: Emails (Sends + Webhook Status Merged) ──────────────────
CREATE TABLE IF NOT EXISTS emails (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lead_id      UUID REFERENCES leads(id) ON DELETE SET NULL,
  resend_id    VARCHAR(255) UNIQUE NOT NULL,
  user_email   VARCHAR(255),
  from_email   VARCHAR(255),
  recipient    VARCHAR(255) NOT NULL,
  subject      VARCHAR(500),
  body         TEXT,
  source_name  VARCHAR(255) DEFAULT 'Manual',
  campaign_id  UUID,
  step_number  INT,
  status       VARCHAR(50) NOT NULL DEFAULT 'sent',
  open_count   INT NOT NULL DEFAULT 0,
  click_count  INT NOT NULL DEFAULT 0,
  is_bot       BOOLEAN NOT NULL DEFAULT FALSE,
  sent_at      TIMESTAMPTZ DEFAULT NOW(),
  delivered_at TIMESTAMPTZ,
  opened_at    TIMESTAMPTZ,
  clicked_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_emails_user ON emails(user_id);
CREATE INDEX IF NOT EXISTS idx_emails_resend_id ON emails(resend_id);
CREATE INDEX IF NOT EXISTS idx_emails_campaign ON emails(campaign_id);
CREATE INDEX IF NOT EXISTS idx_emails_lead ON emails(lead_id);

-- ── 5. Core Table 3: LinkedIn Outreach (Queue + History Merged) ──────────────
CREATE TABLE IF NOT EXISTS linkedin_outreach (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lead_id               UUID REFERENCES leads(id) ON DELETE SET NULL,
  public_identifier     VARCHAR(255) NOT NULL,
  profile_url           TEXT NOT NULL,
  display_name          VARCHAR(255),
  type                  VARCHAR(50) NOT NULL DEFAULT 'personal',
  company_id            VARCHAR(255),
  company_name          VARCHAR(255),
  message_text          TEXT,
  status                VARCHAR(50) NOT NULL DEFAULT 'Pending',
  status_details        TEXT,
  sheet_info            JSONB,
  error                 TEXT,
  unipile_invitation_id VARCHAR(255),
  unipile_chat_id       VARCHAR(255),
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  sent_at               TIMESTAMPTZ,
  accepted_at           TIMESTAMPTZ,
  read_at               TIMESTAMPTZ,
  updated_at            TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_linkedin_outreach_user_public
  ON linkedin_outreach(user_id, LOWER(public_identifier));
CREATE INDEX IF NOT EXISTS idx_linkedin_outreach_user_status
  ON linkedin_outreach(user_id, status);
