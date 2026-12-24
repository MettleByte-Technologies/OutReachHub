-- ============================================================================
-- OutReachHub — Email & Tracking PostgreSQL Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_email_record_send(
  p_user_id     UUID,
  p_resend_id   VARCHAR,
  p_recipient   VARCHAR,
  p_subject     VARCHAR,
  p_body        TEXT DEFAULT NULL,
  p_source_name VARCHAR DEFAULT 'Manual',
  p_user_email  VARCHAR DEFAULT NULL,
  p_from_email  VARCHAR DEFAULT NULL,
  p_campaign_id UUID DEFAULT NULL,
  p_step_number INT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_lead_id UUID;
BEGIN
  v_lead_id := fn_leads_upsert_by_email(
    p_user_id,
    p_recipient,
    NULL,
    NULL,
    NULL,
    COALESCE(p_source_name, 'Manual')
  );

  INSERT INTO emails (
    user_id, lead_id, resend_id, user_email, from_email,
    recipient, subject, body, source_name, campaign_id, step_number, status
  )
  VALUES (
    p_user_id, v_lead_id, p_resend_id, p_user_email, p_from_email,
    p_recipient, p_subject, p_body, COALESCE(p_source_name, 'Manual'),
    p_campaign_id, p_step_number, 'sent'
  )
  ON CONFLICT (resend_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION fn_email_get_signals(
  p_user_id    UUID,
  p_user_email VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  email_sent_count         INT,
  custom_domain_sent_count INT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    COUNT(*)::INT AS email_sent_count,
    COUNT(*) FILTER (
      WHERE from_email IS NOT NULL
        AND TRIM(from_email) <> ''
        AND LOWER(from_email) NOT LIKE '%@resend.dev%'
    )::INT AS custom_domain_sent_count
  FROM emails
  WHERE user_id = p_user_id
     OR (p_user_email IS NOT NULL AND LOWER(user_email) = LOWER(p_user_email));
$$;

CREATE OR REPLACE FUNCTION fn_tracking_email_exists(p_resend_id VARCHAR)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS(SELECT 1 FROM emails WHERE resend_id = p_resend_id);
$$;

CREATE OR REPLACE FUNCTION fn_tracking_record_event(
  p_resend_id  VARCHAR,
  p_event_type VARCHAR,
  p_is_bot     BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  id         UUID,
  resend_id  VARCHAR,
  status     VARCHAR,
  is_bot     BOOLEAN,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_norm_status VARCHAR;
  v_new_prio    INT;
BEGIN
  v_norm_status := CASE LOWER(TRIM(p_event_type))
    WHEN 'email.bounced'    THEN 'bounced'
    WHEN 'bounced'          THEN 'bounced'
    WHEN 'email.complained' THEN 'complained'
    WHEN 'complained'       THEN 'complained'
    WHEN 'email.clicked'    THEN 'clicked'
    WHEN 'clicked'          THEN 'clicked'
    WHEN 'email.opened'     THEN 'opened'
    WHEN 'opened'           THEN 'opened'
    WHEN 'email.delivered'  THEN 'delivered'
    WHEN 'delivered'        THEN 'delivered'
    ELSE 'sent'
  END;

  v_new_prio := CASE v_norm_status
    WHEN 'bounced'    THEN 5
    WHEN 'complained' THEN 5
    WHEN 'clicked'    THEN 4
    WHEN 'opened'     THEN 3
    WHEN 'delivered'  THEN 2
    ELSE 1
  END;

  RETURN QUERY
  UPDATE emails e
  SET
    status = CASE
      WHEN v_new_prio > (
        CASE e.status
          WHEN 'bounced'    THEN 5
          WHEN 'complained' THEN 5
          WHEN 'clicked'    THEN 4
          WHEN 'opened'     THEN 3
          WHEN 'delivered'  THEN 2
          ELSE 1
        END
      ) THEN v_norm_status
      ELSE e.status
    END,
    delivered_at = CASE WHEN v_norm_status = 'delivered' THEN COALESCE(e.delivered_at, NOW()) ELSE e.delivered_at END,
    opened_at    = CASE WHEN v_norm_status = 'opened'    THEN COALESCE(e.opened_at, NOW())    ELSE e.opened_at END,
    clicked_at   = CASE WHEN v_norm_status = 'clicked'   THEN COALESCE(e.clicked_at, NOW())   ELSE e.clicked_at END,
    open_count   = CASE WHEN v_norm_status = 'opened'    THEN e.open_count + 1                ELSE e.open_count END,
    click_count  = CASE WHEN v_norm_status = 'clicked'   THEN e.click_count + 1               ELSE e.click_count END,
    is_bot       = e.is_bot OR COALESCE(p_is_bot, FALSE)
  WHERE e.resend_id = p_resend_id
  RETURNING e.id, e.resend_id, e.status, e.is_bot, NOW() AS updated_at;
END;
$$;

CREATE OR REPLACE FUNCTION fn_tracking_get_emails(
  p_user_id    UUID,
  p_user_email VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  resend_id    VARCHAR,
  recipient    VARCHAR,
  subject      VARCHAR,
  from_email   VARCHAR,
  user_email   VARCHAR,
  sent_at      TIMESTAMPTZ,
  delivered    BOOLEAN,
  delivered_at TIMESTAMPTZ,
  opened       BOOLEAN,
  opened_at    TIMESTAMPTZ,
  human_opens  INT,
  clicked      BOOLEAN,
  clicked_at   TIMESTAMPTZ,
  complained   BOOLEAN,
  lead_status  VARCHAR
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    e.resend_id,
    e.recipient,
    e.subject,
    e.from_email,
    e.user_email,
    e.sent_at,
    (e.delivered_at IS NOT NULL OR e.status IN ('delivered', 'opened', 'clicked', 'bounced', 'complained')) AS delivered,
    e.delivered_at,
    (e.opened_at IS NOT NULL OR e.open_count > 0 OR e.status IN ('opened', 'clicked')) AS opened,
    e.opened_at,
    CASE WHEN e.is_bot THEN 0 ELSE e.open_count END AS human_opens,
    (e.clicked_at IS NOT NULL OR e.click_count > 0 OR e.status = 'clicked') AS clicked,
    e.clicked_at,
    (e.status = 'complained') AS complained,
    CASE WHEN l.is_suppressed THEN l.suppressed_reason ELSE NULL END AS lead_status
  FROM emails e
  LEFT JOIN leads l ON l.id = e.lead_id
  WHERE e.user_id = p_user_id
     OR (p_user_email IS NOT NULL AND LOWER(e.user_email) = LOWER(p_user_email))
  ORDER BY e.sent_at DESC;
$$;

CREATE OR REPLACE FUNCTION fn_tracking_get_stats(
  p_user_id    UUID,
  p_user_email VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  total_sent       BIGINT,
  total_delivered  BIGINT,
  total_opened     BIGINT,
  total_clicked    BIGINT,
  total_complained BIGINT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    COUNT(*) AS total_sent,
    COUNT(*) FILTER (WHERE delivered_at IS NOT NULL OR status IN ('delivered', 'opened', 'clicked', 'bounced', 'complained')) AS total_delivered,
    COUNT(*) FILTER (WHERE opened_at IS NOT NULL OR open_count > 0 OR status IN ('opened', 'clicked')) AS total_opened,
    COUNT(*) FILTER (WHERE clicked_at IS NOT NULL OR click_count > 0 OR status = 'clicked') AS total_clicked,
    COUNT(*) FILTER (WHERE status = 'complained') AS total_complained
  FROM emails
  WHERE user_id = p_user_id
     OR (p_user_email IS NOT NULL AND LOWER(user_email) = LOWER(p_user_email));
$$;

CREATE OR REPLACE FUNCTION fn_tracking_get_event_count(
  p_user_id    UUID,
  p_user_email VARCHAR DEFAULT NULL
)
RETURNS INT
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(SUM(
    (CASE WHEN delivered_at IS NOT NULL THEN 1 ELSE 0 END) +
    open_count +
    click_count +
    (CASE WHEN status IN ('bounced', 'complained') THEN 1 ELSE 0 END)
  ), 0)::INT
  FROM emails
  WHERE user_id = p_user_id
     OR (p_user_email IS NOT NULL AND LOWER(user_email) = LOWER(p_user_email));
$$;
