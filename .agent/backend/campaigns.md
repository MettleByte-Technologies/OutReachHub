# Backend Module: `campaigns`

**Location:** `app/api/src/modules/campaigns/` (cron runner in `app/api/src/jobs/sequenceCron.ts`)

## Files
- `campaigns.routes.ts` — Campaign CRUD, lifecycle, and test-email routes
- `campaigns.store.ts` — Campaign/step persistence and `processDueEnrollments()` cron processor

## API Routes (`/api/campaigns`, protected by `requireAuth`)
- `GET /api/campaigns` — List user's campaigns
- `POST /api/campaigns` — Create campaign with sequence steps & enrollments
- `GET /api/campaigns/:id` — Get campaign details & steps
- `POST /api/campaigns/:id/pause` — Pause active campaign
- `POST /api/campaigns/:id/resume` — Resume paused campaign
- `POST /api/campaigns/:id/stop` — Stop campaign
- `POST /api/campaigns/:id/duplicate` — Duplicate campaign & steps
- `PATCH /api/campaigns/:id/steps/:stepNumber` — Update a specific sequence step
- `DELETE /api/campaigns/:id` — Delete campaign
- `POST /api/campaigns/test-email` — Send a test email for preview

## Background Cron
- `node-cron` runs `* * * * *` (disabled when `NODE_ENV === 'test'`) calling `processDueEnrollments()`.
