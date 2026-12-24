# OutReachHub — AI Agent Entry Point

OutReachHub is a **PERN Stack Monolith** (**P**ostgreSQL, **E**xpress, **R**eact + TypeScript, **N**ode.js) for multi-channel outreach (Bulk Email via Resend, Automated Email Campaigns, LinkedIn via Unipile, Lead Finder via Clay/Instantly, and Unified Lead Tracking).

## Commands
- `pnpm dev` — Start development servers (API + Web)
- `pnpm test` — Run Jest + Supertest integration tests
- `pnpm build` — Build frontend & verify backend bundle
- `pnpm start` — Start production monolith server
- `pnpm migrate` — Run PostgreSQL schema initialization/migration

## Documentation Map (`.agent/`)
- **Root Architecture & Rules:**
  - `.agent/architecture.md` — Monolith layout, request flow, and module map
  - `.agent/database.md` — PostgreSQL schema, UUID keys, and migration rules
  - `.agent/conventions.md` — TypeScript, naming, error handling, and security rules
- **Backend Module Specs (`.agent/backend/`):**
  `auth.md`, `campaigns.md`, `email.md`, `faq.md`, `leads.md`, `lead-finder.md`, `linkedin.md`, `onboarding.md`, `tracking.md`
- **Frontend Module Specs (`.agent/frontend/`):**
  `shared-ui.md`, `auth.md`, `home.md`, `email.md`, `campaigns.md`, `linkedin.md`, `leads.md`, `lead-finder.md`, `tracking.md`, `onboarding.md`, `info.md`

## Non-Negotiable Rules
1. **User Isolation:** Every repository query MUST scope by the authenticated `user_id` from `req.user` — never trust `user_id` from request body/query.
2. **Parameterized SQL:** Use `$1, $2, ...` placeholders with `pg` Pool; never interpolate user input into SQL strings.
3. **No Plaintext Secrets:** Never return API keys (Resend, Unipile, Clay, Instantly) or `password_hash` to the client.
4. **Module Boundaries:** Keep routes thin, business logic in services, and SQL in repositories/stores.
