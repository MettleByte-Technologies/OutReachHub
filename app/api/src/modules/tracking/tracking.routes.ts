import { Router, type RequestHandler } from 'express';
import {
  getTrackingEmailsHandler,
  getTrackingStatsHandler,
  webhookHandler,
} from './tracking.controller.js';

export function createTrackingRouter({ requireAuth }: { requireAuth: RequestHandler }): Router {
  const router = Router();
  router.post('/webhook', webhookHandler);
  router.get(['/tracking', '/tracking/emails'], requireAuth, getTrackingEmailsHandler);
  router.get('/tracking/stats', requireAuth, getTrackingStatsHandler);
  return router;
}
