# Phase 4: Feature Modules Migration (`app/web/src/modules/`)

**Goal:** Migrate all remaining vanilla HTML/JS pages into module-wise React + TypeScript + `shadcn/ui` pages under `app/web/src/modules/`.

## Tasks
- [ ] `email/` (`email.api.ts`, `pages/EmailSenderPage.tsx`) — Excel/CSV upload, column mapping, Resend bulk send
- [ ] `tracking/` (`tracking.api.ts`, `pages/TrackingPage.tsx`) — Email stats cards, delivery/open/click/bounce table
- [ ] `campaigns/` (`campaigns.api.ts`, `pages/CampaignsPage.tsx`) — Sequence builder, pause/resume/stop/duplicate, test email
- [ ] `linkedin/` (`linkedin.api.ts`, `pages/LinkedInPage.tsx`) — Unipile connect, profile import, queue, automation controls, history
- [ ] `leads/` (`leads.api.ts`, `pages/LeadsPage.tsx`) — Unified Email + LinkedIn Lead Tracker, link & suppress actions
- [ ] `lead-finder/` (`lead-finder.api.ts`, `pages/LeadFinderPage.tsx`) — Dedicated Clay & Instantly search, polling, and export
- [ ] `onboarding/` (`onboarding.api.ts`, `pages/OnboardingPage.tsx`) — Guided setup steps with `public/images/onboarding/*` screenshots

## Verification
```powershell
pnpm typecheck
pnpm dev
```
Manually verify every route in `http://localhost:5173` against `app/api` (`DB_MODE=mock`).
