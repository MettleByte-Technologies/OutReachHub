-- ============================================================================
-- OutReachHub — Onboarding & FAQ PostgreSQL Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_onboarding_get_progress(p_user_id UUID)
RETURNS TABLE (
  guide        VARCHAR,
  step_key     VARCHAR,
  completed_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT guide, step_key, completed_at
  FROM onboarding_progress
  WHERE user_id = p_user_id;
$$;

CREATE OR REPLACE FUNCTION fn_onboarding_mark_step(
  p_user_id      UUID,
  p_guide        VARCHAR,
  p_step_key     VARCHAR,
  p_completed_at TIMESTAMPTZ DEFAULT NOW()
)
RETURNS VOID
LANGUAGE sql
AS $$
  INSERT INTO onboarding_progress (user_id, guide, step_key, completed_at)
  VALUES (p_user_id, p_guide, p_step_key, COALESCE(p_completed_at, NOW()))
  ON CONFLICT (user_id, guide, step_key) DO NOTHING;
$$;

CREATE OR REPLACE FUNCTION fn_onboarding_reset_guide(
  p_user_id UUID,
  p_guide   VARCHAR
)
RETURNS VOID
LANGUAGE sql
AS $$
  DELETE FROM onboarding_progress
  WHERE user_id = p_user_id AND guide = p_guide;
$$;

CREATE OR REPLACE FUNCTION fn_onboarding_get_linkedin_signals(p_user_id UUID)
RETURNS TABLE (
  total_cnt INT,
  sent_cnt  INT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    COUNT(*)::INT AS total_cnt,
    COUNT(*) FILTER (WHERE status NOT IN ('Pending', 'Failed') OR sent_at IS NOT NULL)::INT AS sent_cnt
  FROM linkedin_outreach
  WHERE user_id = p_user_id;
$$;

CREATE OR REPLACE FUNCTION fn_faq_list_active()
RETURNS TABLE (
  id         UUID,
  category   VARCHAR,
  question   TEXT,
  answer     TEXT,
  sort_order INT
)
LANGUAGE sql
STABLE
AS $$
  SELECT id, category, question, answer, sort_order
  FROM faqs
  WHERE is_active = TRUE
  ORDER BY sort_order ASC, created_at ASC;
$$;
