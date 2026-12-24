import { Router } from 'express';
import { OnboardingService } from './onboarding.service.js';
export function createOnboardingRouter(options = {}) {
    const router = Router();
    const service = options.service ||
        new OnboardingService({
            authStore: options.authStore,
            linkedinStore: options.linkedinStore,
            linkedinHistoryStore: options.linkedinHistoryStore,
        });
    router.get('/status', async (req, res, next) => {
        try {
            const user = req.user || { id: 'usr_default', email: '' };
            const preferredGuide = req.query.guide === 'email' ? 'email' : req.query.guide === 'linkedin' ? 'linkedin' : null;
            const status = await service.getStatus(user, preferredGuide);
            return res.json(status);
        }
        catch (err) {
            return next(err);
        }
    });
    router.post('/complete', async (req, res, next) => {
        try {
            const user = req.user || { id: 'usr_default' };
            const { guide, stepKey } = (req.body || {});
            const status = await service.markStepComplete(user.id, guide, stepKey || '');
            return res.json(status);
        }
        catch (err) {
            return next(err);
        }
    });
    router.post('/dismiss', async (req, res, next) => {
        try {
            const user = req.user || { id: 'usr_default' };
            if (service.authStore) {
                await service.authStore.markOnboardingDismissed(user.id);
            }
            const status = await service.getStatus(user);
            return res.json({ message: 'Onboarding dismissed', ...status });
        }
        catch (err) {
            return next(err);
        }
    });
    router.post('/reset', async (req, res, next) => {
        try {
            const user = req.user || { id: 'usr_default' };
            const guide = req.body?.guide === 'email' ? 'email' : 'linkedin';
            const status = await service.resetGuide(user.id, guide);
            return res.json(status);
        }
        catch (err) {
            return next(err);
        }
    });
    return router;
}
