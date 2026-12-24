-- ============================================================================
-- OutReachHub — Auth PostgreSQL Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_auth_find_user_by_email(p_email VARCHAR)
RETURNS TABLE (
  id                      UUID,
  name                    VARCHAR,
  email                   VARCHAR,
  password_hash           TEXT,
  onboarding_seen_at      TIMESTAMPTZ,
  onboarding_dismissed_at TIMESTAMPTZ,
  created_at              TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT u.id, u.name, u.email, u.password_hash, u.onboarding_seen_at, u.onboarding_dismissed_at, u.created_at
  FROM users u
  WHERE LOWER(u.email) = LOWER(TRIM(p_email))
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION fn_auth_find_user_by_id(p_user_id UUID)
RETURNS TABLE (
  id                      UUID,
  name                    VARCHAR,
  email                   VARCHAR,
  password_hash           TEXT,
  onboarding_seen_at      TIMESTAMPTZ,
  onboarding_dismissed_at TIMESTAMPTZ,
  created_at              TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT u.id, u.name, u.email, u.password_hash, u.onboarding_seen_at, u.onboarding_dismissed_at, u.created_at
  FROM users u
  WHERE u.id = p_user_id
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION fn_auth_create_user(
  p_id            UUID,
  p_name          VARCHAR,
  p_email         VARCHAR,
  p_password_hash TEXT,
  p_created_at    TIMESTAMPTZ DEFAULT NOW()
)
RETURNS TABLE (
  id                      UUID,
  name                    VARCHAR,
  email                   VARCHAR,
  onboarding_seen_at      TIMESTAMPTZ,
  onboarding_dismissed_at TIMESTAMPTZ,
  created_at              TIMESTAMPTZ
)
LANGUAGE sql
AS $$
  INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
  VALUES (p_id, p_name, LOWER(TRIM(p_email)), p_password_hash, p_created_at, p_created_at)
  RETURNING id, name, email, onboarding_seen_at, onboarding_dismissed_at, created_at;
$$;

CREATE OR REPLACE FUNCTION fn_auth_mark_onboarding_seen(
  p_user_id UUID,
  p_seen_at TIMESTAMPTZ DEFAULT NOW()
)
RETURNS TABLE (
  id                      UUID,
  name                    VARCHAR,
  email                   VARCHAR,
  onboarding_seen_at      TIMESTAMPTZ,
  onboarding_dismissed_at TIMESTAMPTZ
)
LANGUAGE sql
AS $$
  UPDATE users
  SET onboarding_seen_at = COALESCE(onboarding_seen_at, p_seen_at),
      updated_at = NOW()
  WHERE id = p_user_id
  RETURNING id, name, email, onboarding_seen_at, onboarding_dismissed_at;
$$;

CREATE OR REPLACE FUNCTION fn_auth_mark_onboarding_dismissed(
  p_user_id      UUID,
  p_dismissed_at TIMESTAMPTZ DEFAULT NOW()
)
RETURNS TABLE (
  id                      UUID,
  name                    VARCHAR,
  email                   VARCHAR,
  onboarding_seen_at      TIMESTAMPTZ,
  onboarding_dismissed_at TIMESTAMPTZ
)
LANGUAGE sql
AS $$
  UPDATE users
  SET onboarding_seen_at = COALESCE(onboarding_seen_at, p_dismissed_at),
      onboarding_dismissed_at = p_dismissed_at,
      updated_at = NOW()
  WHERE id = p_user_id
  RETURNING id, name, email, onboarding_seen_at, onboarding_dismissed_at;
$$;

CREATE OR REPLACE FUNCTION fn_auth_create_session(
  p_id         UUID,
  p_token      VARCHAR,
  p_user_id    UUID,
  p_expires_at TIMESTAMPTZ,
  p_created_at TIMESTAMPTZ DEFAULT NOW()
)
RETURNS VOID
LANGUAGE sql
AS $$
  INSERT INTO user_sessions (id, token, user_id, expires_at, created_at, updated_at)
  VALUES (p_id, p_token, p_user_id, p_expires_at, p_created_at, p_created_at);
$$;

CREATE OR REPLACE FUNCTION fn_auth_validate_session(p_token VARCHAR)
RETURNS TABLE (
  id                      UUID,
  name                    VARCHAR,
  email                   VARCHAR,
  onboarding_seen_at      TIMESTAMPTZ,
  onboarding_dismissed_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT u.id, u.name, u.email, u.onboarding_seen_at, u.onboarding_dismissed_at
  FROM user_sessions s
  JOIN users u ON u.id = s.user_id
  WHERE s.token = p_token
    AND s.expires_at > NOW()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION fn_auth_delete_session(p_token VARCHAR)
RETURNS VOID
LANGUAGE sql
AS $$
  DELETE FROM user_sessions WHERE token = p_token;
$$;

CREATE OR REPLACE FUNCTION fn_auth_delete_user_sessions(p_user_id UUID)
RETURNS VOID
LANGUAGE sql
AS $$
  DELETE FROM user_sessions WHERE user_id = p_user_id;
$$;

CREATE OR REPLACE FUNCTION fn_auth_update_password(
  p_user_id       UUID,
  p_password_hash TEXT
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE users SET password_hash = p_password_hash, updated_at = NOW() WHERE id = p_user_id;
  UPDATE accounts SET password_hash = p_password_hash, updated_at = NOW() WHERE user_id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION fn_auth_save_reset_token(
  p_identifier VARCHAR,
  p_token      VARCHAR,
  p_expires_at TIMESTAMPTZ
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM verifications WHERE identifier = LOWER(TRIM(p_identifier));
  INSERT INTO verifications (id, identifier, value, expires_at)
  VALUES (gen_random_uuid(), LOWER(TRIM(p_identifier)), p_token, p_expires_at);
END;
$$;

CREATE OR REPLACE FUNCTION fn_auth_consume_reset_token(p_token VARCHAR)
RETURNS VARCHAR
LANGUAGE plpgsql
AS $$
DECLARE
  v_identifier VARCHAR;
BEGIN
  SELECT identifier INTO v_identifier
  FROM verifications
  WHERE value = p_token AND expires_at > NOW()
  LIMIT 1;

  IF v_identifier IS NOT NULL THEN
    DELETE FROM verifications WHERE value = p_token;
  END IF;

  RETURN v_identifier;
END;
$$;
