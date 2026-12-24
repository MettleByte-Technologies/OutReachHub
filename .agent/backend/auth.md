# Backend Module: `auth`

**Location:** `app/api/src/modules/auth/` (auth middleware in `app/api/src/middlewares/requireAuth.ts`)

## Files
- `auth.routes.ts` — Thin Express router (`requireAuth` on protected endpoints; mounts `better-auth` when `DB_MODE=postgres`)
- `auth.controller.ts` — Request parsing, `auth_token` cookie handling, and `next(err)` forwarding to `errorHandler`
- `auth.service.ts` — Session resolution (`authenticateRequest` across `better-auth` and token store), login, logout, password change/reset, and Resend reset emails
- `auth.store.ts` — User, session, and reset-token persistence (`postgres` PostgreSQL functions when `DB_MODE=postgres`, in-memory/test-file store when `DB_MODE=mock`)

## API Routes (`/api/auth`)
- `POST /api/auth/register` — Disabled (`403` via `authService.registerDisabled()`; public signup is disabled)
- `POST /api/auth/login` — Email/password login, sets `auth_token` `HttpOnly` cookie
- `GET /api/auth/me` — Returns authenticated user profile (`401` if unauthenticated)
- `POST /api/auth/logout` — Invalidates active session and clears `auth_token` cookie
- `POST /api/auth/change-password` — Protected by `requireAuth`; updates password for authenticated user
- `POST /api/auth/forgot-password` — Generates reset token and sends reset email via Resend
- `POST /api/auth/reset-password` — Consumes reset token, updates password, and revokes existing user sessions

## Notes
- `users.id` is `UUID` (`gen_random_uuid()`).
- Never return `password_hash` in responses.
- Shared DTOs (`AuthUser`, `LoginRequest`, `LoginResponse`, `MeResponse`, `MessageResponse`, `ChangePasswordRequest`, `ForgotPasswordRequest`, `ResetPasswordRequest`) live in `packages/shared/src/auth.types.ts`.
