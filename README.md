# OutReachHub

OutReachHub is a **PERN Stack Monolith** (**P**ostgreSQL, **E**xpress, **R**eact + TypeScript, **N**ode.js) for multi-channel outreach: bulk email via Resend, automated email campaigns, LinkedIn outreach via Unipile, Lead Finder via Clay and Instantly, and unified lead tracking.

## Project Structure

- `app/api/` — Express + TypeScript backend (`@outreach-hub/api`)
- `app/web/` — React + TypeScript + Vite SPA (`@outreach-hub/web`)
- `packages/shared/` — Shared TypeScript types and API DTOs (`@outreach-hub/shared`)
- `database/` — PostgreSQL schema migrations (`migrations/`) and functions (`functions/`)
- `scripts/` — Migration (`migrate.js`) and build verification (`build.js`) scripts

## Prerequisites

- [Node.js](https://nodejs.org) **v18+**
- [pnpm](https://pnpm.io/installation)
- [PostgreSQL](https://www.postgresql.org/download/) *(optional — only needed when using `DB_MODE=postgres`; `DB_MODE=mock` runs in memory)*
- [ngrok](https://ngrok.com/download) *(optional — for testing Resend webhooks on localhost)*

## 1. Clone & Install

```bash
git clone <repository-url>
cd OutReachHub
pnpm install
```

## 2. Configure Environment Variables

Copy the example environment files for the API and web apps:

### Backend (`app/api/.env`)

```bash
cp app/api/.env.example app/api/.env
```

On Windows PowerShell:

```powershell
Copy-Item app/api/.env.example app/api/.env
```

Edit `app/api/.env`:

- **Database mode:**
  - Quick start without PostgreSQL: set `DB_MODE=mock` (uses in-memory repositories).
  - Full PostgreSQL mode: set `DB_MODE=postgres` and configure either `DATABASE_URL` or `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD`.
- **Auth:** Set `BETTER_AUTH_SECRET` to a random string and `BETTER_AUTH_URL=http://localhost:3000` (or your production URL).
- **Integrations (optional for basic local dev):**
  - `RESEND_API_KEY`, `RESEND_FROM_EMAIL` — Bulk email & transactional emails
  - `UNIPILE_BASE_URL`, `UNIPILE_API_KEY`, `UNIPILE_ACCOUNT_ID` — LinkedIn outreach
  - `CLAY_API_KEY`, `INSTANTLY_API_KEY` — Lead Finder (server-side only; never expose in `app/web`)

### Frontend (`app/web/.env`, optional)

```bash
cp app/web/.env.example app/web/.env
```

By default, the Vite dev server proxies `/api` and `/health` to `http://localhost:3000` (`VITE_API_PROXY_TARGET`). You only need `app/web/.env` if your API runs on a different host/port.

> Never commit `.env` files.

## 3. Set Up the Database (PostgreSQL Mode Only)

Skip this step if you are using `DB_MODE=mock`.

1. Create a PostgreSQL database (for example, `email_sender` or `outreach_hub`), and make sure `app/api/.env` points to it with `DB_MODE=postgres`.
2. Apply migrations and PostgreSQL functions:

```bash
pnpm migrate
```

This runs `scripts/migrate.js`, applying `database/migrations/*.sql` and `database/functions/*.sql`.

## 4. Run the App

### Development

```bash
pnpm dev
```

- Runs `pnpm migrate` (a no-op when `DB_MODE=mock`), then starts both servers in parallel:
  - **Frontend (Vite):** `http://localhost:5173`
  - **Backend (Express API):** `http://localhost:3000`
- Open **http://localhost:5173** in your browser.

### Production Build & Start

```bash
pnpm build
pnpm start
```

- `pnpm build` compiles `@outreach-hub/shared`, `@outreach-hub/web`, and `@outreach-hub/api`, then verifies the bundle via `scripts/build.js`.
- `pnpm start` starts the Express monolith on **http://localhost:3000**, serving `/api/*`, `/health`, and the built React SPA from `app/web/dist/`.

## 5. Optional Integration Setup

### Email Webhooks (Resend + ngrok)

1. Authenticate ngrok (one time): `ngrok config add-authtoken YOUR_TOKEN`
2. Start a tunnel to the API port: `ngrok http 3000`
3. In [Resend](https://resend.com), go to **Webhooks → Add Endpoint** and set `https://YOUR-NGROK-URL/api/webhook`
4. Select events: `email.sent`, `email.delivered`, `email.opened`, `email.complained`, `email.clicked`

> The ngrok URL changes on every restart; update it in Resend each time.

### LinkedIn (Unipile)

1. Sign up at [unipile.com](https://unipile.com).
2. Copy your **Base URL (DSN)** and **API key (access token)** from the dashboard.
3. Go to **Accounts → Add account → LinkedIn**, connect your account, and copy its **Account ID**.
4. Add `UNIPILE_BASE_URL`, `UNIPILE_API_KEY`, and `UNIPILE_ACCOUNT_ID` to `app/api/.env` and restart the server.

### Lead Finder (Clay & Instantly)

1. In Clay, create a key with Public API access under **API and CLI → API keys** and set `CLAY_API_KEY` in `app/api/.env`.
2. Optionally set `INSTANTLY_API_KEY` in `app/api/.env`.
3. Both keys are used exclusively by the Express backend and must never be added to frontend files.

## 6. Verification & Tests

```bash
pnpm typecheck
pnpm test
pnpm build
```
