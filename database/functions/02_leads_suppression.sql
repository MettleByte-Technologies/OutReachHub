-- ============================================================================
-- OutReachHub — Leads & Suppression PostgreSQL Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_leads_upsert_by_email(
  p_user_id      UUID,
  p_email        VARCHAR,
  p_first_name   VARCHAR DEFAULT NULL,
  p_last_name    VARCHAR DEFAULT NULL,
  p_company_name VARCHAR DEFAULT NULL,
  p_source_name  VARCHAR DEFAULT 'Manual'
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_clean_email VARCHAR := NULLIF(LOWER(TRIM(COALESCE(p_email, ''))), '');
  v_lead_id     UUID;
BEGIN
  IF v_clean_email IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_lead_id
  FROM leads
  WHERE user_id = p_user_id AND LOWER(email) = v_clean_email
  LIMIT 1;

  IF v_lead_id IS NOT NULL THEN
    UPDATE leads
    SET first_name   = COALESCE(NULLIF(first_name, ''), NULLIF(p_first_name, '')),
        last_name    = COALESCE(NULLIF(last_name, ''), NULLIF(p_last_name, '')),
        company_name = COALESCE(NULLIF(company_name, ''), NULLIF(p_company_name, '')),
        updated_at   = NOW()
    WHERE id = v_lead_id;
    RETURN v_lead_id;
  END IF;

  INSERT INTO leads (user_id, email, first_name, last_name, company_name, source_name)
  VALUES (p_user_id, v_clean_email, p_first_name, p_last_name, p_company_name, COALESCE(NULLIF(p_source_name, ''), 'Manual'))
  RETURNING id INTO v_lead_id;

  RETURN v_lead_id;
END;
$$;

CREATE OR REPLACE FUNCTION fn_leads_upsert_by_linkedin(
  p_user_id       UUID,
  p_linkedin_slug VARCHAR,
  p_profile_url   TEXT DEFAULT NULL,
  p_first_name    VARCHAR DEFAULT NULL,
  p_company_name  VARCHAR DEFAULT NULL,
  p_source_name   VARCHAR DEFAULT 'LinkedIn'
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_clean_slug VARCHAR := NULLIF(LOWER(TRIM(COALESCE(p_linkedin_slug, ''))), '');
  v_lead_id    UUID;
BEGIN
  IF v_clean_slug IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_lead_id
  FROM leads
  WHERE user_id = p_user_id AND LOWER(linkedin_slug) = v_clean_slug
  LIMIT 1;

  IF v_lead_id IS NOT NULL THEN
    UPDATE leads
    SET profile_url  = COALESCE(NULLIF(profile_url, ''), NULLIF(p_profile_url, '')),
        first_name   = COALESCE(NULLIF(first_name, ''), NULLIF(p_first_name, '')),
        company_name = COALESCE(NULLIF(company_name, ''), NULLIF(p_company_name, '')),
        updated_at   = NOW()
    WHERE id = v_lead_id;
    RETURN v_lead_id;
  END IF;

  INSERT INTO leads (user_id, linkedin_slug, profile_url, first_name, company_name, source_name)
  VALUES (p_user_id, v_clean_slug, p_profile_url, p_first_name, p_company_name, COALESCE(NULLIF(p_source_name, ''), 'LinkedIn'))
  RETURNING id INTO v_lead_id;

  RETURN v_lead_id;
END;
$$;

CREATE OR REPLACE FUNCTION fn_leads_link(
  p_user_id       UUID,
  p_email         VARCHAR,
  p_linkedin_slug VARCHAR
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_email       VARCHAR := NULLIF(LOWER(TRIM(COALESCE(p_email, ''))), '');
  v_slug        VARCHAR := NULLIF(LOWER(TRIM(COALESCE(p_linkedin_slug, ''))), '');
  v_email_id    UUID;
  v_linkedin_id UUID;
BEGIN
  IF v_email IS NULL OR v_slug IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_email_id FROM leads WHERE user_id = p_user_id AND LOWER(email) = v_email LIMIT 1;
  SELECT id INTO v_linkedin_id FROM leads WHERE user_id = p_user_id AND LOWER(linkedin_slug) = v_slug LIMIT 1;

  IF v_email_id IS NOT NULL AND v_linkedin_id IS NOT NULL AND v_email_id <> v_linkedin_id THEN
    UPDATE emails SET lead_id = v_email_id WHERE lead_id = v_linkedin_id;
    UPDATE linkedin_outreach SET lead_id = v_email_id WHERE lead_id = v_linkedin_id;
    UPDATE campaign_enrollments SET lead_id = v_email_id WHERE lead_id = v_linkedin_id;
    DELETE FROM leads WHERE id = v_linkedin_id;
    UPDATE leads SET linkedin_slug = v_slug, updated_at = NOW() WHERE id = v_email_id;
    RETURN v_email_id;
  ELSIF v_email_id IS NOT NULL THEN
    UPDATE leads SET linkedin_slug = v_slug, updated_at = NOW() WHERE id = v_email_id;
    RETURN v_email_id;
  ELSIF v_linkedin_id IS NOT NULL THEN
    UPDATE leads SET email = v_email, updated_at = NOW() WHERE id = v_linkedin_id;
    RETURN v_linkedin_id;
  ELSE
    INSERT INTO leads (user_id, email, linkedin_slug)
    VALUES (p_user_id, v_email, v_slug)
    RETURNING id INTO v_email_id;
    RETURN v_email_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION fn_leads_suppress(
  p_user_id       UUID,
  p_email         VARCHAR DEFAULT NULL,
  p_linkedin_slug VARCHAR DEFAULT NULL,
  p_reason        VARCHAR DEFAULT 'Replied'
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_email  VARCHAR := NULLIF(LOWER(TRIM(COALESCE(p_email, ''))), '');
  v_slug   VARCHAR := NULLIF(LOWER(TRIM(COALESCE(p_linkedin_slug, ''))), '');
  v_reason VARCHAR := COALESCE(NULLIF(TRIM(COALESCE(p_reason, '')), ''), 'Replied');
BEGIN
  IF v_email IS NULL AND v_slug IS NULL THEN
    RETURN;
  END IF;

  IF v_email IS NOT NULL THEN
    PERFORM fn_leads_upsert_by_email(p_user_id, v_email);
    UPDATE leads
    SET is_suppressed = TRUE, suppressed_reason = v_reason, updated_at = NOW()
    WHERE user_id = p_user_id AND LOWER(email) = v_email;
  END IF;

  IF v_slug IS NOT NULL THEN
    PERFORM fn_leads_upsert_by_linkedin(p_user_id, v_slug);
    UPDATE leads
    SET is_suppressed = TRUE, suppressed_reason = v_reason, updated_at = NOW()
    WHERE user_id = p_user_id AND LOWER(linkedin_slug) = v_slug;

    UPDATE linkedin_outreach
    SET status = v_reason, updated_at = NOW()
    WHERE user_id = p_user_id AND LOWER(public_identifier) = v_slug;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION fn_leads_get_suppressed(p_user_id UUID)
RETURNS TABLE (
  email             VARCHAR,
  linkedin_slug     VARCHAR,
  suppressed_reason VARCHAR,
  updated_at        TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT l.email, l.linkedin_slug, l.suppressed_reason, l.updated_at
  FROM leads l
  WHERE l.user_id = p_user_id
    AND l.is_suppressed = TRUE
  ORDER BY l.updated_at DESC;
$$;

CREATE OR REPLACE FUNCTION fn_leads_get_tracker_emails(
  p_user_id    UUID,
  p_user_email VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  recipient     VARCHAR,
  from_email    VARCHAR,
  subject       VARCHAR,
  sent_at       TIMESTAMPTZ,
  campaign_id   UUID,
  step_number   INT,
  source_name   VARCHAR,
  step_body     TEXT,
  status        VARCHAR,
  delivered_at  TIMESTAMPTZ,
  opened_at     TIMESTAMPTZ,
  clicked_at    TIMESTAMPTZ,
  linkedin_slug VARCHAR
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    e.recipient,
    COALESCE(e.from_email, c.from_email) AS from_email,
    e.subject,
    e.sent_at,
    e.campaign_id,
    e.step_number,
    COALESCE(e.source_name, c.source_name, 'Manual') AS source_name,
    COALESCE(e.body, cs.body) AS step_body,
    e.status,
    e.delivered_at,
    e.opened_at,
    e.clicked_at,
    l.linkedin_slug
  FROM emails e
  LEFT JOIN leads l ON l.id = e.lead_id
  LEFT JOIN campaigns c ON c.id = e.campaign_id
  LEFT JOIN campaign_steps cs ON cs.campaign_id = e.campaign_id AND cs.step_number = e.step_number
  WHERE e.user_id = p_user_id
     OR (p_user_email IS NOT NULL AND LOWER(e.user_email) = LOWER(p_user_email))
  ORDER BY e.sent_at DESC;
$$;

CREATE OR REPLACE FUNCTION fn_leads_get_tracker_linkedin(p_user_id UUID)
RETURNS TABLE (
  public_identifier VARCHAR,
  profile_url       TEXT,
  status            VARCHAR,
  activity_at       TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    lo.public_identifier,
    lo.profile_url,
    lo.status,
    COALESCE(lo.sent_at, lo.created_at) AS activity_at
  FROM linkedin_outreach lo
  WHERE lo.user_id = p_user_id
  ORDER BY COALESCE(lo.sent_at, lo.created_at) DESC;
$$;
