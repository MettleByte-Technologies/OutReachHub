import { Router } from 'express';
import { getFaqsHandler } from './faq.controller.js';

export function createFaqRouter(): Router {
  const router = Router();
  router.get('/', getFaqsHandler);
  return router;
}
