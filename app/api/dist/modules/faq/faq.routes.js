import { Router } from 'express';
import { getFaqsHandler } from './faq.controller.js';
export function createFaqRouter() {
    const router = Router();
    router.get('/', getFaqsHandler);
    return router;
}
