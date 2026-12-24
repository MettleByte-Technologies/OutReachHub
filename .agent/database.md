# OutReachHub — Database Architecture

> **Status:** Starting **fresh without a database** (`DB_MODE=mock`). Do **not** migrate the legacy database schema. Once connected via `DB_MODE=postgres`, the database uses **standard PostgreSQL** with the 3-core-table architecture (`leads`, `emails`, `linkedin_outreach`) defined in [LEADS_MIGRATION_PLAN.md](../LEADS_MIGRATION_PLAN.md) and **PostgreSQL functions**.

## Connection & Modes
- **`DB_MODE=mock` (Current Default):** Repositories (`*.repo.ts` / `*.store.ts`) use in-memory/mock implementations; no PostgreSQL connection is required to run or develop the monolith.
- **`DB_MODE=postgres` (Target):** Uses `pg` Pool in `app/api/src/config/db.ts` configured via `DATABASE_URL` or `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`.

## Core Schema Architecture (3 Core Tables + Supporting Tables)
- **Core Tables (No Duplicated Statuses):**
  - `leads` — Per-user contact identity and suppression (`is_suppressed`, `suppressed_reason`), with partial unique indexes on `(user_id, LOWER(email))` and `(user_id, LOWER(linkedin_slug))`.
  - `emails` — Merges sent email records and Resend webhook tracking (`status`, `open_count`, `click_count`, `is_bot`, `sent_at`, `delivered_at`, `opened_at`, `clicked_at`) with `lead_id` FK. Status upgrades strictly by priority (`bounced` / `complained` > `clicked` > `opened` > `delivered` > `sent`).
  - `linkedin_outreach` — Merges LinkedIn queue and outreach history (`Pending` → `Sent` → `Accepted` → `Read` / `Failed`) with `lead_id` FK and unique index on `(user_id, public_identifier)`.
- **Supporting Tables:**
  - Auth & App: `users`, `accounts`, `user_sessions`, `verifications`, `onboarding_progress`, `faqs` (plus Better Auth views `"user"`, `"session"`, `"account"`, `"verification"`).
  - Email Sequences: `campaigns`, `campaign_steps`, `campaign_enrollments` (with `lead_id`).
  - Per-user LinkedIn Settings/Files: `linkedin_user_accounts`, `linkedin_automation_state`, `linkedin_user_sheets`.

## PostgreSQL Functions Strategy (Target)
- All PostgreSQL functions (`CREATE OR REPLACE FUNCTION`) live in versioned SQL files under `database/functions/` (do **not** use `CREATE PROCEDURE` / `CALL`).
- Backend repositories (`app/api/src/modules/<module>/*.repo.ts` / `*.store.ts`) invoke functions using parameterized `pg` Pool queries:
  - Set/row-returning functions (`RETURNS TABLE` / `RETURNS SETOF`): `await pool.query('SELECT * FROM fn_name($1, $2)', [userId, ...])`
  - Scalar or `VOID` functions: `await pool.query('SELECT fn_name($1, $2)', [userId, ...])`
- Always pass the authenticated `user_id` from `req.user.id` as an explicit `p_user_id UUID` parameter to every user-owned PostgreSQL function.

## Migration Guidelines
- Store fresh table DDL in `database/migrations/` and PostgreSQL functions in `database/functions/`.
- Add indexes on `(user_id)`, high-frequency lookup columns (`resend_id`, `status, next_send_at`), and per-user partial unique indexes on `leads`.
