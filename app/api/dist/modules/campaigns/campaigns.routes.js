import { Router } from 'express';
import { campaignsController } from './campaigns.controller.js';
export function createCampaignsRouter() {
    const router = Router();
    router.get('/', (req, res, next) => campaignsController.list(req, res, next));
    router.post('/', (req, res, next) => campaignsController.create(req, res, next));
    router.post('/test-email', (req, res, next) => campaignsController.testEmail(req, res, next));
    router.get('/:id', (req, res, next) => campaignsController.getById(req, res, next));
    router.post('/:id/pause', (req, res, next) => campaignsController.pause(req, res, next));
    router.post('/:id/resume', (req, res, next) => campaignsController.resume(req, res, next));
    router.post('/:id/stop', (req, res, next) => campaignsController.stop(req, res, next));
    router.delete('/:id', (req, res, next) => campaignsController.remove(req, res, next));
    return router;
}
