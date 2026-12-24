# Backend Module: `linkedin`

**Location:** `app/api/src/modules/linkedin/`

## Files
- `linkedin.routes.ts`, `linkedin.controller.ts`, `linkedin.service.ts`, `linkedin.repo.ts`
- `automation.service.ts` — Automated queue runner
- `profileParser.ts` — Excel/CSV LinkedIn profile parser
- `unipile.client.ts` — Unipile API client (`UNIPILE_BASE_URL`, `UNIPILE_API_KEY`, `UNIPILE_ACCOUNT_ID`)

## API Routes (`/api/linkedin`, protected by `requireAuth`)
- `POST /api/linkedin/import` — Import LinkedIn profiles from Excel/CSV
- `GET /api/linkedin/download-updated-sheet` — Export updated sheet
- `POST /api/linkedin/leads/search` & `POST /api/linkedin/leads/queue` — Search & queue leads
- `GET /api/linkedin/requests`, `POST /api/linkedin/requests/clear`, `POST /api/linkedin/requests/:id/send`
- `GET /api/linkedin/sent-requests`
- `GET /api/linkedin/history`, `POST /api/linkedin/history/sync`
- `POST /api/linkedin/automation/start`, `POST /api/linkedin/automation/stop`, `GET /api/linkedin/automation/status`
- `POST /api/linkedin/cleanup-old-requests`
- `POST /api/linkedin/account/connect`, `GET /api/linkedin/account/connect-link`, `GET /api/linkedin/account/status`, `POST /api/linkedin/account/callback`, `POST /api/linkedin/webhook`, `POST /api/linkedin/account/disconnect`
