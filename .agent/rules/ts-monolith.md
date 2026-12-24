---
description: TypeScript and monolith module conventions for app/api, app/web, and packages/shared
---

# TypeScript Monolith Rules

1. Keep backend and frontend module names aligned (`auth`, `campaigns`, `email`, `faq`, `leads`, `lead-finder`, `linkedin`, `onboarding`, `tracking`).
2. Put shared DTOs and status union types in `packages/shared/src/` rather than duplicating interfaces across `app/api` and `app/web`.
3. Protected `/api/*` routes must return `401` JSON on unauthenticated requests — never HTML redirects.
4. After edits, verify with `pnpm typecheck` and `pnpm test`.
