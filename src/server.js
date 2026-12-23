const fs = require('fs');
const path = require('path');

// ── 1. Environment Variable Loader ───────────────────────────────────────────
function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  content.split(/\r?\n/).forEach(line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const match = trimmed.match(/^([^=]+)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      let val = match[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  });
}
loadEnvFile(path.join(__dirname, '../.env'));
loadEnvFile(path.join(__dirname, '../.env.txt'));
loadEnvFile(path.join(__dirname, './.env'));
require('dotenv').config();

// ── 2. Dependencies & Configurations ─────────────────────────────────────────
const express = require('express');
const cors = require('cors');

// Database & Migrations
const { initDb } = require('./config/db');

// Middlewares
const { createAuthMiddleware } = require('./middlewares/auth.middleware');
const errorHandler = require('./middlewares/errorHandler');

// Feature Modules
const { createAuthRouter } = require('./modules/auth/auth.routes');
const AuthStore = require('./modules/auth/authStore');
const createLinkedInRouter = require('./modules/linkedin/linkedin.routes');
const RequestStore = require('./modules/linkedin/requestStore');
const OutreachHistoryStore = require('./modules/linkedin/outreachHistoryStore');
const createOnboardingRouter = require('./modules/onboarding/onboarding.routes');
const createEmailRouter = require('./modules/email/email.routes');
const { timing } = require('./modules/email/email.service');
const createTrackingRouter = require('./modules/tracking/tracking.routes');
const createFaqRouter = require('./modules/faq/faq.routes');

// ── 3. App Initialization & Global Middlewares ───────────────────────────────
const app = express();
const PORT = process.env.PORT || 3000;
const authStore = new AuthStore();
const requireAuth = createAuthMiddleware(authStore);
const linkedinRequestStore = new RequestStore();
const linkedinHistoryStore = new OutreachHistoryStore();

// CORS configuration - allow frontend origin in production, all origins in development
const corsOptions = {
  origin: process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production' ? false : '*'),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};
app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// ── API-host guard ────────────────────────────────────────────────────────────────
// This Express app is deployed on two origins: the frontend origin (Netlify, which
// also proxies /api/* here) and this API origin (Render). On the API host we must
// serve ONLY the API + health check — never pages or static assets — so the UI
// cannot be browsed via the API domain. Netlify never runs this code, so the
// frontend deployment is unaffected.
const API_HOSTS = new Set(
  (process.env.API_HOST ? process.env.API_HOST.split(',').map((s) => s.trim()).filter(Boolean) : [])
);
const APP_URL = process.env.APP_URL || process.env.FRONTEND_URL;

app.use((req, res, next) => {
  const host = (req.get('host') || '').toLowerCase().split(':')[0];
  if (!API_HOSTS.has(host)) return next(); // frontend/localhost/onrender → unaffected

  const path = req.path || '';
  const isApiRoute = path === '/api' || path.startsWith('/api/');
  if (isApiRoute || path === '/health') return next();

  return res.status(404).json({
    error: 'This domain serves the Outreach Hub API only.',
    hint: APP_URL ? `Open the app at ${APP_URL}` : undefined,
  });
});

const pagesDir = path.join(__dirname, '../public/pages');
const publicDir = path.join(__dirname, '../public');

function resolvePage(filename) {
  return fs.existsSync(path.join(pagesDir, filename))
    ? path.join(pagesDir, filename)
    : path.join(publicDir, filename);
}

// ── 4. Public Authentication API & Public Pages ──────────────────────────────
app.use('/api/auth', createAuthRouter({ authStore }));

// Auth pages (signup/register is hidden and redirects to login)
app.get(['/login', '/login.html'], (req, res) => res.sendFile(resolvePage('login.html')));
app.get(['/forgot-password', '/forgot-password.html'], (req, res) => res.sendFile(resolvePage('forgot-password.html')));
app.get(['/reset-password', '/reset-password.html'], (req, res) => res.sendFile(resolvePage('reset-password.html')));
app.get(['/register', '/register.html', '/pages/register.html'], (req, res) => {
  return res.redirect(302, '/login.html');
});

// Public info pages
app.get(['/landing', '/landing.html'], (req, res) => res.sendFile(resolvePage('landing.html')));
app.get(['/terms', '/terms.html'], (req, res) => res.sendFile(resolvePage('terms.html')));
app.get(['/privacy', '/privacy.html'], (req, res) => res.sendFile(resolvePage('privacy.html')));
app.get(['/faq', '/faq.html'], (req, res) => res.sendFile(resolvePage('faq.html')));

// Public FAQ API — no auth required
app.use('/api/faq', createFaqRouter());

// Health check endpoint (public) — for Render/load balancer health checks
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), uptime: process.uptime() });
});

// Root — serves landing page directly at http://localhost:3000/
app.get('/', (req, res) => res.sendFile(resolvePage('landing.html')));

// ── 5. Protected HTML Pages (redirect to /login.html if unauthenticated) ──────
const protectedPages = [
  '/home', '/home.html',
  '/email', '/index.html',
  '/linkedin', '/linkedin.html',
  '/lead-finder', '/lead-finder.html',
  '/tracking', '/tracking.html',
  '/onboarding', '/onboarding.html', '/pages/onboarding.html',
];

app.get(protectedPages, requireAuth, (req, res, next) => {
  const p = req.path;
  if (p === '/' || p === '/home' || p === '/home.html') {
    return res.sendFile(resolvePage('home.html'));
  }
  if (p === '/email' || p === '/index.html') {
    return res.sendFile(resolvePage('index.html'));
  }
  if (p === '/linkedin' || p === '/linkedin.html') {
    return res.sendFile(resolvePage('linkedin.html'));
  }
  if (p === '/lead-finder' || p === '/lead-finder.html') {
    return res.sendFile(resolvePage('lead-finder.html'));
  }
  if (p === '/tracking' || p === '/tracking.html') {
    return res.sendFile(resolvePage('tracking.html'));
  }
  if (p === '/onboarding' || p === '/onboarding.html' || p === '/pages/onboarding.html') {
    return res.sendFile(resolvePage('onboarding.html'));
  }
  next();
});

// ── 6. Domain Feature APIs ───────────────────────────────────────────────────
// Tracking module handles incoming Resend webhooks & email status queries
app.use('/api', createTrackingRouter({ requireAuth }));

// Bulk email sender module handles Excel/CSV contact list parsing & batch sends
app.use('/api', requireAuth, createEmailRouter());

// LinkedIn outreach module handles contact queue, automation, and history
app.use('/api/linkedin', requireAuth, createLinkedInRouter({
  store: linkedinRequestStore,
  historyStore: linkedinHistoryStore,
}));

// Onboarding module handles first-login status, auto-detection, and step progress
app.use('/api/onboarding', requireAuth, createOnboardingRouter({
  authStore,
  linkedinStore: linkedinRequestStore,
  linkedinHistoryStore,
}));

// Lead Tracker module aggregates Email + LinkedIn statuses in one view
const { createLeadsRouter } = require('./modules/leads/leads.routes');
const { createLeadFinderRouter } = require('./modules/leads/lead-finder.routes');
const leadsApiRouter = express.Router();
leadsApiRouter.use(createLeadsRouter());
leadsApiRouter.use(createLeadFinderRouter());
app.use('/api/leads', requireAuth, leadsApiRouter);

// Email Campaigns & Automated Sequences module
const cron = require('node-cron');
const { createCampaignsRouter } = require('./modules/campaigns/campaigns.routes');
const { processDueEnrollments } = require('./modules/campaigns/campaigns.store');
app.use('/api/campaigns', requireAuth, createCampaignsRouter());
if (process.env.NODE_ENV !== 'test') {
  cron.schedule('* * * * *', () => { processDueEnrollments().catch(() => {}); });
}

// ── 7. Static Assets ─────────────────────────────────────────────────────────
// Serves organized folders (/css, /js, /pages) as well as backward-compatible root paths
app.use('/css', express.static(path.join(__dirname, '../public/css')));
app.use('/js', express.static(path.join(__dirname, '../public/js')));
app.use('/pages', express.static(path.join(__dirname, '../public/pages')));
app.use('/images', express.static(path.join(__dirname, '../public/images')));
app.use(express.static(path.join(__dirname, '../public/css')));
app.use(express.static(path.join(__dirname, '../public/js')));
app.use(express.static(publicDir));
app.use(express.static(pagesDir));

// ── 8. Wildcard Fallback Route ───────────────────────────────────────────────
app.get('*', requireAuth, (req, res) => {
  res.sendFile(resolvePage('home.html'));
});

// ── 9. Error Handler Middleware ──────────────────────────────────────────────
app.use(errorHandler);

// ── 10. Server Startup & Database Migration ──────────────────────────────────
if (require.main === module) {
  initDb()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Email Sender running at http://localhost:${PORT}`);
      });
    })
    .catch(err => {
      console.error('Failed to initialise database:', err.message);
      console.warn('⚠️ Starting server without database tracking features...');
      app.listen(PORT, () => {
        console.log(`Email Sender running at http://localhost:${PORT} (Database offline)`);
      });
    });
}

// Exported for Jest integration tests
module.exports = app;
module.exports._timing = timing;
module.exports._authStore = authStore;
