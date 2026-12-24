# Frontend Module: `lead-finder`

**Location:** `app/web/src/modules/lead-finder/` (`lead-finder.api.ts`, `components/`, `pages/LeadFinderPage.tsx`)

## Routes & Pages
- `/lead-finder` → `LeadFinderPage.tsx` (protected Clay & Instantly search & export)

## API Integration (`lead-finder.api.ts`)
- Clay: `GET /api/leads/industries`, `GET /api/leads/fields`, `POST /api/leads/search`, `GET /api/leads/search/:searchId`, export
- Instantly: `POST /api/leads/instantly/search`, export
