# Phase 2: `app/api` Server, Better Auth, & DB-Optional Repositories

**Goal:** Build the Express + TypeScript backend in `app/api/src/` with `DB_MODE=mock` (zero PostgreSQL required), Better Auth integration, and module-wise repository interfaces ready for PostgreSQL functions.

## Tasks
- [ ] Create `app/api/src/config/env.ts` (`DB_MODE=mock | postgres`, `PORT`, `BETTER_AUTH_SECRET`, `RESEND_API_KEY`, `UNIPILE_*`, `CLAY_API_KEY`, `INSTANTLY_API_KEY`)
- [ ] Create `app/api/src/config/db.ts` (`pg` Pool initialized **only** when `DB_MODE=postgres`; no legacy `initDb()`)
- [ ] Create `app/api/src/config/auth.ts` (**Better Auth** with `pg` Pool when `DB_MODE=postgres`, plus in-memory/mock session provider when `DB_MODE=mock`)
- [ ] Create `app/api/src/middlewares/requireAuth.ts` (returns `401` JSON for unauthenticated `/api/*` requests) and `errorHandler.ts`
- [ ] Migrate & convert backend modules to TypeScript in `app/api/src/modules/`:
  - [ ] `auth/` (Better Auth handler + mock user session)
  - [ ] `campaigns/` (`campaigns.routes.ts`, `campaigns.store.ts` with mock store)
  - [ ] `email/` (`email.routes.ts`, `email.controller.ts`, `email.service.ts`, `email.repo.ts`, `excelParser.ts`)
  - [ ] `faq/` (`faq.routes.ts`, `faq.controller.ts`, `faq.service.ts`, `faq.repo.ts`)
  - [ ] `leads/` (`leads.routes.ts`, `leads.repo.ts`, `suppression.store.ts` — Lead Tracker & Suppression only)
  - [ ] `lead-finder/` (`lead-finder.routes.ts`, `lead-finder.controller.ts`, `clay.service.ts`, `instantly.service.ts`)
  - [ ] `linkedin/` (`linkedin.routes.ts`, `linkedin.controller.ts`, `linkedin.service.ts`, `linkedin.repo.ts`, `automation.service.ts`, `profileParser.ts`, `unipile.client.ts`)
  - [ ] `onboarding/` (`onboarding.routes.ts`, `onboarding.service.ts`)
  - [ ] `tracking/` (`tracking.routes.ts`, `tracking.controller.ts`, `tracking.service.ts`, `tracking.repo.ts`)
- [ ] Create `app/api/src/jobs/sequenceCron.ts` (skipped when `DB_MODE=mock` or `NODE_ENV=test`)
- [ ] Create `app/api/src/server.ts` mounting `/api/*`, `/health`, and serving `app/web/dist/index.html` SPA fallback
- [ ] Migrate Jest + Supertest integration tests to `app/api/src/__tests__/`

## Verification
```powershell
pnpm typecheck
pnpm test
```
