# Backend Module: `tracking`

**Location:** `app/api/src/modules/tracking/`

## Files
- `tracking.routes.ts`
- `tracking.controller.ts`
- `tracking.service.ts`
- `tracking.repo.ts`

## API Routes (`/api`)
- `POST /api/webhook` — Public Resend webhook receiver (delivery, bounce, open, click events)
- `GET /api/tracking` & `GET /api/tracking/emails` (`requireAuth`) — List tracked email sends & statuses
- `GET /api/tracking/stats` (`requireAuth`) — Aggregated email tracking metrics
