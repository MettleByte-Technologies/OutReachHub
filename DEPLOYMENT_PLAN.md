# EmailSender Deployment Plan

## Overview
- **Frontend**: Netlify (static hosting with SPA support)
- **Backend**: Render (Node.js web service)
- **Database**: Supabase (PostgreSQL)
- **Custom Domains**: Both frontend and backend on custom domains
- **DNS**: Nameservers already configured in Netlify

---

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Netlify       │────▶│   Render        │────▶│   Supabase      │
│   (Frontend)    │     │   (Backend)     │     │   (PostgreSQL)  │
│   app.domain.com│     │ api.domain.com  │     │ db.supabase.co  │
└─────────────────┘     └─────────────────┘     └─────────────────┘
```

---

## 1. Database Setup (Supabase)

### 1.1 Create Supabase Project
1. Go to https://supabase.com/dashboard
2. Click "New Project"
3. Organization: Select your org
4. Project name: `email-sender-prod`
5. Database password: Generate strong password (save it!)
6. Region: Choose closest to your users
7. Wait for project to be ready (~2 minutes)

### 1.2 Run Database Schema
1. Go to SQL Editor in Supabase Dashboard
2. Copy contents of `database/schema_and_seed.sql` (or `SCRIPT2.txt` at root)
3. Execute the script
4. Verify tables created:
   - `users`, `accounts`, `user_sessions`, `verifications`
   - `email_sends`, `email_events`
   - `linkedin_outreach_history`, `linkedin_queue`, `linkedin_automation_state`
   - `linkedin_user_sheets`, `linkedin_user_accounts`, `onboarding_progress`
   - `faqs`, `lead_links`

### 1.3 Configure Connection Pooling (Recommended for Render)
1. Go to Settings → Database → Connection Pooling
2. Enable **Session** pooler (not Transaction pooler for pg library)
3. Port: **6543** (pooling port)
4. Note the connection string format

### 1.4 Get Connection Details
- **Host**: `db.xxxxx.supabase.co` (or pooler host)
- **Port**: `5432` (direct) or `6543` (pooled)
- **Database**: `postgres`
- **User**: `postgres`
- **Password**: [your database password]
- **Connection String**: `postgresql://postgres:[password]@db.xxxxx.supabase.co:5432/postgres`

---

## 2. Backend Deployment (Render)

### 2.1 Prepare for Deployment

#### 2.1.1 Create Production Environment File
Create `.env.production` (not committed to git):
```bash
# Database (Supabase)
DATABASE_URL=postgresql://postgres:[PASSWORD]@db.xxxxx.supabase.co:5432/postgres

# App
NODE_ENV=production
PORT=3000

# LinkedIn (Unipile) - Get from your Unipile account
UNIPILE_BASE_URL=https://apiX.unipile.com:XXXXX
UNIPILE_API_KEY=your_api_key
UNIPILE_ACCOUNT_ID=your_account_id

# Frontend URL (for CORS)
FRONTEND_URL=https://app.yourdomain.com
```

#### 2.1.2 Verify Build Script Works
```bash
npm run build
```
This validates:
- JavaScript syntax
- Required assets exist
- Express app loads cleanly
- No public signup page

### 2.2 Deploy to Render

#### Option A: Using render.yaml (Infrastructure as Code)
The project already has `render.yaml` - push to GitHub and connect to Render.

#### Option B: Manual Setup (Recommended for first deploy)
1. Go to https://dashboard.render.com
2. Click "New +" → "Web Service"
3. Connect GitHub repository
4. Configure:
   - **Name**: `email-sender-api`
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `node src/server.js`
   - **Plan**: Free (or paid for production)

5. **Environment Variables** (Add in Render Dashboard → Environment):
   | Key | Value |
   |-----|-------|
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | `postgresql://postgres:xxx@db.xxxxx.supabase.co:5432/postgres` |
   | `UNIPILE_BASE_URL` | `https://apiX.unipile.com:XXXXX` |
   | `UNIPILE_API_KEY` | `your_api_key` |
   | `UNIPILE_ACCOUNT_ID` | `your_account_id` |
   | `FRONTEND_URL` | `https://app.yourdomain.com` |
   | `PORT` | `3000` (Render sets this automatically) |

6. **Advanced Settings**:
   - **Health Check Path**: `/api/auth/me` (requires auth) or create a public health endpoint
   - **Auto-Deploy**: Yes

### 2.3 Configure Custom Domain for Backend
1. In Render Dashboard → Settings → Custom Domains
2. Add: `api.yourdomain.com`
3. Render provides CNAME target (e.g., `email-sender-api.onrender.com`)
4. In your DNS provider (Netlify DNS):
   - Type: `CNAME`
   - Name: `api`
   - Value: `email-sender-api.onrender.com`
   - TTL: Auto

### 2.4 Verify Backend Deployment
```bash
# Health check (add a public endpoint if needed)
curl https://api.yourdomain.com/api/faq

# Should return FAQ data
```

---

## 3. Frontend Deployment (Netlify)

### 3.1 Prepare Frontend for Netlify

#### 3.1.1 Create Netlify Configuration
Create `netlify.toml` in project root:
```toml
[build]
  publish = "public"
  command = "echo 'No build step needed - static files'"

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200

[functions]
  directory = "netlify/functions"
```

#### 3.1.2 Update Frontend API Calls
The frontend uses relative paths like `/api/...`. Since frontend is on Netlify and backend on Render, you need to proxy API calls.

**Option A: Netlify Rewrites (Simplest)**
Add to `netlify.toml`:
```toml
[[redirects]]
  from = "/api/*"
  to = "https://api.yourdomain.com/api/:splat"
  status = 200
  force = true
  headers = {Access-Control-Allow-Origin = "*", Access-Control-Allow-Methods = "GET, POST, PUT, DELETE, OPTIONS", Access-Control-Allow-Headers = "Content-Type, Authorization"}
```

**Option B: Update Frontend to Use Absolute URLs**
In `public/js/shared.js`, update the API base:
```javascript
const API_BASE = window.location.hostname === 'localhost' ? '' : 'https://api.yourdomain.com';
```

#### 3.1.3 Create _redirects File (Alternative)
Create `public/_redirects`:
```
/api/*  https://api.yourdomain.com/api/:splat  200
/*      /index.html                         200
```

### 3.2 Deploy to Netlify

#### Option A: Git Integration (Recommended)
1. Go to https://app.netlify.com
2. Click "Add new site" → "Import an existing project"
3. Connect GitHub, select repository
4. Configure:
   - **Base directory**: (leave empty)
   - **Build command**: (leave empty or `echo 'static'`)
   - **Publish directory**: `public`
5. Click "Deploy site"

#### Option B: Manual Deploy
```bash
npm install -g netlify-cli
netlify deploy --prod --dir=public
```

### 3.3 Configure Custom Domain for Frontend
1. In Netlify Dashboard → Domain settings → Custom domains
2. Add: `app.yourdomain.com`
3. Since nameservers are already in Netlify:
   - Netlify will auto-configure DNS
   - SSL certificate auto-provisioned (Let's Encrypt)

### 3.4 Verify Frontend Deployment
1. Visit `https://app.yourdomain.com`
2. Should show landing page
3. Login at `https://app.yourdomain.com/login.html`
4. Test protected pages redirect correctly

---

## 4. CORS Configuration

### 4.1 Backend CORS (Already Configured)
In `src/server.js`:
```javascript
app.use(cors());
```
This allows all origins. For production, restrict to your frontend domain:
```javascript
const corsOptions = {
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true
};
app.use(cors(corsOptions));
```

### 4.2 Netlify Proxy Headers (If Using Rewrites)
Add to `netlify.toml`:
```toml
[[headers]]
  for = "/api/*"
  [headers.values]
    Access-Control-Allow-Origin = "https://app.yourdomain.com"
    Access-Control-Allow-Methods = "GET, POST, PUT, DELETE, OPTIONS"
    Access-Control-Allow-Headers = "Content-Type, Authorization"
    Access-Control-Allow-Credentials = "true"
```

---

## 5. Environment Variables Summary

### Supabase (Database)
| Variable | Value |
|----------|-------|
| `DATABASE_URL` | From Supabase (Settings → Database → Connection string) |

### Render (Backend)
| Variable | Value | Source |
|----------|-------|--------|
| `NODE_ENV` | `production` | Render |
| `DATABASE_URL` | From Supabase | Render Env |
| `UNIPILE_BASE_URL` | Your Unipile DSN | Render Env |
| `UNIPILE_API_KEY` | Your Unipile API Key | Render Env |
| `UNIPILE_ACCOUNT_ID` | Your Unipile Account ID | Render Env |
| `FRONTEND_URL` | `https://app.yourdomain.com` | Render Env |
| `PORT` | `3000` | Render (auto) |

### Netlify (Frontend)
| Variable | Value | Source |
|----------|-------|--------|
| `API_URL` | `https://api.yourdomain.com` | Netlify Env (if needed) |

---

## 6. SSL/TLS Configuration

- **Netlify**: Automatic Let's Encrypt for custom domains
- **Render**: Automatic SSL for `*.onrender.com` and custom domains
- **Supabase**: TLS enforced on all connections

---

## 7. Testing Checklist

### Pre-Deploy
- [ ] `npm run build` passes locally
- [ ] Database schema runs successfully on Supabase
- [ ] Environment variables documented

### Backend (Render)
- [ ] Service deploys successfully
- [ ] Health check passes
- [ ] Custom domain `api.yourdomain.com` resolves
- [ ] `GET /api/faq` returns data
- [ ] `POST /api/auth/login` works
- [ ] Database migrations run on startup (check logs)

### Frontend (Netlify)
- [ ] Site deploys successfully
- [ ] Custom domain `app.yourdomain.com` resolves with HTTPS
- [ ] Landing page loads
- [ ] Login page accessible
- [ ] Protected pages redirect to login when unauthenticated
- [ ] API calls proxy to backend correctly
- [ ] Authenticated user can access `/home.html`, `/index.html`, etc.

### Integration
- [ ] Full login flow works
- [ ] Email sending works (test with Resend)
- [ ] LinkedIn features work (if Unipile configured)
- [ ] Tracking webhooks receive events
- [ ] Onboarding flows work

---

## 8. Rollback Plan

### Backend
- Render keeps deployment history
- Click "Rollback" in Render Dashboard to previous deploy

### Frontend
- Netlify keeps deploy previews
- Click "Publish deploy" on previous successful deploy

### Database
- Supabase has Point-in-Time Recovery (PITR) on paid plans
- Run `schema_and_seed.sql` to reset schema (data loss!)

---

## 9. Monitoring & Maintenance

### Logs
- **Render**: Dashboard → Logs
- **Netlify**: Dashboard → Functions/Build logs
- **Supabase**: Dashboard → Logs → Database

### Health Checks
- Set up UptimeRobot or similar for:
  - `https://app.yourdomain.com`
  - `https://api.yourdomain.com/api/faq`

### Backups
- Supabase: Daily backups on Pro plan
- Consider pg_dump for additional backups

---

## 10. Cost Estimation (Monthly)

| Service | Plan | Est. Cost |
|---------|------|-----------|
| Supabase | Free / Pro | $0 / $25 |
| Render | Free / Starter | $0 / $7 |
| Netlify | Free / Pro | $0 / $19 |
| **Total** | | **$0 - $51/month** |

---

## 11. Important Notes

1. **No Public Signup**: Registration is disabled - users must be provisioned via database
2. **Default User**: `jigar.shah@mettlebyte.com` / `password123` (change in production!)
3. **Unipile Required**: LinkedIn features need valid Unipile credentials
4. **Resend Webhook**: Configure in Resend dashboard → Webhooks → `https://api.yourdomain.com/api/webhook`
5. **Email Verification**: Not required by default (can be enabled in auth)
6. **Cookie Settings**: HttpOnly, SameSite=Lax, 7-day expiry

---

## 12. Quick Deploy Commands

```bash
# 1. Push to GitHub
git add .
git commit -m "Deploy: production ready"
git push origin main

# 2. Deploy backend (if using render.yaml)
# Auto-deploys on push to main

# 3. Deploy frontend (if using Netlify Git integration)
# Auto-deploys on push to main

# 4. Or manual deploy
netlify deploy --prod --dir=public
```

---

## 13. Troubleshooting

### "Cannot GET /api/..." on Netlify
- Check `_redirects` or `netlify.toml` rewrites
- Verify backend CORS allows frontend origin

### Database Connection Fails
- Check Supabase connection string format
- Verify IP allowlist (Supabase → Settings → Database → Connection Pooling)
- Use pooled connection string (port 6543) for Render

### Auth Not Persisting
- Check cookie domain settings
- Verify `SameSite=Lax` works cross-subdomain
- Ensure HTTPS on both domains

### LinkedIn Features Not Working
- Verify Unipile credentials in Render env vars
- Check Unipile dashboard for connection status

---

*Generated on: 2026-12-14*
*Project: EmailSender (Outreach Hub)*