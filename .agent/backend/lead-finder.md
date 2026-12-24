# Backend Module: `lead-finder`

**Location:** `app/api/src/modules/lead-finder/` (`lead-finder.routes.ts`, `lead-finder.controller.ts`, `clay.service.ts`, `instantly.service.ts`)

## Files
- `lead-finder.routes.ts` — Clay & Instantly search/export endpoints
- `clay.service.ts` — Clay API integration (`CLAY_API_KEY`)
- `instantly.service.ts` — Instantly API integration (`INSTANTLY_API_KEY`)

## API Routes (`/api/leads`, protected by `requireAuth`)
- `GET /api/leads/industries` — List available industries
- `GET /api/leads/fields` — List searchable fields
- `POST /api/leads/search` — Start Clay lead search
- `GET /api/leads/search/:searchId` — Poll Clay search results
- `GET|POST /api/leads/search/:searchId/export` — Export Clay search results
- `POST /api/leads/instantly/search` — Search leads via Instantly
- `GET|POST /api/leads/instantly/search/:searchId/export` — Export Instantly results
