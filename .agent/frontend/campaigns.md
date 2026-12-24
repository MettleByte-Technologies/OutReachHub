# Frontend Module: `campaigns`

**Location:** `app/web/src/modules/campaigns/`

## Routes & Pages
- `/campaigns` → `CampaignsPage.tsx` (protected)

## API Integration (`campaigns.api.ts`)
- `GET /api/campaigns`, `POST /api/campaigns`, `GET /api/campaigns/:id`
- Lifecycle actions: `pause`, `resume`, `stop`, `duplicate`, `delete`
- `PATCH /api/campaigns/:id/steps/:stepNumber` & `POST /api/campaigns/test-email`
