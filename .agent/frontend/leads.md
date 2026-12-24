# Frontend Module: `leads`

**Location:** `app/web/src/modules/leads/` (`leads.api.ts`, `components/`, `pages/LeadsPage.tsx`)

## Routes & Pages
- `/leads` → `LeadsPage.tsx` (protected unified Email + LinkedIn Lead Tracker)

## API Integration (`leads.api.ts`)
- `GET /api/leads/tracker` — Unified lead tracking table & filters
- `POST /api/leads/suppress` — Suppress/unsubscribe a contact
- `POST /api/leads/link` — Link email and LinkedIn lead records

> Note: Clay & Instantly Lead Finder UI lives in `.agent/frontend/lead-finder.md`.
