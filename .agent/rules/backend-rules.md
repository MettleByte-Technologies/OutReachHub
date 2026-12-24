---
trigger: glob
globs: "app/api/**"
description: Backend rules for OutReachHub API
---

Rules for all backend code in OutReachHub (`app/api/`). They follow `AGENTS.md`, `.agent/architecture.md`, `.agent/database.md`, and `.agent/conventions.md`. Ask the owner before changing a rule or adding or replacing a library. Do not guess names, versions, commands, or numbers.

## 1. Stack and environment
- Node.js (`>= 18.0.0`), TypeScript (`^5.8.2`), and Express (`^4.21.2`) in a `pnpm` workspace (`@outreach-hub/api`).
- PostgreSQL accessed via `pg` (`^8.14.1`) Pool with raw parameterized SQL. No ORM.
- Auth via `better-auth` (`^1.2.5`) in `postgres` mode and token/session store in `mock` mode.
- Integrations & utilities: `resend` (email + webhooks), Unipile (LinkedIn), Clay & Instantly (lead finder), `node-cron` (scheduler), `multer` (uploads), `exceljs` (spreadsheets).
- Dual DB mode controlled by `DB_MODE`: `mock` (default, in-memory/mock stores) or `postgres` (PostgreSQL).
- Tests: Jest + Supertest (`pnpm --filter @outreach-hub/api test` or `pnpm test`).

## 2. Layout
```
app/api/src/
  server.ts
  config/        auth.ts, db.ts, env.ts
  middlewares/   errorHandler.ts, requireAuth.ts
  jobs/          background / cron jobs
  types/         express.d.ts
  __tests__/     Jest + Supertest integration tests
  modules/
    auth/
    email/       (also handles campaigns)
    faq/
    lead-finder/
    leads/
    linkedin/
    onboarding/
    tracking/
```
- Code is grouped by feature under `app/api/src/modules/<feature>/`.
- Shared DTOs and status union types live in `packages/shared/src/` (`@outreach-hub/shared`), not duplicated in `app/api/`.

## 3. Files and layering
- Follow the module file pattern: `*.routes.ts`, `*.controller.ts`, `*.service.ts`, `*.repo.ts` / `*.store.ts`.
- Routes stay thin (define endpoints, attach middleware, validate inputs).
- Controllers parse `req.params`, `req.body`, and `req.user`, call services, and send HTTP status + JSON.
- Services hold business logic and external API calls (Resend, Unipile, Clay, Instantly).
- Repositories / stores (`*.repo.ts` / `*.store.ts`) hold all SQL and PostgreSQL function calls. SQL lives nowhere else except `database/migrations/` and `database/functions/`.
- Every user-owned query or PostgreSQL function call MUST scope by `req.user.id` (passed as `p_user_id UUID`). Never trust `userId` from `req.body` or `req.query`.
- Always use parameterized SQL (`$1, $2, ...`); never interpolate user input into SQL strings.

## 4. Code style and verification
- Strict TypeScript; avoid `any`. Define explicit interfaces for API responses and DB rows.
- Verify changes with `pnpm typecheck` and `pnpm test`.

## 5. API, auth, and error handling
- Health check: `GET /health`.
- Feature routers are mounted under `/api/*` (`/api/auth`, `/api/faq`, `/api`, `/api/linkedin`, `/api/onboarding`, `/api/leads`).
- Protected `/api/*` routes use `requireAuth` and MUST return `401` JSON on unauthenticated requests — never HTML redirects.
- Public exceptions: `/health`, `/api/auth/*`, `/api/faq/*`, and webhooks (`/api/webhook`, `/api/linkedin/webhook`, `/api/linkedin/account/callback`).
- Forward errors via `next(err)` to `errorHandler`, which returns `{ success: false, error: message, ... }` (with `stack` only when `NODE_ENV === 'development'`).
- In production, `app/api` also serves static `app/web/dist/` with an SPA fallback (`* -> index.html`) for non-`/api/*` and non-`/health` routes (unless `API_HOST` restricts the host).

## 6. Database and migrations
- Fresh table DDL lives in `database/migrations/` and PostgreSQL functions (`CREATE OR REPLACE FUNCTION`) live in `database/functions/` (do not use `CREATE PROCEDURE` / `CALL`).
- Run migrations via `pnpm migrate` (`node scripts/migrate.js`).
- Wrap multi-step state transitions in transactions (`BEGIN` / `COMMIT` / `ROLLBACK`) or handle them atomically inside PostgreSQL functions.

## 7. Settings and secrets
- `app/api/.env` holds `NODE_ENV`, `PORT`, `DB_MODE`, `DATABASE_URL`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `FRONTEND_URL`, `APP_URL`, `API_HOST`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `UNIPILE_BASE_URL`, `UNIPILE_API_KEY`, `UNIPILE_ACCOUNT_ID`, `CLAY_API_KEY`, `INSTANTLY_API_KEY`.
- Never commit `.env` files.
- Never return `password_hash`, `api_key_enc`, or plaintext API keys (Resend, Unipile, Clay, Instantly) to the client.
