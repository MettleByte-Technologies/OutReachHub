# Bulk Email Sender + LinkedIn Queue

Send bulk emails with Resend and queue LinkedIn connection requests with Unipile.

## Prerequisites

- [Node.js](https://nodejs.org) v18+
- [PostgreSQL](https://www.postgresql.org/download/)
- [ngrok](https://ngrok.com/download) (for email tracking on localhost)

## 1. Install

```bash
cd email-sender
npm install
```

## 2. Create `.env`

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=email_sender
DB_USER=postgres
DB_PASSWORD=your_postgres_password_here
PORT=3000

# LinkedIn (Unipile)
UNIPILE_BASE_URL=https://apiX.unipile.com:XXXXX
UNIPILE_API_KEY=your_api_key
UNIPILE_ACCOUNT_ID=your_account_id

# Clay Lead Finder (Public API key; server-side only)
CLAY_API_KEY=your_clay_api_key
```

> Never commit `.env`. Get the Unipile values in step 5.

The Lead Finder uses Clay's documented Public API. Create a key with Public API access in Clay under **API and CLI → API keys**, then set `CLAY_API_KEY` in `.env`. The key is only used by the Express backend and must not be added to frontend files.

## 3. Create the database

```bash
psql -U postgres -c "CREATE DATABASE email_sender;"
```

Tables are created automatically on first start.

## 4. Email setup (Resend + ngrok)

1. Authenticate ngrok (one time): `ngrok config add-authtoken YOUR_TOKEN`
2. Start the tunnel in a separate terminal: `ngrok http 3000`
3. In [Resend](https://resend.com) go to **Webhooks → Add Endpoint** and enter `https://YOUR-NGROK-URL/api/webhook`
4. Select events: `email.sent`, `email.delivered`, `email.opened`, `email.complained`, `email.clicked`

> The ngrok URL changes on every restart. Update it in Resend each time.

## 5. LinkedIn setup (Unipile)

1. Sign up at [unipile.com](https://unipile.com).
2. From the dashboard copy your **Base URL (DSN)** and **API key (access token)**.
3. Go to **Accounts → Add account → LinkedIn**, connect your account, and copy its **Account ID**.
4. Paste all three values into your `.env` file (see step 2):

```env
UNIPILE_BASE_URL=https://apiX.unipile.com:XXXXX
UNIPILE_API_KEY=your_api_key
UNIPILE_ACCOUNT_ID=your_account_id
```

Restart the server after changing `.env`.

## 6. Start the project

```bash
npm start
```

Open **http://localhost:3000**

After signing in, use **Lead Finder** in the top navigation or open **http://localhost:3000/lead-finder**. In **Additional Clay search fields**, add filters from Clay's current people, experience, company, and people-predicate fields; choose each field's supported operator and value. Search results are kept in server memory for 30 minutes and are scoped to the signed-in user. Select rows to export just those leads, or download the complete result set when nothing is selected.

Clay's Public API search returns companies and people, but its people-search result schema does not include work email addresses. The Lead Finder does not run an enrichment routine, so unavailable values are shown as `N/A`. Clay also applies plan-specific result quotas; searches can return fewer leads than requested when the workspace reaches its limit.

The integration uses Clay's documented [advanced search flow](https://developers.clay.com/searches/advanced) and [query-mode pagination endpoint](https://developers.clay.com/api-reference/search/run-the-query-mode-iterator-and-return-the-next-page-of-results). Search fields, operators, and enum suggestions are loaded from Clay's [query reference endpoint](https://developers.clay.com/api-reference/search/get-the-clay-search-query-reference), so filters are built from the current API reference rather than a static catalog. Company size is shown as returned by Clay; the API may provide a size range rather than an exact employee count. The Country criterion filters on the company's headquarters location.

## Run tests

```bash
npm test
```
