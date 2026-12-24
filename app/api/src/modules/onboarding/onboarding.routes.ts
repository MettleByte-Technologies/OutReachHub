import { Router, type NextFunction, type Request, type Response } from 'express';
import type { AuthStore } from '../auth/auth.store.js';
import type { OutreachHistoryStore, RequestStore } from '../linkedin/linkedin.repo.js';
import { OnboardingService, type GuideName } from './onboarding.service.js';

export function createOnboardingRouter(options: {
  service?: OnboardingService;
  authStore?: AuthStore | null;
  linkedinStore?: RequestStore | null;
  linkedinHistoryStore?: OutreachHistoryStore | null;
} = {}): Router {
  const router = Router();
  const service =
    options.service ||
    new OnboardingService({
      authStore: options.authStore,
      linkedinStore: options.linkedinStore,
      linkedinHistoryStore: options.linkedinHistoryStore,
    });

  router.get('/status', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user || { id: 'usr_default', email: '' };
      const preferredGuide: GuideName | null =
        req.query.guide === 'email' ? 'email' : req.query.guide === 'linkedin' ? 'linkedin' : null;
      const status = await service.getStatus(user, preferredGuide);
      return res.json(status);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/complete', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user || { id: 'usr_default' };
      const { guide, stepKey } = (req.body || {}) as { guide?: GuideName; stepKey?: string };
      const status = await service.markStepComplete(user.id, guide as GuideName, stepKey || '');
      return res.json(status);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/dismiss', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user || { id: 'usr_default' };
      if (service.authStore) {
        await service.authStore.markOnboardingDismissed(user.id);
      }
      const status = await service.getStatus(user);
      return res.json({ message: 'Onboarding dismissed', ...status });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/reset', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user || { id: 'usr_default' };
      const guide: GuideName = (req.body as { guide?: string })?.guide === 'email' ? 'email' : 'linkedin';
      const status = await service.resetGuide(user.id, guide);
      return res.json(status);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
