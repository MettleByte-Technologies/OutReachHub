# Frontend Module: `email`

**Location:** `app/web/src/modules/email/`

## Routes & Pages
- `/email` → `EmailSenderPage.tsx` (protected)

## API Integration (`email.api.ts`)
- `POST /api/parse-excel` — Upload `.xlsx`/`.csv` and preview parsed recipient columns
- `POST /api/send` — Compose subject/body with template variables and trigger bulk send via Resend
