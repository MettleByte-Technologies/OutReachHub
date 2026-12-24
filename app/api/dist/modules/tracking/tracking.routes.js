import { Router } from 'express';
import { getTrackingEmailsHandler, getTrackingStatsHandler, webhookHandler, } from './tracking.controller.js';
export function createTrackingRouter({ requireAuth }) {
    const router = Router();
    router.post('/webhook', webhookHandler);
    router.get(['/tracking', '/tracking/emails'], requireAuth, getTrackingEmailsHandler);
    router.get('/tracking/stats', requireAuth, getTrackingStatsHandler);
    return router;
}
