---
trigger: glob
globs: "app/web/**"
description: Frontend rules for OutReachHub Web SPA
---

Rules for all frontend code in OutReachHub (`app/web/`). They follow `AGENTS.md`, `.agent/architecture.md`, and `.agent/conventions.md`. Ask the owner before changing a rule or adding or replacing a library. Do not guess names, versions, commands, or numbers.

## 1. Stack
- React (`^19.0.0`), Vite (`^6.2.2`), and TypeScript (`^5.8.2`) in a `pnpm` workspace (`@outreach-hub/web`).
- Tailwind CSS v4 (`@tailwindcss/vite`), with `clsx`, `tailwind-merge`, `class-variance-authority`, Radix UI primitives, and `lucide-react`.
- React Router (`react-router-dom` `^7.4.0`) for routing.
- Built-in `fetch` through `app/web/src/shared/api/client.ts`.

## 2. Layout
```
app/web/src/
  App.tsx        router and route guards
  main.tsx
  index.css
  styles/        ui-ref.css, ui-ref-pages.css
  modules/
    auth/        AuthContext.tsx, auth.api.ts, components/, pages/
    campaigns/   campaigns.api.ts, pages/
    email/       email.api.ts, pages/
    home/        pages/
    info/        faq.api.ts, pages/
    lead-finder/ lead-finder.api.ts, pages/
    leads/       leads.api.ts, pages/
    linkedin/    linkedin.api.ts, pages/
    onboarding/  onboarding.api.ts, pages/
    tracking/    tracking.api.ts, pages/
  shared/
    api/         client.ts
    components/  Layout.tsx, ProtectedRoute.tsx, HubModal.tsx, StatusBadge.tsx, PublicNavbar.tsx, PublicFooter.tsx, ui/
    lib/         utils.ts (cn helper)
```
- Organize code by feature under `app/web/src/modules/<feature>/`.
- Keep feature-specific API calls in `<feature>.api.ts` and feature-specific UI in `modules/<feature>/components/`.
- Code or UI shared across two or more modules goes in `app/web/src/shared/`.

## 3. Reusable UI
- Shared primitives and cross-module components live in `app/web/src/shared/components/ui/` and `app/web/src/shared/components/`.
- Check `shared/components/` before creating a new component.
- Add variations via props (such as `variant` and `size` with `class-variance-authority`), not duplicate components.
- Merge class names with `cn` from `@/shared/lib/utils`.

## 4. TypeScript and shared types
- Strict TypeScript; no `any`. Type all component props and API responses.
- Import shared DTOs and status union types from `@outreach-hub/shared` (`packages/shared/src/`) instead of duplicating interfaces in `app/web/`.

## 5. API and auth handling
- All HTTP requests go through `apiClient` in `app/web/src/shared/api/client.ts` (never call `fetch` directly inside pages or components).
- `apiClient` sends `credentials: 'include'`, prepends `VITE_API_URL` when set, throws `ApiError` on non-OK responses, and invokes `onUnauthorized` on `401`.
- In development, Vite proxies `/api/*` and `/health` to `app/api` (`:3000`).

## 6. Pages and routing
- **Public routes:** `/`, `/landing`, `/faq`, `/terms`, `/privacy`, `/login`, `/forgot-password`, `/reset-password` (`/register` redirects to `/login`).
- **Protected routes (wrapped in `<ProtectedRoute />` and `<Layout />`):** `/home`, `/email`, `/tracking`, `/campaigns`, `/linkedin`, `/leads`, `/lead-finder`, `/onboarding`.

## 7. Security and verification
- Never put API keys or secrets in frontend code or `VITE_*` environment variables.
- Never use `dangerouslySetInnerHTML` for user-supplied, lead, email, or external content.
- Never commit `.env` files.
- Verify frontend changes with `pnpm typecheck` and `pnpm --filter @outreach-hub/web build`.
