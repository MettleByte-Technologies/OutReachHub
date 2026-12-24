import { Router, type NextFunction, type Request, type Response } from 'express';
import { leadsRepository } from './leads.repo.js';
import { suppressLead } from './suppression.store.js';

export function createLeadsRouter(): Router {
  const router = Router();

  router.post('/suppress', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id || 'usr_default';
      const { email = '', linkedinSlug = '', reason = 'Replied' } = (req.body || {}) as {
        email?: string;
        linkedinSlug?: string;
        reason?: string;
      };
      if (!email && !linkedinSlug) {
        return res.status(400).json({ error: 'Email or LinkedIn slug is required.' });
      }
      const saved = await suppressLead({ userId, email, linkedinSlug, reason });
      return res.status(201).json({ message: `Lead marked as ${saved?.reason}.`, ...saved });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/link', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id || 'usr_default';
      const email = String((req.body as { email?: string })?.email || '').trim().toLowerCase();
      const linkedinSlug = String((req.body as { linkedinSlug?: string })?.linkedinSlug || '').trim().toLowerCase();
      if (!email || !linkedinSlug) {
        return res.status(400).json({ error: 'Both email and linkedinSlug are required.' });
      }
      await leadsRepository.linkLead(userId, email, linkedinSlug);
      return res.status(201).json({ message: 'Leads linked successfully.' });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/tracker', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id || 'usr_default';
      const userEmail = req.user?.email || null;
      const leads = await leadsRepository.getTrackerLeads(userId, userEmail, {
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        emailStatus: typeof req.query.emailStatus === 'string' ? req.query.emailStatus : undefined,
        linkedinStatus: typeof req.query.linkedinStatus === 'string' ? req.query.linkedinStatus : undefined,
      });
      return res.json({ leads });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
