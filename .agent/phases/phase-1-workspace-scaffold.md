# Phase 1: `pnpm` Workspace, `packages/shared`, & `app/` Scaffold

**Goal:** Set up the `pnpm` monorepo workspace with TypeScript, `packages/shared`, `app/api`, and `app/web` (React + Vite + Tailwind CSS + shadcn/ui), without touching or breaking the existing `src/` or `public/` yet.

## Tasks
- [ ] Create `pnpm-workspace.yaml` with `packages: ["app/*", "packages/*"]`
- [ ] Create root `tsconfig.base.json` (strict TypeScript settings, shared path/module config)
- [ ] Update root `package.json` with workspace scripts (`dev`, `build`, `start`, `typecheck`, `test`)
- [ ] Create `packages/shared/` (`@outreach-hub/shared`):
  - [ ] `package.json`, `tsconfig.json`
  - [ ] `src/index.ts`, `auth.types.ts`, `campaigns.types.ts`, `email.types.ts`, `leads.types.ts`, `lead-finder.types.ts`, `linkedin.types.ts`, `tracking.types.ts`
- [ ] Scaffold `app/api/` (`@outreach-hub/api`):
  - [ ] `package.json` (linking `@outreach-hub/shared: workspace:*`, `better-auth`, `express`, `pg`, `tsx`, `typescript`, `@types/express`, etc.)
  - [ ] `tsconfig.json`
- [ ] Scaffold `app/web/` (`@outreach-hub/web`):
  - [ ] `package.json` (React, `react-router-dom`, `tailwindcss`, `lucide-react`, `clsx`, `tailwind-merge`, `@outreach-hub/shared: workspace:*`)
  - [ ] `tsconfig.json`, `vite.config.ts` (proxy `/api` and `/health` to `http://localhost:3000`)
  - [ ] `components.json` (shadcn/ui config) and `src/index.css`
  - [ ] Copy `public/images/` and `public/favicon.ico` into `app/web/public/`
- [ ] Create `database/migrations/` and `database/functions/` placeholder folders (`.gitkeep`)
- [ ] Run `pnpm install` and verify `pnpm typecheck` passes on the empty scaffolds

## Verification
```powershell
pnpm install
pnpm typecheck
```
