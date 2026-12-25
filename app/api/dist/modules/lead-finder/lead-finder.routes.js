import { Router } from 'express';
import { createClayService } from './clay.service.js';
import { createInstantlyService } from './instantly.service.js';
import { createLeadFinderController, validateCriteria, validateInstantlyCriteria, } from './lead-finder.controller.js';
export function createLeadFinderRouter({ clayService = createClayService(), instantlyService = createInstantlyService(), linkedinService, now = () => Date.now(), } = {}) {
    const router = Router();
    const controller = createLeadFinderController({ clayService, instantlyService, linkedinService, now });
    router.get('/industries', controller.getIndustries);
    router.get('/fields', controller.getFields);
    router.post('/search', controller.searchClay);
    router.get('/search/:searchId', controller.getClaySearch);
    router.get('/search/:searchId/export', controller.exportClayGet);
    router.post('/search/:searchId/export', controller.exportClayPost);
    router.post('/instantly/search', controller.searchInstantly);
    router.get('/instantly/search/:searchId/export', controller.exportInstantlyGet);
    router.post('/instantly/search/:searchId/export', controller.exportInstantlyPost);
    router.post('/unified/search', controller.searchUnified);
    router.get('/unified/search/:searchId/export', controller.exportClayGet);
    router.post('/unified/search/:searchId/export', controller.exportClayPost);
    return router;
}
export { validateCriteria, validateInstantlyCriteria };
