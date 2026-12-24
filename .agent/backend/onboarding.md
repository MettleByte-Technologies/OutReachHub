# Backend Module: `onboarding`

**Location:** `app/api/src/modules/onboarding/`

## Files
- `onboarding.routes.ts`
- `onboarding.service.ts` — Auto-detects user setup progress (email sends, LinkedIn connection/history, etc.)

## API Routes (`/api/onboarding`, protected by `requireAuth`)
- `GET /api/onboarding/status` — Returns onboarding completion & step status
- `POST /api/onboarding/complete` — Marks onboarding complete
- `POST /api/onboarding/dismiss` — Dismisses onboarding prompt (`onboarding_dismissed_at`)
- `POST /api/onboarding/reset` — Resets onboarding state
