# Frontend Module: `onboarding`

**Location:** `app/web/src/modules/onboarding/`

## Routes & Pages
- `/onboarding` → `OnboardingPage.tsx` (protected)

## API Integration (`onboarding.api.ts`)
- `GET /api/onboarding/status`
- `POST /api/onboarding/complete`, `POST /api/onboarding/dismiss`, `POST /api/onboarding/reset`
- Uses step screenshots from `app/web/public/images/onboarding/`.
