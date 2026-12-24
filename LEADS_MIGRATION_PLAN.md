# Database Structure & 3-Core-Table Migration Plan

This document outlines the current PostgreSQL schema, the new **3-core-table architecture** (`leads`, `emails`, `linkedin_outreach`) with **no duplicated statuses**, concrete data examples, webhook status update rules, the zero-data-loss migration plan, and the rollback plan.

---

## 1. Current Database Structure

Based on `src/config/db.js`, the database currently has **18 tables** and **4 compatibility views**:

### Auth & Onboarding (5 tables + 4 views)
- `users` — User accounts (`id` UUID PK, `name`, `email`, `password_hash`, onboarding timestamps)
- `accounts` — Auth provider credentials (`user_id` → `users.id`)
- `user_sessions` — Active login sessions (`user_id` → `users.id`)
- `verifications` — Verification tokens (standalone)
- `onboarding_progress` — Per-user checklist progress (`user_id` → `users.id`)
- Views: `"user"`, `"session"`, `"account"`, `"verification"` (Better Auth aliases)

### Email & Tracking (2 tables)
- `email_sends` — Sent email records (`user_id` → `users.id`, unique `resend_id`, `recipient`, `subject`, `body`, `campaign_id`, `step_number`, `source_name`)
- `email_events` — Webhook tracking events (`delivered`, `opened`, `clicked`, etc.) linked by `resend_id` → `email_sends.resend_id`

### Campaigns / Sequences (3 tables)
- `campaigns` — Email sequence campaigns (`id` UUID PK, `user_id`, `name`, `type`, `from_email`, `status`, `source_name`, `api_key_enc`)
- `campaign_steps` — Ordered steps (`campaign_id` → `campaigns.id`)
- `campaign_enrollments` — Enrolled recipients (`campaign_id` → `campaigns.id`, `user_id`, `email`, `current_step`, `status`, `next_send_at`)

### LinkedIn Outreach (5 tables)
- `linkedin_outreach_history` — Sent/accepted/read LinkedIn outreach (`user_id` → `users.id`, unique per `(user_id, public_identifier)`)
- `linkedin_queue` — Queued requests (`user_id` → `users.id`, `sheet_info` JSONB, `status`)
- `linkedin_automation_state` — Daily limit & automation state (1:1 with `users`)
- `linkedin_user_sheets` — Uploaded Excel/CSV binary (`BYTEA`, 1:1 with `users`)
- `linkedin_user_accounts` — Unipile LinkedIn connection credentials (1:1 with `users`)

### Shared / Content (3 tables)
- `lead_links` — Maps `email` ↔ `linkedin_slug` per `user_id`
- `suppressed_leads` — Opt-outs/replied leads by `email` and/or `linkedin_slug` per `user_id`
- `faqs` — App FAQ entries (standalone)

---

## 2. Target Architecture: 3 Core Tables (No Duplicated Statuses)

Because multiple users can sign up, connect their own Resend/LinkedIn accounts, and contact the **same** target email or LinkedIn profile, all lead records and outreach rows are **scoped per `user_id`**.

Status is stored **only** in the channel table (`emails` or `linkedin_outreach`), never duplicated on `leads`.

### 1. `leads` *(Contact identity & suppression only — NO email/LinkedIn status columns)*
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
- Contact & suppression fields:
  - `email`, `linkedin_slug`, `profile_url`
  - `first_name`, `last_name`, `company_name`, `source_name`
  - `is_suppressed`, `suppressed_reason`
  - `created_at`, `updated_at`
- **No status conflict** because email and LinkedIn statuses are **not** stored here.
- **Per-user uniqueness (partial unique indexes):**
  - `UNIQUE (user_id, LOWER(email)) WHERE email IS NOT NULL AND email <> ''`
  - `UNIQUE (user_id, LOWER(linkedin_slug)) WHERE linkedin_slug IS NOT NULL AND linkedin_slug <> ''`
  *(Allows User A and User B to contact the same person independently, while preventing duplicates within the same user's account.)*

### 2. `emails` *(Merges `email_sends` + `email_events` into 1 table)*
- 1 row per sent email:
  - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  - `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
  - `lead_id UUID REFERENCES leads(id) ON DELETE SET NULL`
  - `resend_id VARCHAR(255) UNIQUE NOT NULL`
  - `from_email`, `recipient`, `subject`, `body`
  - `campaign_id`, `step_number`
- Status fields on the same row:
  - `status` (`sent` → `delivered` → `opened` → `clicked` / `bounced`)
  - `open_count INT DEFAULT 0`, `click_count INT DEFAULT 0`, `is_bot BOOLEAN DEFAULT FALSE`
  - `sent_at`, `delivered_at`, `opened_at`, `clicked_at`

### 3. `linkedin_outreach` *(Merges `linkedin_queue` + `linkedin_outreach_history` into 1 table)*
- 1 row per LinkedIn target per user:
  - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  - `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
  - `lead_id UUID REFERENCES leads(id) ON DELETE SET NULL`
  - `public_identifier`, `profile_url`, `type`, `company_id`, `company_name`, `message_text`
  - `status` (`Pending` → `Sent` → `Accepted` → `Read` / `Failed`)
  - `status_details`, `sheet_info` (JSONB), `error`
  - `unipile_invitation_id`, `unipile_chat_id`
  - `created_at`, `sent_at`, `accepted_at`, `read_at`
- Unique index on `(user_id, public_identifier)`.

### Supporting Tables That Remain Separate
- **Auth & App:** `users`, `accounts`, `user_sessions`, `verifications`, `onboarding_progress`, `faqs`
- **Per-user LinkedIn settings/files:** `linkedin_user_accounts`, `linkedin_automation_state`, `linkedin_user_sheets`
- **Email sequences:** `campaigns`, `campaign_steps`, `campaign_enrollments` *(with `lead_id REFERENCES leads(id) ON DELETE SET NULL`)*

```
users (id)
 ├──< leads (user_id)
 │     ├──< emails (lead_id)              [replaces email_sends + email_events]
 │     ├──< linkedin_outreach (lead_id)   [replaces linkedin_queue + linkedin_outreach_history]
 │     └──< campaign_enrollments (lead_id)
 ├──< campaigns (user_id) ──< campaign_steps / campaign_enrollments (campaign_id)
 ├─── linkedin_user_accounts (user_id PK)
 ├─── linkedin_automation_state (user_id PK)
 └─── linkedin_user_sheets (user_id PK)
```

---

## 3. Example Data in the Database

Suppose **User A** (`usr-A111`) and **User B** (`usr-B222`) both contact `alex@acme.com` (`alex-smith` on LinkedIn).

### `leads` *(Contact identity & suppression only)*
| id | user_id | email | linkedin_slug | first_name | company_name | source_name | is_suppressed | suppressed_reason |
|---|---|---|---|---|---|---|---|---|
| `lead-101` | `usr-A111` | `alex@acme.com` | `alex-smith` | `Alex` | `Acme Corp` | `Lead Finder` | `false` | `null` |
| `lead-201` | `usr-B222` | `alex@acme.com` | `alex-smith` | `Alex` | `Acme Corp` | `CSV Import` | `false` | `null` |
| `lead-102` | `usr-A111` | `sara@beta.io` | `null` | `Sara` | `Beta IO` | `Manual` | `true` | `Replied` |

### `emails` *(1 row per sent email + its status)*
| id | user_id | lead_id | resend_id | recipient | subject | campaign_id | step_number | status | open_count | click_count | sent_at | opened_at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `em-1` | `usr-A111` | `lead-101` | `re_abc111` | `alex@acme.com` | `Quick intro` | `camp-1` | `1` | `opened` | `2` | `0` | `10:00` | `10:15` |
| `em-2` | `usr-A111` | `lead-101` | `re_abc222` | `alex@acme.com` | `Following up` | `camp-1` | `2` | `delivered` | `0` | `0` | `11:00` | `null` |
| `em-3` | `usr-B222` | `lead-201` | `re_xyz999` | `alex@acme.com` | `Partnership` | `null` | `null` | `sent` | `0` | `0` | `11:30` | `null` |

### `linkedin_outreach` *(1 row per LinkedIn target per user)*
| id | user_id | lead_id | public_identifier | type | status | unipile_invitation_id | sent_at | accepted_at |
|---|---|---|---|---|---|---|---|---|
| `li-1` | `usr-A111` | `lead-101` | `alex-smith` | `personal` | `Accepted` | `inv_8812` | `10:05` | `10:45` |
| `li-2` | `usr-B222` | `lead-201` | `alex-smith` | `personal` | `Pending` | `null` | `null` | `null` |

---

## 4. Resend Webhook Rules for `emails` (No Blind Overwrites)

Resend webhooks can arrive **out of order** (e.g., `opened` before `delivered`) or **multiple times** (e.g., `opened` after `clicked`). To avoid downgrading status:

1. **Upgrade `status` strictly by priority (never downgrade):**
   ```
   bounced / complained  >  clicked  >  opened  >  delivered  >  sent
   ```
   Update `emails.status` only when the incoming event has a higher priority than the current `status`.

2. **Update counters and timestamps independently:**
   - `email.delivered` → `delivered_at = COALESCE(delivered_at, NOW())`
   - `email.opened` → `open_count = open_count + 1`, `opened_at = COALESCE(opened_at, NOW())`
   - `email.clicked` → `click_count = click_count + 1`, `clicked_at = COALESCE(clicked_at, NOW())`
   - `email.bounced` / `email.complained` → set `status` to `'bounced'` / `'complained'`

---

## 5. Zero-Data-Loss Migration Plan

1. **Full Pre-Migration Backup**
   - Extend `takePreMigrationSnapshot()` in `src/config/db.js` to back up `lead_links`, `suppressed_leads`, `campaigns`, `campaign_steps`, and `campaign_enrollments` alongside existing tables into `backups/db-snapshot-*.json`.

2. **Create New Tables & Add `lead_id` (Additive First)**
   - Create `leads` with per-user partial unique indexes.
   - Create `emails` and `linkedin_outreach`.
   - Add `lead_id UUID REFERENCES leads(id) ON DELETE SET NULL` to `campaign_enrollments`.

3. **Backfill Existing Data (Idempotent)**
   1. **Build `leads`:**
      - Merge `lead_links` (`email` + `linkedin_slug` pairs).
      - Upsert distinct `(user_id, LOWER(recipient))` from `email_sends`.
      - Enrich `first_name`, `last_name`, `company_name` from `campaign_enrollments`.
      - Upsert distinct `(user_id, LOWER(public_identifier))` from `linkedin_outreach_history` and `linkedin_queue`.
      - Apply `is_suppressed = TRUE` and `suppressed_reason` from `suppressed_leads`.
   2. **Populate `emails`:**
      - Copy all rows from `email_sends`, link `lead_id` via `(user_id, LOWER(recipient))`, and aggregate `email_events` (`status` by priority, `open_count`, `click_count`, `delivered_at`, `opened_at`, `clicked_at`, `is_bot`).
   3. **Populate `linkedin_outreach`:**
      - Copy `linkedin_outreach_history` and any un-sent `linkedin_queue` rows, linking `lead_id` via `(user_id, LOWER(public_identifier))`.
   4. **Backfill `campaign_enrollments.lead_id`:**
      - Match `(user_id, LOWER(email))` against `leads`.

4. **Update Backend Modules**
   - Update `src/modules/leads/`, `email/`, `tracking/`, `campaigns/`, and `linkedin/` to read/write `leads`, `emails`, and `linkedin_outreach`.

5. **Verify & Archive Legacy Tables**
   - Run `npm run migrate` and `npm test`, verify row counts match.
   - Rename old tables (`email_sends`, `email_events`, `linkedin_queue`, `linkedin_outreach_history`, `lead_links`, `suppressed_leads`) with a `_legacy_` prefix as a safety net.

---

## 6. Rollback Plan (Developer Runbook)

Use **Scenario A** if you are rolling back immediately after migration (no new production data to keep).  
Use **Scenario B** if users have already created new leads, emails, or LinkedIn outreach under the new schema and you must preserve that data.

> **Before starting either scenario:**
> 1. Stop the Node.js server / background workers so no writes happen mid-rollback.
> 2. Take a quick backup of the current database (`pg_dump` or `takePreMigrationSnapshot()`).

---

### Scenario A: Immediate Rollback (Right after migration)

1. **Revert the application code** to the commit before the 3-table migration:
   ```bash
   git log --oneline -n 5
   git revert <migration-commit-sha>
   ```
2. **Connect to PostgreSQL** (`psql -U postgres -d email_sender`) and restore the `_legacy_*` tables:
   ```sql
   BEGIN;

   ALTER TABLE IF EXISTS _legacy_email_sends RENAME TO email_sends;
   ALTER TABLE IF EXISTS _legacy_email_events RENAME TO email_events;
   ALTER TABLE IF EXISTS _legacy_linkedin_queue RENAME TO linkedin_queue;
   ALTER TABLE IF EXISTS _legacy_linkedin_outreach_history RENAME TO linkedin_outreach_history;
   ALTER TABLE IF EXISTS _legacy_lead_links RENAME TO lead_links;
   ALTER TABLE IF EXISTS _legacy_suppressed_leads RENAME TO suppressed_leads;

   ALTER TABLE campaign_enrollments DROP COLUMN IF EXISTS lead_id;

   DROP TABLE IF EXISTS emails CASCADE;
   DROP TABLE IF EXISTS linkedin_outreach CASCADE;
   DROP TABLE IF EXISTS leads CASCADE;

   COMMIT;
   ```
3. **Verify & restart:**
   ```bash
   npm test
   npm start
   ```

---

### Scenario B: Later Rollback (After live usage with new data)

1. **Revert the application code** (do **not** start the server yet):
   ```bash
   git revert <migration-commit-sha>
   ```
2. **Re-create the old tables** by running the old `initDb()` once, or run `npm run migrate` on the reverted code:
   ```bash
   npm run migrate
   ```
   *(This recreates `email_sends`, `email_events`, `linkedin_queue`, `linkedin_outreach_history`, `lead_links`, and `suppressed_leads` if they were archived/dropped.)*

3. **Copy all data back from `leads`, `emails`, and `linkedin_outreach`** in `psql`:
   ```sql
   BEGIN;

   -- 1. Restore lead_links
   INSERT INTO lead_links (user_id, email, linkedin_slug, created_at)
   SELECT user_id, email, linkedin_slug, created_at
   FROM leads
   WHERE COALESCE(email, '') <> '' AND COALESCE(linkedin_slug, '') <> ''
   ON CONFLICT (user_id, email, linkedin_slug) DO NOTHING;

   -- 2. Restore suppressed_leads
   INSERT INTO suppressed_leads (user_id, email, linkedin_slug, reason, created_at)
   SELECT user_id, COALESCE(email, ''), COALESCE(linkedin_slug, ''), COALESCE(suppressed_reason, 'Replied'), updated_at
   FROM leads
   WHERE is_suppressed = TRUE;

   -- 3. Restore email_sends
   INSERT INTO email_sends (id, user_id, from_email, resend_id, recipient, subject, body, campaign_id, step_number, sent_at)
   SELECT id, user_id, from_email, resend_id, recipient, subject, body, campaign_id, step_number, sent_at
   FROM emails
   ON CONFLICT (resend_id) DO NOTHING;

   -- 4. Restore summary email_events from timestamps
   INSERT INTO email_events (resend_id, event_type, is_bot, occurred_at)
   SELECT resend_id, 'delivered', is_bot, delivered_at FROM emails WHERE delivered_at IS NOT NULL;

   INSERT INTO email_events (resend_id, event_type, is_bot, occurred_at)
   SELECT resend_id, 'opened', is_bot, opened_at FROM emails WHERE opened_at IS NOT NULL;

   INSERT INTO email_events (resend_id, event_type, is_bot, occurred_at)
   SELECT resend_id, 'clicked', is_bot, clicked_at FROM emails WHERE clicked_at IS NOT NULL;

   -- 5. Restore linkedin_queue (Pending / Failed)
   INSERT INTO linkedin_queue (id, user_id, public_identifier, profile_url, type, company_id, company_name, status, status_message, sheet_info, error, created_at, sent_at)
   SELECT id, user_id, public_identifier, profile_url, type, company_id, company_name, status, status_details, sheet_info, error, created_at, sent_at
   FROM linkedin_outreach
   WHERE status IN ('Pending', 'Failed');

   -- 6. Restore linkedin_outreach_history (Sent / Accepted / Read)
   INSERT INTO linkedin_outreach_history (id, user_id, public_identifier, profile_url, outreach_type, message_text, status, status_details, unipile_invitation_id, unipile_chat_id, sent_at, accepted_at, read_at)
   SELECT id, user_id, public_identifier, profile_url, type, message_text, status, status_details, unipile_invitation_id, unipile_chat_id, sent_at, accepted_at, read_at
   FROM linkedin_outreach
   WHERE status NOT IN ('Pending', 'Failed')
   ON CONFLICT (user_id, public_identifier) DO NOTHING;

   COMMIT;
   ```
4. **Verify row counts** before dropping new tables:
   ```sql
   SELECT
     (SELECT COUNT(*) FROM emails) AS new_emails,
     (SELECT COUNT(*) FROM email_sends) AS restored_email_sends,
     (SELECT COUNT(*) FROM linkedin_outreach) AS new_linkedin,
     (SELECT COUNT(*) FROM linkedin_queue) + (SELECT COUNT(*) FROM linkedin_outreach_history) AS restored_linkedin;
   ```
5. **Drop the 3-table-design objects** once counts match:
   ```sql
   BEGIN;
   ALTER TABLE campaign_enrollments DROP COLUMN IF EXISTS lead_id;
   DROP TABLE IF EXISTS emails CASCADE;
   DROP TABLE IF EXISTS linkedin_outreach CASCADE;
   DROP TABLE IF EXISTS leads CASCADE;
   COMMIT;
   ```
6. **Run tests & restart the app:**
   ```bash
   npm test
   npm start
   ```
