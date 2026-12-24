# Phase 5: Cleanup & Monolith Verification

**Goal:** Remove legacy `src/` and `public/` directories, update build/verification scripts, and verify the full production monolith build.

## Tasks
- [ ] Remove legacy `src/` and `public/` directories once all modules are verified in `app/api` and `app/web`
- [ ] Remove legacy `package-lock.json` (using `pnpm-lock.yaml`)
- [ ] Update `scripts/build.js` to validate `@outreach-hub/shared`, `app/api/dist/`, and `app/web/dist/index.html`
- [ ] Update `.agent/` module `.md` files to remove legacy `src/` / `public/` references
- [ ] Delete `.agent/phases/` once migration is complete (optional, per user preference)

## Verification
```powershell
pnpm typecheck
pnpm test
pnpm build
pnpm start
```
Open `http://localhost:3000` and verify all public routes, protected routes, SPA deep-link refreshes, and `/api/*` endpoints work from the single monolith server.
