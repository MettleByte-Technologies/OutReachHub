# Frontend Module: `auth`

**Location:** `app/web/src/modules/auth/`

## Routes & Pages
- `/login` → `LoginPage.tsx` (validates relative `?redirect=` paths; defaults to `/onboarding` after login or `/home` if already authenticated)
- `/forgot-password` → `ForgotPasswordPage.tsx`
- `/reset-password` → `ResetPasswordPage.tsx` (redirects to `/login` after password reset)
- `/register` → Redirects to `/login` (public signup disabled)

## State & API (`AuthContext.tsx`, `auth.api.ts`)
- Calls `GET /api/auth/me`, `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, and `POST /api/auth/change-password` via `apiClient`.
- Uses shared DTOs (`AuthUser`, `LoginRequest`, `LoginResponse`, `MeResponse`, `MessageResponse`, `ChangePasswordRequest`, `ForgotPasswordRequest`, `ResetPasswordRequest`) from `@outreach-hub/shared`.
- Provides `user`, `isLoading`, `login()`, `logout()`, `refreshUser()` to `ProtectedRoute.tsx`.
