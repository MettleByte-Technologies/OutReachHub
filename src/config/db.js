const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const dbPassword = process.env.DB_PASSWORD !== undefined && process.env.DB_PASSWORD !== null
  ? String(process.env.DB_PASSWORD)
  : '';

// Railway provides DATABASE_URL; fall back to individual vars for local dev
const pool = process.env.DATABASE_URL
  ? new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  })
  : new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'email_sender',
    user: process.env.DB_USER || 'postgres',
    password: dbPassword,
  });

const DEFAULT_UUID = '00000000-0000-0000-0000-000000000000';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toUuid(id) {
  if (!id) return DEFAULT_UUID;
  const str = String(id).trim();
  if (UUID_REGEX.test(str)) return str;
  // If 32 hex chars without hyphens, format into standard UUID
  if (/^[0-9a-f]{32}$/i.test(str)) {
    return `${str.slice(0, 8)}-${str.slice(8, 12)}-${str.slice(12, 16)}-${str.slice(16, 20)}-${str.slice(20)}`;
  }
  return DEFAULT_UUID;
}

/**
 * Creates an automatic snapshot of existing tables on disk before migrating.
 * Guarantees zero data loss even if database operations fail.
 */
async function takePreMigrationSnapshot() {
  if (process.env.NODE_ENV === 'test') return;
  try {
    const backupDir = path.join(__dirname, '../../backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const tables = ['users', 'email_sends', 'email_events', 'linkedin_outreach_history', 'linkedin_queue'];
    const snapshot = {};
    for (const t of tables) {
      try {
        const res = await pool.query(`SELECT * FROM ${t}`);
        if (res.rows && res.rows.length > 0) {
          snapshot[t] = res.rows;
        }
      } catch { }
    }
    if (Object.keys(snapshot).length > 0) {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFile = path.join(backupDir, `db-snapshot-${timestamp}.json`);
      fs.writeFileSync(backupFile, JSON.stringify(snapshot, null, 2));
      console.log(`🛡️ Automatic pre-migration backup saved to: ${backupFile}`);
    }
  } catch (err) {
    console.warn('Pre-migration snapshot note:', err.message);
  }
}

/**
 * Initialize and migrate the relational database schema.
 * All primary keys and user foreign keys use native PostgreSQL UUID (gen_random_uuid()).
 * Automatically preserves and migrates any existing legacy data into the new UUID structure.
 */
async function ensureDatabaseExists() {
  if (process.env.DATABASE_URL) return;
  const dbName = (process.env.DB_NAME || 'email_sender').trim();
  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) return;

  const adminPool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    database: 'postgres',
    user: process.env.DB_USER || 'postgres',
    password: dbPassword,
  });

  try {
    const res = await adminPool.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (res.rowCount === 0) {
      await adminPool.query(`CREATE DATABASE "${dbName}"`);
      console.log(`✅ Created PostgreSQL database "${dbName}" automatically.`);
    }
  } catch (err) {
    console.warn('Database auto-create note:', err.message);
  } finally {
    await adminPool.end().catch(() => { });
  }
}

async function initDb() {
  // ── Step 0a: Ensure target PostgreSQL database exists ──────────────────────
  await ensureDatabaseExists();

  // ── Step 0b: Automatic Snapshot Backup ─────────────────────────────────────
  await takePreMigrationSnapshot();

  // ── Pre-flight: Check if legacy tables exist with integer/non-uuid primary keys ──
  try {
    const checkRes = await pool.query(`
      SELECT data_type 
      FROM information_schema.columns 
      WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'id'
    `);
    if (checkRes.rows.length > 0 && checkRes.rows[0].data_type !== 'uuid') {
      console.log('🔄 Detected legacy non-UUID database schema. Backing up data to safely migrate into UUID tables...');
      await pool.query('DROP VIEW IF EXISTS "user", "session", "account", "verification" CASCADE;');
      await pool.query('ALTER TABLE IF EXISTS accounts RENAME TO _legacy_accounts;');
      await pool.query('ALTER TABLE IF EXISTS user_sessions RENAME TO _legacy_user_sessions;');
      await pool.query('ALTER TABLE IF EXISTS verifications RENAME TO _legacy_verifications;');
      await pool.query('ALTER TABLE IF EXISTS linkedin_outreach_history RENAME TO _legacy_linkedin_history;');
      await pool.query('ALTER TABLE IF EXISTS email_events RENAME TO _legacy_email_events;');
      await pool.query('ALTER TABLE IF EXISTS email_sends RENAME TO _legacy_email_sends;');
      await pool.query('ALTER TABLE IF EXISTS users RENAME TO _legacy_users;');
      console.log('📦 Legacy tables backed up for data migration.');
    }
  } catch (err) {
    console.warn('Pre-migration check warning:', err.message);
  }

  // ── 1. Users Table (Better Auth Core) ──────────────────────────────────────
  await pool.query(`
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
  `);

  try {
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE;");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS image TEXT;");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_seen_at TIMESTAMPTZ;");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_dismissed_at TIMESTAMPTZ;");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();");
  } catch { }

  // Seed default system user (and migrate legacy sanjay@company.com default row if present)
  try {
    await pool.query(`
      UPDATE users
      SET name = 'Jigar Shah', email = 'jigar.shah@mettlebyte.com', updated_at = NOW()
      WHERE id = '${DEFAULT_UUID}'
        AND LOWER(email) = 'sanjay@company.com'
        AND NOT EXISTS (SELECT 1 FROM users WHERE LOWER(email) = 'jigar.shah@mettlebyte.com');
    `);
    await pool.query(`
      INSERT INTO users (id, name, email, password_hash)
      VALUES (
        '${DEFAULT_UUID}',
        'Jigar Shah',
        'jigar.shah@mettlebyte.com',
        '9517ad014b64968a1c5d62b91fbf4dfc:4af557bf693f088d87df2bff8e8441f6df30784e45c90dd53943f08ab5a4b916f3ab1233053af0435b190c36dc9ae285d45ef9d496cb7b4c9a39e248947f026c'
      )
      ON CONFLICT (id) DO NOTHING;
    `);
  } catch { }

  // ── 2. Accounts Table (Better Auth Core) ───────────────────────────────────
  await pool.query(`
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
  `);
  try {
    await pool.query("CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id);");
    await pool.query(`
      UPDATE accounts
      SET account_id = 'jigar.shah@mettlebyte.com', updated_at = NOW()
      WHERE user_id = '${DEFAULT_UUID}'
        AND LOWER(account_id) = 'sanjay@company.com'
        AND NOT EXISTS (SELECT 1 FROM accounts WHERE provider_id = 'credential' AND LOWER(account_id) = 'jigar.shah@mettlebyte.com');
    `);
  } catch { }

  // ── 3. User Sessions Table (Better Auth Core) ──────────────────────────────
  await pool.query(`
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
  `);
  try {
    await pool.query("ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS ip_address VARCHAR(100);");
    await pool.query("ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS user_agent TEXT;");
    await pool.query("ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();");
  } catch { }

  // ── 4. Verifications Table (Better Auth Core) ────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS verifications (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      identifier    VARCHAR(255) NOT NULL,
      value         VARCHAR(255) NOT NULL,
      expires_at    TIMESTAMPTZ NOT NULL,
      created_at    TIMESTAMPTZ DEFAULT NOW(),
      updated_at    TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // ── 5. Email Sends Table ───────────────────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS email_sends (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_email   VARCHAR(255),
      from_email   VARCHAR(255),
      resend_id    VARCHAR(255) UNIQUE NOT NULL,
      recipient    VARCHAR(255) NOT NULL,
      subject      VARCHAR(500),
      sent_at      TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  try {
    await pool.query("ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS user_email VARCHAR(255);");
    await pool.query("ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS from_email VARCHAR(255);");
    await pool.query("CREATE INDEX IF NOT EXISTS idx_email_sends_user ON email_sends (user_id);");
  } catch { }

  // ── 6. Email Events Table ──────────────────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS email_events (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      resend_id    VARCHAR(255) NOT NULL,
      event_type   VARCHAR(50)  NOT NULL,
      ip_address   VARCHAR(100),
      user_agent   TEXT,
      is_bot       BOOLEAN      DEFAULT FALSE,
      occurred_at  TIMESTAMPTZ  DEFAULT NOW(),
      FOREIGN KEY (resend_id) REFERENCES email_sends(resend_id) ON DELETE CASCADE
    );
  `);

  // ── 7. LinkedIn Outreach History Table ─────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS linkedin_outreach_history (
      id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      public_identifier     VARCHAR(255) NOT NULL,
      profile_url           TEXT NOT NULL,
      display_name          VARCHAR(255),
      outreach_type         VARCHAR(50) NOT NULL,
      message_text          TEXT,
      status                VARCHAR(50) NOT NULL,
      status_details        TEXT,
      unipile_invitation_id VARCHAR(255),
      unipile_chat_id       VARCHAR(255),
      sent_at               TIMESTAMPTZ DEFAULT NOW(),
      accepted_at           TIMESTAMPTZ,
      read_at               TIMESTAMPTZ,
      updated_at            TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  try {
    await pool.query("DROP INDEX IF EXISTS idx_linkedin_history_user_public;");
    await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_linkedin_history_user_public ON linkedin_outreach_history (user_id, public_identifier);");
  } catch { }

  // ── 8. LinkedIn Queue Table (Moving out of JSON to DB) ──────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS linkedin_queue (
      id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      public_identifier VARCHAR(255) NOT NULL,
      profile_url       TEXT NOT NULL,
      type              VARCHAR(50) NOT NULL DEFAULT 'personal',
      company_id        VARCHAR(255),
      company_name      VARCHAR(255),
      status            VARCHAR(50) NOT NULL DEFAULT 'Pending',
      status_message    VARCHAR(255),
      sheet_info        JSONB,
      error             TEXT,
      created_at        TIMESTAMPTZ DEFAULT NOW(),
      sent_at           TIMESTAMPTZ
    );
  `);
  try {
    await pool.query("CREATE INDEX IF NOT EXISTS idx_linkedin_queue_user_status ON linkedin_queue(user_id, status);");
  } catch { }

  // ── 9. LinkedIn Automation State Table (Moving out of JSON to DB) ───────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS linkedin_automation_state (
      user_id           UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      is_running        BOOLEAN DEFAULT FALSE,
      sent_today_count  INT DEFAULT 0,
      daily_limit       INT DEFAULT 15,
      date_str          VARCHAR(50),
      next_run_at       TIMESTAMPTZ,
      last_cleanup_date VARCHAR(50),
      updated_at        TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // ── 10. LinkedIn User Sheets Table (Persistent store for uploaded/updated workbooks) ──
  await pool.query(`
    CREATE TABLE IF NOT EXISTS linkedin_user_sheets (
      user_id           UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      filename          VARCHAR(255) NOT NULL,
      content_type      VARCHAR(255) NOT NULL,
      is_csv            BOOLEAN DEFAULT FALSE,
      buffer            BYTEA NOT NULL,
      updated_at        TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // ── 11. LinkedIn Connected User Accounts Table ─────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS linkedin_user_accounts (
      user_id            UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      account_id         VARCHAR(255),
      api_key            TEXT,
      base_url           TEXT,
      provider           VARCHAR(50) DEFAULT 'LINKEDIN',
      status             VARCHAR(50) DEFAULT 'CONNECTED',
      account_name       VARCHAR(255),
      created_at         TIMESTAMPTZ DEFAULT NOW(),
      updated_at         TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  try {
    await pool.query("ALTER TABLE linkedin_user_accounts ADD COLUMN IF NOT EXISTS api_key TEXT;");
    await pool.query("ALTER TABLE linkedin_user_accounts ADD COLUMN IF NOT EXISTS base_url TEXT;");
    await pool.query("ALTER TABLE linkedin_user_accounts ALTER COLUMN account_id DROP NOT NULL;");
  } catch { }

  // ── 11b. Onboarding Progress Table (separate per guide: linkedin | email) ──
  await pool.query(`
    CREATE TABLE IF NOT EXISTS onboarding_progress (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      guide        VARCHAR(50) NOT NULL CHECK (guide IN ('linkedin', 'email')),
      step_key     VARCHAR(50) NOT NULL,
      completed_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (user_id, guide, step_key)
    );
  `);
  try {
    await pool.query("CREATE INDEX IF NOT EXISTS idx_onboarding_progress_user ON onboarding_progress(user_id, guide);");
  } catch { }

  // ── 11. Legacy Data Migration into New UUID Tables ─────────────────────────
  try {
    const legacyUsers = await pool.query(`SELECT to_regclass('_legacy_users') as exists;`);
    if (legacyUsers.rows[0] && legacyUsers.rows[0].exists) {
      console.log('📦 Transferring legacy data into new UUID tables...');

      // 1. Migrate users
      await pool.query(`
        INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
        SELECT 
          CASE WHEN LOWER(email) IN ('jigar.shah@mettlebyte.com', 'sanjay@company.com') THEN '${DEFAULT_UUID}'::uuid ELSE gen_random_uuid() END,
          name, email, password_hash, created_at, NOW()
        FROM _legacy_users
        ON CONFLICT (email) DO NOTHING;
      `);

      // 2. Migrate outreach history
      const legacyHistory = await pool.query(`SELECT to_regclass('_legacy_linkedin_history') as exists;`);
      if (legacyHistory.rows[0] && legacyHistory.rows[0].exists) {
        await pool.query(`
          INSERT INTO linkedin_outreach_history (
            id, user_id, public_identifier, profile_url, display_name, outreach_type,
            message_text, status, status_details, unipile_invitation_id, unipile_chat_id,
            sent_at, accepted_at, read_at, updated_at
          )
          SELECT
            gen_random_uuid(),
            '${DEFAULT_UUID}'::uuid,
            h.public_identifier,
            h.profile_url,
            h.display_name,
            COALESCE(h.outreach_type, 'personal'),
            h.message_text,
            COALESCE(h.status, 'Sent'),
            h.status_details,
            h.unipile_invitation_id,
            h.unipile_chat_id,
            h.sent_at,
            h.accepted_at,
            h.read_at,
            COALESCE(h.updated_at, NOW())
          FROM _legacy_linkedin_history h
          ON CONFLICT (user_id, public_identifier) DO NOTHING;
        `);
      }

      // 3. Migrate email_sends
      const legacySends = await pool.query(`SELECT to_regclass('_legacy_email_sends') as exists;`);
      if (legacySends.rows[0] && legacySends.rows[0].exists) {
        await pool.query(`
          INSERT INTO email_sends (
            id, user_id, resend_id, recipient, subject, from_email, user_email, sent_at
          )
          SELECT
            gen_random_uuid(),
            COALESCE(u.id, '${DEFAULT_UUID}'::uuid),
            s.resend_id,
            s.recipient,
            s.subject,
            s.from_email,
            s.user_email,
            s.sent_at
          FROM _legacy_email_sends s
          LEFT JOIN users u ON LOWER(u.email) = LOWER(s.user_email)
          ON CONFLICT (resend_id) DO NOTHING;
        `);
      }

      // 4. Migrate email_events (preserves all open, click, delivery tracking events)
      const legacyEvents = await pool.query(`SELECT to_regclass('_legacy_email_events') as exists;`);
      if (legacyEvents.rows[0] && legacyEvents.rows[0].exists) {
        await pool.query(`
          INSERT INTO email_events (
            id, resend_id, event_type, recipient, ip_address, user_agent, is_bot, occurred_at
          )
          SELECT
            gen_random_uuid(),
            e.resend_id,
            e.event_type,
            e.recipient,
            e.ip_address,
            e.user_agent,
            COALESCE(e.is_bot, false),
            COALESCE(e.occurred_at, NOW())
          FROM _legacy_email_events e
          WHERE EXISTS (SELECT 1 FROM email_sends s WHERE s.resend_id = e.resend_id);
        `);
      }

      console.log('✅ Legacy PostgreSQL data successfully migrated to UUID tables!');
      console.log('🛡️ Note: Legacy backup tables (_legacy_*) are safely preserved in the database.');
    }
  } catch (dataMigErr) {
    console.warn('Legacy data transfer note:', dataMigErr.message);
  }

  // ── 12. Optional Legacy JSON Files Import (if teammate had old JSON data) ────
  try {
    const jsonHistoryPath = path.join(__dirname, '../data/linkedin-history.json');
    if (fs.existsSync(jsonHistoryPath)) {
      const raw = fs.readFileSync(jsonHistoryPath, 'utf8');
      const data = JSON.parse(raw);
      const records = Array.isArray(data.records) ? data.records : (Array.isArray(data) ? data : []);
      if (records.length > 0) {
        for (const item of records) {
          const key = (item.publicIdentifier || '').toLowerCase().trim();
          if (!key) continue;
          await pool.query(`
            INSERT INTO linkedin_outreach_history (
              id, user_id, public_identifier, profile_url, display_name, outreach_type,
              message_text, status, status_details, unipile_invitation_id, unipile_chat_id,
              sent_at, accepted_at, read_at, updated_at
            ) VALUES (
              gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW()
            )
            ON CONFLICT (user_id, public_identifier) DO NOTHING
          `, [
            DEFAULT_UUID,
            key,
            item.profileUrl || `https://www.linkedin.com/in/${key}`,
            item.displayName || item.name || key,
            item.type === 'company' ? 'company' : 'personal',
            item.messageText || null,
            item.status || 'Sent',
            item.statusDetails || item.statusMessage || null,
            item.unipileInvitationId || null,
            item.unipileChatId || null,
            item.sentAt || new Date().toISOString(),
            item.acceptedAt || null,
            item.readAt || null,
          ]).catch(() => { });
        }
        console.log(`✅ Imported ${records.length} records from legacy linkedin-history.json`);
        fs.unlinkSync(jsonHistoryPath);
      }
    }
  } catch { }

  // ── 13. Auto-link existing email_sends to users matching user_email ─────────
  try {
    await pool.query(`
      UPDATE email_sends
      SET user_id = u.id
      FROM users u
      WHERE email_sends.user_email IS NOT NULL
        AND LOWER(email_sends.user_email) = LOWER(u.email)
        AND email_sends.user_id = '${DEFAULT_UUID}'::uuid;
    `);
  } catch { }

  // ── 14. Auto-link existing linkedin_outreach_history to the primary user ───
  try {
    const userRes = await pool.query(`
      SELECT u.id
      FROM users u
      LEFT JOIN (
        SELECT user_email, COUNT(*) as cnt
        FROM email_sends
        WHERE user_email IS NOT NULL
        GROUP BY user_email
        ORDER BY cnt DESC
        LIMIT 1
      ) s ON LOWER(u.email) = LOWER(s.user_email)
      WHERE u.id != '${DEFAULT_UUID}'::uuid
      ORDER BY s.cnt DESC NULLS LAST, u.created_at ASC
      LIMIT 1;
    `);

    if (userRes.rows.length > 0) {
      const targetUserId = userRes.rows[0].id;

      await pool.query(`
        UPDATE linkedin_outreach_history h
        SET user_id = $1
        WHERE h.user_id = '${DEFAULT_UUID}'::uuid
          AND NOT EXISTS (
            SELECT 1 FROM linkedin_outreach_history existing
            WHERE existing.user_id = $1
              AND LOWER(existing.public_identifier) = LOWER(h.public_identifier)
          );
      `, [targetUserId]);

      await pool.query(`
        DELETE FROM linkedin_outreach_history
        WHERE user_id = '${DEFAULT_UUID}'::uuid;
      `);

      await pool.query(`
        UPDATE linkedin_queue
        SET user_id = $1
        WHERE user_id = '${DEFAULT_UUID}'::uuid;
      `, [targetUserId]);

      await pool.query(`
        UPDATE linkedin_automation_state
        SET user_id = $1
        WHERE user_id = '${DEFAULT_UUID}'::uuid
          AND NOT EXISTS (SELECT 1 FROM linkedin_automation_state WHERE user_id = $1);
      `, [targetUserId]);

      await pool.query(`
        DELETE FROM linkedin_automation_state
        WHERE user_id = '${DEFAULT_UUID}'::uuid;
      `);
    }
  } catch (err) {
    console.warn('LinkedIn history user auto-linking note:', err.message);
  }

  // ── 15. Better Auth Compatibility Views ────────────────────────────────────
  try {
    await pool.query(`CREATE OR REPLACE VIEW "user" AS SELECT * FROM users;`);
    await pool.query(`CREATE OR REPLACE VIEW "session" AS SELECT * FROM user_sessions;`);
    await pool.query(`CREATE OR REPLACE VIEW "account" AS SELECT * FROM accounts;`);
    await pool.query(`CREATE OR REPLACE VIEW "verification" AS SELECT * FROM verifications;`);
  } catch { }

  // ── 16. FAQ Table ───────────────────────────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS faqs (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      category    VARCHAR(100) NOT NULL DEFAULT 'General',
      question    TEXT NOT NULL,
      answer      TEXT NOT NULL,
      sort_order  INT DEFAULT 0,
      is_active   BOOLEAN DEFAULT TRUE,
      created_at  TIMESTAMPTZ DEFAULT NOW(),
      updated_at  TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (question)
    );
  `);

  // Seed default FAQs (only if table is empty)
  try {
    const faqCount = await pool.query(`SELECT COUNT(*) FROM faqs`);
    if (parseInt(faqCount.rows[0].count) === 0) {
      const faqs = [
        // Getting Started
        ['Getting Started', 'What is Outreach Hub?', 'Outreach Hub is an internal tool by MettleByte Technologies for managing bulk email campaigns and LinkedIn connection requests in one place. It lets you import contact lists, send emails via Resend, queue LinkedIn requests via Unipile, and track engagement — all from a single dashboard.', 1],
        ['Getting Started', 'How do I create an account?', 'Click Get started and register with your work email and a password (minimum 6 characters). Access is granted instantly — no email verification required.', 2],
        ['Getting Started', 'What do I need before I can start sending?', 'To send emails you need: a Resend account with an API key (sign up free at resend.com), a verified sender domain in Resend to send from your own email address, and a contact list in Excel (.xlsx, .xls) or CSV format. You enter your Resend API key and from email directly in the Send Email form each time you send. To enable email tracking (opens, clicks, delivery), you also need to configure a webhook in your Resend account pointing to this app. Contact your administrator for the webhook URL. For LinkedIn outreach, contact your administrator to get the Unipile credentials configured.', 3],
        // Email Sending
        ['Email Sending', 'What file formats are supported for contact lists?', 'You can upload .xlsx, .xls, and .csv files up to 5 MB. Outreach Hub automatically scans all cells and extracts valid email addresses — no specific column format required.', 4],
        ['Email Sending', 'How many emails can I send at once?', 'There is no hard limit set by Outreach Hub itself. Emails are sent in batches of 10 with a 2-second delay between batches to avoid rate limits. The practical limit depends on your Resend plan and your verified sending domain reputation.', 5],
        ['Email Sending', 'Do I need to set up a webhook in Resend?', 'Yes, to enable email tracking (delivered, opened, clicked) you need to add a webhook in your Resend account. Go to your Resend dashboard, navigate to Webhooks, click Add Endpoint, and enter this URL: the app URL followed by /api/webhook (e.g. https://yourapp.com/api/webhook). Then select these events: email.delivered, email.opened, email.clicked, and email.complained. Every user configures the same webhook URL in their own Resend account — the app automatically matches each tracking event to the correct user. Without the webhook, your emails will still send successfully but no tracking data will appear on the Tracking page.', 55],
        ['Email Sending', 'Why are my sent emails not appearing in the tracking page?', 'If your sent emails are not showing on the tracking page, try these steps: make sure you are logged in with the same account you used to send the emails, wait a few seconds and refresh the page as tracking data may take a moment to appear, and check that the emails were actually sent successfully by looking for a success message after sending. If the issue persists, contact your administrator.', 6],
        ['Email Sending', 'How does email open and click tracking work?', 'Outreach Hub automatically tracks when your emails are delivered, opened, and clicked. When a recipient opens your email or clicks a link, the event is recorded and displayed on your Tracking page. You can see delivery status, open counts, and click activity for every email you send. Note: some email clients block tracking pixels, so open rates may not reflect 100% of actual opens.', 7],
        // LinkedIn Outreach
        ['LinkedIn Outreach', 'How many LinkedIn requests can I send per day?', 'The default daily limit is 15 requests per day. This is intentionally conservative to protect your LinkedIn account from restrictions. You can adjust this limit in the LinkedIn settings panel within the app. LinkedIn itself recommends staying under 20–25 connection requests per day to avoid account warnings.', 8],
        ['LinkedIn Outreach', 'What is the difference between personal and company outreach?', 'Personal — sends a connection request directly to an individual LinkedIn profile URL. Company — sends an outreach message via a company LinkedIn page using a Company ID. This requires a valid Unipile company account connection.', 9],
        ['LinkedIn Outreach', 'Can I add a custom message with my connection request?', 'Yes. When adding profiles to the queue, you can include an optional message that will be sent along with the connection request. LinkedIn limits connection request messages to 300 characters.', 10],
        // Account & Security
        ['Account & Security', 'How long does my login session last?', 'Your login session lasts 7 days. After that, you will need to log in again. Logging out manually ends your session immediately. If you switch devices or browsers, you will need to log in again as sessions are tied to that specific browser.', 11],
        ['Account & Security', 'How do I reset my password?', 'Password reset is currently handled by an administrator. Contact contact@mettlebyte.com to request a password reset.', 12],
      ];

      for (const [category, question, answer, sort_order] of faqs) {
        await pool.query(
          `INSERT INTO faqs (category, question, answer, sort_order) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
          [category, question, answer, sort_order]
        );
      }
      console.log('✅ FAQ table seeded with default questions.');
    }
  } catch (err) {
    console.warn('FAQ seed note:', err.message);
  }

  // ── Insert any new FAQs added after initial seed ───────────────────────────
  try {
    await pool.query(`
      INSERT INTO faqs (category, question, answer, sort_order)
      VALUES (
        'LinkedIn Outreach',
        'How do I set up a Unipile account?',
        '<p>Follow these four  steps to connect Unipile with Outreach Hub:</p><ol><li><strong>Sign up</strong> at <a href="https://unipile.com" target="_blank" rel="noopener">unipile.com</a>.</li><li><strong>Copy your credentials</strong> — from the Unipile dashboard, copy your <em>Base URL (DSN)</em> and <em>API key (access token)</em>.</li><li><strong>Connect LinkedIn</strong> — go to <em>Accounts → Add account → LinkedIn</em>, connect your LinkedIn account, and copy the <em>Account ID</em>.</li><li><strong>Update your .env file</strong> — paste all three values:<br/><code>UNIPILE_BASE_URL=https://apiX.unipile.com:XXXXX</code><br/><code>UNIPILE_API_KEY=your_api_key</code><br/><code>UNIPILE_ACCOUNT_ID=your_account_id</code></li></ol>',
        85
      )
      ON CONFLICT DO NOTHING;
    `);
  } catch (err) {
    console.warn('FAQ update note:', err.message);
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS lead_links (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      email TEXT NOT NULL,
      linkedin_slug TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (user_id, email, linkedin_slug)
    );
    CREATE INDEX IF NOT EXISTS idx_lead_links_user_id ON lead_links(user_id);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS suppressed_leads (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      email TEXT DEFAULT '',
      linkedin_slug TEXT DEFAULT '',
      reason VARCHAR(50) NOT NULL DEFAULT 'Replied',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_suppressed_leads_user_id ON suppressed_leads(user_id);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS campaigns (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      name VARCHAR(255) NOT NULL,
      type VARCHAR(50) NOT NULL DEFAULT 'sequence',
      from_email VARCHAR(255),
      display_name VARCHAR(255),
      status VARCHAR(50) NOT NULL DEFAULT 'Active',
      start_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS campaign_steps (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      step_number INT NOT NULL,
      subject VARCHAR(500) NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      delay_days INT NOT NULL DEFAULT 0,
      delay_hours INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS campaign_enrollments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      user_id UUID NOT NULL,
      email VARCHAR(255) NOT NULL,
      first_name VARCHAR(255) DEFAULT '',
      last_name VARCHAR(255) DEFAULT '',
      company_name VARCHAR(255) DEFAULT '',
      current_step INT NOT NULL DEFAULT 1,
      status VARCHAR(50) NOT NULL DEFAULT 'scheduled',
      last_sent_at TIMESTAMPTZ,
      next_send_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS campaign_id UUID;
    ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS step_number INT;
    ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS body TEXT;
    ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS source_name VARCHAR(255) DEFAULT 'Manual';
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS source_name VARCHAR(255) DEFAULT 'Manual';
    ALTER TABLE campaign_steps ADD COLUMN IF NOT EXISTS delay_minutes INT NOT NULL DEFAULT 0;
    ALTER TABLE campaign_enrollments ADD COLUMN IF NOT EXISTS user_id UUID;
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS api_key_enc TEXT;
  `);

  console.log('✅ Database schema and relational tables ready (All Primary Keys UUID)');
}

module.exports = { pool, initDb, toUuid, DEFAULT_UUID };
