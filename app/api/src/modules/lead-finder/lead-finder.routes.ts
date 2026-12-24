import { Router } from 'express';
import { createClayService, type ClayService } from './clay.service.js';
import { createInstantlyService, type InstantlyService } from './instantly.service.js';
import {
  createLeadFinderController,
  validateCriteria,
  validateInstantlyCriteria,
} from './lead-finder.controller.js';

export function createLeadFinderRouter({
  clayService = createClayService(),
  instantlyService = createInstantlyService(),
  now = () => Date.now(),
}: {
  clayService?: ClayService;
  instantlyService?: InstantlyService;
  now?: () => number;
} = {}): Router {
  const router = Router();
  const controller = createLeadFinderController({ clayService, instantlyService, now });

  router.get('/industries', controller.getIndustries);
  router.get('/fields', controller.getFields);
  router.post('/search', controller.searchClay);
  router.get('/search/:searchId', controller.getClaySearch);
  router.get('/search/:searchId/export', controller.exportClayGet);
  router.post('/search/:searchId/export', controller.exportClayPost);

  router.post('/instantly/search', controller.searchInstantly);
  router.get('/instantly/search/:searchId/export', controller.exportInstantlyGet);
  router.post('/instantly/search/:searchId/export', controller.exportInstantlyPost);

  return router;
}

export { validateCriteria, validateInstantlyCriteria };
