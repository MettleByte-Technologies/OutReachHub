# Backend Module: `leads`

**Location:** `app/api/src/modules/leads/` (`leads.routes.ts`, `leads.repo.ts`, `suppression.store.ts`)

## API Routes (`/api/leads`, protected by `requireAuth`)
- `POST /api/leads/suppress` — Suppress/unsubscribe a lead
- `POST /api/leads/link` — Link email and LinkedIn records for a lead
- `GET /api/leads/tracker` — Aggregated Email + LinkedIn lead tracker view

> Note: Clay & Instantly Lead Finder routes live in the dedicated `lead-finder` module (`.agent/backend/lead-finder.md`).
