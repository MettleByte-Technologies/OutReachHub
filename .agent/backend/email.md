# Backend Module: `email`

**Location:** `app/api/src/modules/email/`

## Files
- `email.routes.ts` — Upload & send routes
- `email.controller.ts` — Request handling (`parseExcelHandler`, `sendBulkEmailsHandler`)
- `email.service.ts` — Resend batch sending & timing helpers
- `email.repo.ts` — `email_sends` persistence
- `excelParser.ts` — Excel/CSV parsing via `exceljs` + `multer`

## API Routes (`/api`, protected by `requireAuth`)
- `POST /api/parse-excel` — Multipart file upload (`uploadSingle`) returning parsed contacts/columns
- `POST /api/send` — Sends bulk emails via Resend and logs `email_sends` records
