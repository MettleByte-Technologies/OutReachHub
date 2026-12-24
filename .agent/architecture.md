# OutReachHub — Architecture Overview

## Stack
- **Database:** PostgreSQL (`pg` Pool, raw parameterized SQL, no ORM)
- **Backend:** Node.js (>= 18) + Express
- **Frontend:** React + TypeScript + Vite SPA
- **Integrations:** Resend (email + webhooks), Unipile (LinkedIn), Clay & Instantly (lead finder), `node-cron` (campaign sequence scheduler)

## Monolith Structure (`app/` Layout)
- `app/api/` — Express + TypeScript + PostgreSQL backend
- `app/web/` — React + TypeScript + Vite SPA
- `packages/shared/` — Shared TypeScript types & API DTOs
- `database/` — Schema & SQL migrations
- `.agent/` — AI documentation, rules, and module specs

## Request Flow
1. **Development:** `app/web` (Vite `:5173`) proxies `/api/*` and `/health` to `app/api` (`:3000`).
2. **Production:** `app/api` serves `/api/*` routes, `/health`, and static `app/web/dist/` with an SPA fallback (`* -> index.html`).
3. **Auth Middleware:** Protected `/api/*` routes validate the user session and return `401` JSON if unauthenticated.
4. **Error Handling:** Controllers/routes forward errors via `next(err)` to `errorHandler`.
