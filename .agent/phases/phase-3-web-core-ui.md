# Phase 3: `app/web` Shared UI (`shadcn/ui`) & Core Modules

**Goal:** Set up Tailwind CSS + `shadcn/ui` primitives, shared layout, typed API client, and core public/auth/home modules in `app/web/src/`.

## Tasks
- [ ] Configure `app/web/src/shared/lib/utils.ts` (`cn()` helper) and `app/web/src/index.css`
- [ ] Install/add `shadcn/ui` components in `app/web/src/shared/components/ui/`:
  - [ ] `button.tsx`, `card.tsx`, `input.tsx`, `label.tsx`, `textarea.tsx`
  - [ ] `badge.tsx`, `table.tsx`, `dialog.tsx`, `tabs.tsx`, `select.tsx`
- [ ] Create `app/web/src/shared/api/client.ts` (typed `fetch` wrapper with `credentials: 'include'` and 401 handling)
- [ ] Create `app/web/src/shared/components/Layout.tsx` (responsive sidebar, navigation, user menu, logout)
- [ ] Create `app/web/src/shared/components/ProtectedRoute.tsx`
- [ ] Build `app/web/src/modules/auth/`:
  - [ ] `AuthContext.tsx` & `auth.api.ts` (Better Auth client / mock session)
  - [ ] `pages/LoginPage.tsx`, `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx`
- [ ] Build `app/web/src/modules/home/`:
  - [ ] `pages/LandingPage.tsx`, `HomePage.tsx`
- [ ] Build `app/web/src/modules/info/`:
  - [ ] `faq.api.ts`, `pages/FaqPage.tsx`, `TermsPage.tsx`, `PrivacyPage.tsx`
- [ ] Wire `app/web/src/App.tsx` with `BrowserRouter` and module routes

## Verification
```powershell
pnpm typecheck
pnpm --filter @outreach-hub/web build
```
