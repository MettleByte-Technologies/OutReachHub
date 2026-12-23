# Deployment Checklist - EmailSender

## Pre-Deployment (Local)

- [x] `npm run build` passes
- [x] All tests pass (`npm test`)
- [x] Database schema file exists at `database/schema_and_seed.sql`
- [x] Environment variables documented in `.env.production.template`
- [x] CORS configured for production frontend URL
- [x] Health check endpoint added (`/health`)
- [x] Netlify config created (`netlify.toml`, `public/_redirects`)
- [x] Render config updated (`render.yaml`)

---

## 1. Supabase Database Setup

### Create Project
- [ ] Go to https://supabase.com/dashboard
- [ ] New Project → `email-sender-prod`
- [ ] Save database password securely
- [ ] Choose region closest to users

### Run Schema
- [ ] Go to SQL Editor
- [ ] Copy `database/schema_and_seed.sql` content
- [ ] Execute
- [ ] Verify all 14+ tables created

### Connection Details
- [ ] Get connection string (Settings → Database)
- [ ] **Use Session Pooler** for Render (port 6543)
- [ ] Format: `postgresql://postgres:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres`

---

## 2. Render Backend Deployment

### Create Web Service
- [ ] Dashboard → New → Web Service
- [ ] Connect GitHub repo
- [ ] Name: `email-sender-api`
- [ ] Runtime: Node
- [ ] Build: `npm install`
- [ ] Start: `node src/server.js`
- [ ] Plan: Free (or Starter for production)

### Environment Variables (Render Dashboard → Environment)
- [ ] `NODE_ENV=production`
- [ ] `DATABASE_URL=<from Supabase pooler>`
- [ ] `FRONTEND_URL=https://app.yourdomain.com`
- [ ] `UNIPILE_BASE_URL=<from Unipile>`
- [ ] `UNIPILE_API_KEY=<from Unipile>`
- [ ] `UNIPILE_ACCOUNT_ID=<from Unipile>`

### Custom Domain
- [ ] Settings → Custom Domains → Add `api.yourdomain.com`
- [ ] Copy Render CNAME target (e.g., `email-sender-api.onrender.com`)
- [ ] Netlify DNS → Add CNAME: `api` → `email-sender-api.onrender.com`

### Verify
- [ ] Deploy succeeds
- [ ] Health check: `https://api.yourdomain.com/health` → `{"status":"ok"}`
- [ ] API test: `https://api.yourdomain.com/api/faq` → Returns FAQ data

---

## 3. Netlify Frontend Deployment

### Deploy
- [ ] Netlify Dashboard → Add new site → Import from Git
- [ ] Base directory: (empty)
- [ ] Build command: (empty or `echo 'static'`)
- [ ] Publish directory: `public`
- [ ] Deploy

### Custom Domain
- [ ] Domain settings → Add custom domain: `app.yourdomain.com`
- [ ] Netlify DNS auto-configures (nameservers already there)
- [ ] SSL auto-provisioned

### Verify
- [ ] `https://app.yourdomain.com` loads landing page
- [ ] `https://app.yourdomain.com/login.html` accessible
- [ ] Login works with `jigar.shah@mettlebyte.com` / `password123`
- [ ] Protected pages redirect to login when unauthenticated
- [ ] After login, `/home.html`, `/index.html`, `/linkedin.html` work

---

## 4. Integration Testing

### Full Flow
- [ ] Login at `app.yourdomain.com/login.html`
- [ ] Navigate to Email page → upload Excel → send test email
- [ ] Check Tracking page for delivery events
- [ ] Navigate to LinkedIn page → verify Unipile connection
- [ ] Check Leads page for combined view

### Resend Webhook
- [ ] Resend Dashboard → Webhooks
- [ ] Add endpoint: `https://api.yourdomain.com/api/webhook`
- [ ] Select events: `email.delivered`, `email.opened`, `email.clicked`, `email.complained`
- [ ] Test webhook delivery

---

## 5. Production Hardening

### Security
- [ ] Change default user password in Supabase:
  ```sql
  UPDATE users SET password_hash = '<new-hash>' WHERE email = 'jigar.shah@mettlebyte.com';
  ```
- [ ] Remove default user if not needed
- [ ] Verify CORS restricted to `https://app.yourdomain.com` only
- [ ] Enable Supabase RLS if needed

### Monitoring
- [ ] UptimeRobot: `https://app.yourdomain.com` and `https://api.yourdomain.com/health`
- [ ] Render alerts for deploy failures
- [ ] Netlify build notifications

### Backups
- [ ] Supabase Pro: Enable PITR
- [ ] Schedule pg_dump if on Free tier

---

## 6. Rollback Procedures

### Backend (Render)
- Dashboard → Deploys → Click previous → "Rollback"

### Frontend (Netlify)
- Deploys → Click previous → "Publish deploy"

### Database (Supabase)
- Pro: Point-in-Time Recovery
- Free: Re-run `schema_and_seed.sql` (⚠️ data loss)

---

## Key URLs After Deployment

| Service | URL |
|---------|-----|
| Frontend | `https://app.yourdomain.com` |
| Backend API | `https://api.yourdomain.com` |
| Health Check | `https://api.yourdomain.com/health` |
| FAQ API | `https://api.yourdomain.com/api/faq` |
| Login | `https://app.yourdomain.com/login.html` |
| Supabase Dashboard | `https://supabase.com/dashboard/project/<ref>` |
| Render Dashboard | `https://dashboard.render.com/web/<service-id>` |
| Netlify Dashboard | `https://app.netlify.com/sites/<site-id>` |

---

## Environment Variable Reference

### Render (Backend)
```
NODE_ENV=production
DATABASE_URL=postgresql://postgres:xxx@aws-0-xxx.pooler.supabase.com:6543/postgres
FRONTEND_URL=https://app.yourdomain.com
UNIPILE_BASE_URL=https://apiX.unipile.com:XXXXX
UNIPILE_API_KEY=xxx
UNIPILE_ACCOUNT_ID=xxx
```

### Netlify (Frontend)
No env vars needed (uses relative `/api/*` paths proxied via redirects)

---

## Troubleshooting Quick Reference

| Issue | Fix |
|-------|-----|
| CORS errors | Verify `FRONTEND_URL` in Render matches Netlify domain exactly |
| API 404 on Netlify | Check `netlify.toml` redirects, verify backend deployed |
| Auth not persisting | Check cookie domain, ensure HTTPS on both domains |
| DB connection fails | Use pooler URL (port 6543), check IP allowlist in Supabase |
| LinkedIn not working | Verify Unipile credentials in Render env vars |

---

*Last updated: 2026-12-14*
*Run through this checklist sequentially for successful deployment*