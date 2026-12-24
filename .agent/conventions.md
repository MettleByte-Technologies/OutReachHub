# OutReachHub — Coding Conventions

## TypeScript & Module Pattern
- Organize both `app/api/src/modules/<feature>/` and `app/web/src/modules/<feature>/` by feature.
- Share request/response DTOs and status enums in `packages/shared/src/` so backend and frontend stay in sync.
- Avoid `any`; define explicit interfaces for API responses and DB rows.

## Backend Layering
- **Routes (`*.routes.ts`):** Define Express endpoints, attach auth/upload middleware, validate inputs.
- **Controllers (`*.controller.ts`):** Parse `req.params`/`req.body`/`req.user`, call services, return HTTP status + JSON.
- **Services (`*.service.ts`):** Business logic, external API calls (Resend, Unipile, Clay, Instantly).
- **Repositories / Stores (`*.repo.ts` / `*.store.ts`):** Parameterized SQL queries scoped by `user_id`.

## Frontend Layering
- **API Clients (`*.api.ts`):** Typed calls using `shared/api/client.ts`.
- **Pages (`pages/*.tsx`):** Route-level components wrapped in `Layout` and `ProtectedRoute` where auth is required.
- **Components (`components/*.tsx`):** Reusable UI scoped to the feature module; cross-module UI lives in `shared/components/`.
