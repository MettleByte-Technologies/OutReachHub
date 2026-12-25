import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';
import express, { Router } from 'express';
import { env } from './config/env.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { createRequireAuth } from './middlewares/requireAuth.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { AuthStore } from './modules/auth/auth.store.js';
import { createEmailRouter } from './modules/email/email.routes.js';
import { timing } from './modules/email/email.service.js';
import { createFaqRouter } from './modules/faq/faq.routes.js';
import { createLeadFinderRouter } from './modules/lead-finder/lead-finder.routes.js';
import { createLeadsRouter } from './modules/leads/leads.routes.js';
import { OutreachHistoryStore, RequestStore } from './modules/linkedin/linkedin.repo.js';
import { createLinkedInRouter } from './modules/linkedin/linkedin.routes.js';
import { createLinkedInService } from './modules/linkedin/linkedin.service.js';
import { createUnipileClient } from './modules/linkedin/unipile.client.js';
import { createOnboardingRouter } from './modules/onboarding/onboarding.routes.js';
import { createTrackingRouter } from './modules/tracking/tracking.routes.js';
import { createCampaignsRouter } from './modules/campaigns/campaigns.routes.js';
import { startSequenceCron } from './jobs/sequenceCron.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export function createApp() {
    const app = express();
    const authStore = new AuthStore();
    const authService = new AuthService(authStore);
    const requireAuth = createRequireAuth(authService);
    const linkedinRequestStore = new RequestStore();
    const linkedinHistoryStore = new OutreachHistoryStore();
    const corsOptions = {
        origin: env.FRONTEND_URL || (env.NODE_ENV === 'production' ? false : '*'),
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'x-auth-token'],
    };
    app.use(cors(corsOptions));
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));
    // API-host guard: when API_HOST is configured, only serve /api/* and /health
    const apiHosts = new Set(env.API_HOST ? env.API_HOST.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) : []);
    app.use((req, res, next) => {
        const host = (req.get('host') || '').toLowerCase().split(':')[0];
        if (!apiHosts.has(host))
            return next();
        const p = req.path || '';
        const isApiRoute = p === '/api' || p.startsWith('/api/');
        if (isApiRoute || p === '/health')
            return next();
        return res.status(404).json({
            error: 'This domain serves the Outreach Hub API only.',
            hint: env.APP_URL ? `Open the app at ${env.APP_URL}` : undefined,
        });
    });
    // Public health check & FAQ & Auth
    app.get('/health', (_req, res) => {
        res.json({
            status: 'ok',
            dbMode: env.DB_MODE,
            timestamp: new Date().toISOString(),
            uptime: process.uptime(),
        });
    });
    app.use('/api/auth', createAuthRouter({ authStore, authService, requireAuth }));
    app.use('/api/faq', createFaqRouter());
    // Protected Domain Feature APIs
    app.use('/api', createTrackingRouter({ requireAuth }));
    app.use('/api', requireAuth, createEmailRouter());
    app.use('/api/campaigns', requireAuth, createCampaignsRouter());
    startSequenceCron();
    app.use('/api/linkedin', requireAuth, createLinkedInRouter({
        store: linkedinRequestStore,
        historyStore: linkedinHistoryStore,
    }));
    app.use('/api/onboarding', requireAuth, createOnboardingRouter({
        authStore,
        linkedinStore: linkedinRequestStore,
        linkedinHistoryStore,
    }));
    const leadsApiRouter = Router();
    const linkedinService = createLinkedInService({
        store: linkedinRequestStore,
        historyStore: linkedinHistoryStore,
        unipileClient: createUnipileClient(),
    });
    leadsApiRouter.use(createLeadsRouter());
    leadsApiRouter.use(createLeadFinderRouter({ linkedinService }));
    app.use('/api/leads', requireAuth, leadsApiRouter);
    // Serve built React SPA from app/web/dist when available
    const webDistDir = path.resolve(__dirname, '../../web/dist');
    const webIndexPath = path.join(webDistDir, 'index.html');
    if (fs.existsSync(webDistDir)) {
        app.use(express.static(webDistDir));
    }
    app.get('*', (req, res, next) => {
        if (req.path === '/api' || req.path.startsWith('/api/') || req.path === '/health') {
            return next();
        }
        if (fs.existsSync(webIndexPath)) {
            return res.sendFile(webIndexPath);
        }
        return res.status(404).json({ error: 'Not found' });
    });
    app.use(errorHandler);
    return { app, authStore, linkedinRequestStore, linkedinHistoryStore };
}
const { app, authStore } = createApp();
// Start server when executed directly (not imported by tests)
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun && env.NODE_ENV !== 'test') {
    app.listen(env.PORT, () => {
        console.log(`OutReachHub API running at http://localhost:${env.PORT} (DB_MODE=${env.DB_MODE})`);
    });
}
export { app, authStore, timing };
export default app;
