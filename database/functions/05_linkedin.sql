-- ============================================================================
-- OutReachHub — LinkedIn Outreach PostgreSQL Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_linkedin_queue_add(
  p_id                UUID,
  p_user_id           UUID,
  p_public_identifier VARCHAR,
  p_profile_url       TEXT,
  p_type              VARCHAR,
  p_company_id        VARCHAR,
  p_company_name      VARCHAR,
  p_status            VARCHAR,
  p_status_details    TEXT,
  p_sheet_info        JSONB,
  p_error             TEXT,
  p_created_at        TIMESTAMPTZ
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_lead_id UUID;
BEGIN
  v_lead_id := fn_leads_upsert_by_linkedin(
    p_user_id,
    p_public_identifier,
    p_profile_url,
    NULL,
    p_company_name,
    'LinkedIn'
  );

  INSERT INTO linkedin_outreach (
    id, user_id, lead_id, public_identifier, profile_url, type, company_id, company_name,
    status, status_details, sheet_info, error, created_at, updated_at
  )
  VALUES (
    p_id, p_user_id, v_lead_id, LOWER(TRIM(p_public_identifier)), p_profile_url,
    COALESCE(NULLIF(p_type, ''), 'personal'), p_company_id, p_company_name,
    COALESCE(NULLIF(p_status, ''), 'Pending'), p_status_details, p_sheet_info, p_error,
    COALESCE(p_created_at, NOW()), NOW()
  )
  ON CONFLICT (user_id, LOWER(public_identifier)) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_queue_clear(p_user_id UUID)
RETURNS VOID
LANGUAGE sql
AS $$
  DELETE FROM linkedin_outreach WHERE user_id = p_user_id AND status = 'Pending';
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_queue_update(
  p_id             UUID,
  p_status         VARCHAR DEFAULT NULL,
  p_status_details TEXT DEFAULT NULL,
  p_sent_at        TIMESTAMPTZ DEFAULT NULL,
  p_error          TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE sql
AS $$
  UPDATE linkedin_outreach
  SET status         = COALESCE(p_status, status),
      status_details = COALESCE(p_status_details, status_details),
      sent_at        = COALESCE(p_sent_at, sent_at),
      error          = COALESCE(p_error, error),
      updated_at     = NOW()
  WHERE id = p_id;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_get_sent_cache()
RETURNS TABLE (
  user_id           UUID,
  public_identifier VARCHAR
)
LANGUAGE sql
STABLE
AS $$
  SELECT user_id, LOWER(public_identifier) AS public_identifier
  FROM linkedin_outreach
  WHERE status NOT IN ('Pending', 'Failed');
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_record_history(
  p_user_id               UUID,
  p_public_identifier     VARCHAR,
  p_profile_url           TEXT,
  p_display_name          VARCHAR,
  p_type                  VARCHAR,
  p_message_text          TEXT,
  p_status                VARCHAR,
  p_status_details        TEXT,
  p_unipile_invitation_id VARCHAR,
  p_unipile_chat_id       VARCHAR,
  p_sent_at               TIMESTAMPTZ,
  p_accepted_at           TIMESTAMPTZ,
  p_read_at               TIMESTAMPTZ,
  p_updated_at            TIMESTAMPTZ DEFAULT NOW()
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_lead_id UUID;
BEGIN
  v_lead_id := fn_leads_upsert_by_linkedin(
    p_user_id,
    p_public_identifier,
    p_profile_url,
    p_display_name,
    NULL,
    'LinkedIn'
  );

  INSERT INTO linkedin_outreach (
    user_id, lead_id, public_identifier, profile_url, display_name, type,
    message_text, status, status_details, unipile_invitation_id, unipile_chat_id,
    sent_at, accepted_at, read_at, updated_at
  )
  VALUES (
    p_user_id, v_lead_id, LOWER(TRIM(p_public_identifier)), p_profile_url, p_display_name,
    COALESCE(NULLIF(p_type, ''), 'personal'), p_message_text, COALESCE(NULLIF(p_status, ''), 'Sent'),
    p_status_details, p_unipile_invitation_id, p_unipile_chat_id,
    p_sent_at, p_accepted_at, p_read_at, COALESCE(p_updated_at, NOW())
  )
  ON CONFLICT (user_id, LOWER(public_identifier)) DO UPDATE SET
    lead_id               = COALESCE(EXCLUDED.lead_id, linkedin_outreach.lead_id),
    display_name          = COALESCE(EXCLUDED.display_name, linkedin_outreach.display_name),
    status                = EXCLUDED.status,
    status_details        = EXCLUDED.status_details,
    message_text          = COALESCE(EXCLUDED.message_text, linkedin_outreach.message_text),
    unipile_invitation_id = COALESCE(EXCLUDED.unipile_invitation_id, linkedin_outreach.unipile_invitation_id),
    unipile_chat_id       = COALESCE(EXCLUDED.unipile_chat_id, linkedin_outreach.unipile_chat_id),
    sent_at               = COALESCE(EXCLUDED.sent_at, linkedin_outreach.sent_at),
    accepted_at           = COALESCE(EXCLUDED.accepted_at, linkedin_outreach.accepted_at),
    read_at               = COALESCE(EXCLUDED.read_at, linkedin_outreach.read_at),
    updated_at            = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_list_history(p_user_id UUID)
RETURNS TABLE (
  "userId"              UUID,
  "publicIdentifier"    VARCHAR,
  "profileUrl"          TEXT,
  "displayName"         VARCHAR,
  "outreachType"        VARCHAR,
  "messageText"         TEXT,
  status                VARCHAR,
  "statusDetails"       TEXT,
  "unipileInvitationId" VARCHAR,
  "unipileChatId"       VARCHAR,
  "sentAt"              TIMESTAMPTZ,
  "acceptedAt"          TIMESTAMPTZ,
  "readAt"              TIMESTAMPTZ,
  "updatedAt"           TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    user_id AS "userId",
    public_identifier AS "publicIdentifier",
    profile_url AS "profileUrl",
    display_name AS "displayName",
    type AS "outreachType",
    message_text AS "messageText",
    status,
    status_details AS "statusDetails",
    unipile_invitation_id AS "unipileInvitationId",
    unipile_chat_id AS "unipileChatId",
    sent_at AS "sentAt",
    accepted_at AS "acceptedAt",
    read_at AS "readAt",
    updated_at AS "updatedAt"
  FROM linkedin_outreach
  WHERE user_id = p_user_id
    AND status <> 'Pending'
  ORDER BY COALESCE(sent_at, created_at) DESC;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_get_sent_today_count(p_user_id UUID)
RETURNS INT
LANGUAGE sql
STABLE
AS $$
  SELECT COUNT(*)::INT
  FROM linkedin_outreach
  WHERE user_id = p_user_id
    AND sent_at >= CURRENT_DATE
    AND status NOT IN ('Pending', 'Failed');
$$;


-- ── LinkedIn Supporting Tables Functions ─────────────────────────────────────

CREATE OR REPLACE FUNCTION fn_linkedin_get_user_sheet(p_user_id UUID)
RETURNS TABLE (
  filename     VARCHAR,
  content_type VARCHAR,
  is_csv       BOOLEAN,
  buffer       BYTEA
)
LANGUAGE sql
STABLE
AS $$
  SELECT filename, content_type, is_csv, file_data AS buffer
  FROM linkedin_user_sheets
  WHERE user_id = p_user_id
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_save_user_sheet(
  p_user_id      UUID,
  p_filename     VARCHAR,
  p_content_type VARCHAR,
  p_is_csv       BOOLEAN,
  p_file_data    BYTEA
)
RETURNS TABLE (
  filename     VARCHAR,
  content_type VARCHAR,
  is_csv       BOOLEAN,
  buffer       BYTEA
)
LANGUAGE sql
AS $$
  INSERT INTO linkedin_user_sheets (user_id, filename, content_type, is_csv, file_data, updated_at)
  VALUES (p_user_id, p_filename, p_content_type, COALESCE(p_is_csv, FALSE), p_file_data, NOW())
  ON CONFLICT (user_id) DO UPDATE SET
    filename     = EXCLUDED.filename,
    content_type = EXCLUDED.content_type,
    is_csv       = EXCLUDED.is_csv,
    file_data    = EXCLUDED.file_data,
    updated_at   = NOW()
  RETURNING filename, content_type, is_csv, file_data AS buffer;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_delete_user_sheet(p_user_id UUID)
RETURNS VOID
LANGUAGE sql
AS $$
  DELETE FROM linkedin_user_sheets WHERE user_id = p_user_id;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_get_automation_state(p_user_id UUID)
RETURNS TABLE (
  is_running    BOOLEAN,
  daily_limit   INT,
  sent_today    INT,
  delay_min_sec INT,
  delay_max_sec INT,
  last_sent_at  TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT is_running, daily_limit, sent_today, delay_min_sec, delay_max_sec, last_sent_at
  FROM linkedin_automation_state
  WHERE user_id = p_user_id
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_save_automation_state(
  p_user_id       UUID,
  p_is_running    BOOLEAN,
  p_daily_limit   INT,
  p_sent_today    INT,
  p_delay_min_sec INT,
  p_delay_max_sec INT,
  p_last_sent_at  TIMESTAMPTZ
)
RETURNS TABLE (
  is_running    BOOLEAN,
  daily_limit   INT,
  sent_today    INT,
  delay_min_sec INT,
  delay_max_sec INT,
  last_sent_at  TIMESTAMPTZ
)
LANGUAGE sql
AS $$
  INSERT INTO linkedin_automation_state (
    user_id, is_running, daily_limit, sent_today, delay_min_sec, delay_max_sec, last_sent_at, updated_at
  )
  VALUES (
    p_user_id,
    COALESCE(p_is_running, FALSE),
    COALESCE(p_daily_limit, 20),
    COALESCE(p_sent_today, 0),
    COALESCE(p_delay_min_sec, 60),
    COALESCE(p_delay_max_sec, 180),
    p_last_sent_at,
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    is_running    = EXCLUDED.is_running,
    daily_limit   = EXCLUDED.daily_limit,
    sent_today    = EXCLUDED.sent_today,
    delay_min_sec = EXCLUDED.delay_min_sec,
    delay_max_sec = EXCLUDED.delay_max_sec,
    last_sent_at  = EXCLUDED.last_sent_at,
    updated_at    = NOW()
  RETURNING is_running, daily_limit, sent_today, delay_min_sec, delay_max_sec, last_sent_at;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_get_user_account(p_user_id UUID)
RETURNS TABLE (
  account_id   VARCHAR,
  api_key      TEXT,
  base_url     TEXT,
  provider     VARCHAR,
  status       VARCHAR,
  account_name VARCHAR,
  created_at   TIMESTAMPTZ,
  updated_at   TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT account_id, api_key, base_url, provider, status, account_name, created_at, updated_at
  FROM linkedin_user_accounts
  WHERE user_id = p_user_id
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_save_user_account(
  p_user_id      UUID,
  p_account_id   VARCHAR DEFAULT NULL,
  p_api_key      TEXT DEFAULT NULL,
  p_base_url     TEXT DEFAULT NULL,
  p_provider     VARCHAR DEFAULT 'LINKEDIN',
  p_status       VARCHAR DEFAULT 'CONNECTED',
  p_account_name VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  account_id   VARCHAR,
  api_key      TEXT,
  base_url     TEXT,
  provider     VARCHAR,
  status       VARCHAR,
  account_name VARCHAR,
  created_at   TIMESTAMPTZ,
  updated_at   TIMESTAMPTZ
)
LANGUAGE sql
AS $$
  INSERT INTO linkedin_user_accounts (
    user_id, account_id, api_key, base_url, provider, status, account_name, created_at, updated_at
  )
  VALUES (
    p_user_id, p_account_id, p_api_key, p_base_url,
    COALESCE(NULLIF(p_provider, ''), 'LINKEDIN'),
    COALESCE(NULLIF(p_status, ''), 'CONNECTED'),
    p_account_name, NOW(), NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    account_id   = COALESCE(EXCLUDED.account_id, linkedin_user_accounts.account_id),
    api_key      = COALESCE(EXCLUDED.api_key, linkedin_user_accounts.api_key),
    base_url     = COALESCE(EXCLUDED.base_url, linkedin_user_accounts.base_url),
    provider     = COALESCE(NULLIF(EXCLUDED.provider, ''), linkedin_user_accounts.provider),
    status       = COALESCE(NULLIF(EXCLUDED.status, ''), linkedin_user_accounts.status),
    account_name = COALESCE(EXCLUDED.account_name, linkedin_user_accounts.account_name),
    updated_at   = NOW()
  RETURNING account_id, api_key, base_url, provider, status, account_name, created_at, updated_at;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_delete_user_account(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
  v_deleted INT;
BEGIN
  DELETE FROM linkedin_user_accounts WHERE user_id = p_user_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$$;

CREATE OR REPLACE FUNCTION fn_linkedin_list_queue(p_user_id UUID)
RETURNS TABLE (
  id                 UUID,
  "userId"           UUID,
  type               VARCHAR,
  "publicIdentifier" VARCHAR,
  "profileUrl"       TEXT,
  "companyId"        VARCHAR,
  "companyName"      VARCHAR,
  status             VARCHAR,
  "statusMessage"    TEXT,
  "sheetInfo"        JSONB,
  error              TEXT,
  "createdAt"        TIMESTAMPTZ,
  "sentAt"           TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    id,
    user_id AS "userId",
    type,
    public_identifier AS "publicIdentifier",
    profile_url AS "profileUrl",
    company_id AS "companyId",
    company_name AS "companyName",
    status,
    status_details AS "statusMessage",
    sheet_info AS "sheetInfo",
    error,
    created_at AS "createdAt",
    sent_at AS "sentAt"
  FROM linkedin_outreach
  WHERE user_id = p_user_id
  ORDER BY created_at ASC;
$$;
