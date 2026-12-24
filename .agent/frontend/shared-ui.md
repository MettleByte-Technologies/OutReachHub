# Frontend Module: `shared-ui`

**Location:** `app/web/src/shared/`

## Responsibilities
- **API Client (`shared/api/client.ts`):** Typed `fetch` wrapper with `credentials: 'include'`, JSON error parsing, and automatic `401` handling.
- **Layout (`shared/components/Layout.tsx`):** Persistent sidebar/navbar shell, active route highlighting, user menu, and logout action.
- **UI Primitives:** `Modal.tsx`, `StatusBadge.tsx`, `ProtectedRoute.tsx`.
- **Static Assets (`app/web/public/`):** Logo variants (`logo-full.png`, `logo-icon.png`, etc.) and `images/onboarding/*`.
