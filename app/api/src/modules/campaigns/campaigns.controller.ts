import type { NextFunction, Request, Response } from 'express';
import { campaignsService } from './campaigns.service.js';

export class CampaignsController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const campaigns = await campaignsService.list(req.user!.id);
      res.json({ campaigns });
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const { name, type, apiKey, fromEmail, displayName, startAt, sourceName, steps, contacts } = req.body || {};
      if (!name || !apiKey || !fromEmail || !Array.isArray(steps) || steps.length === 0 || !Array.isArray(contacts) || contacts.length === 0) {
        res.status(400).json({ error: 'name, apiKey, fromEmail, steps, and contacts are required' });
        return;
      }

      const campaign = await campaignsService.create({
        userId: req.user!.id,
        name: String(name),
        type: String(type || 'sequence'),
        apiKey: String(apiKey),
        fromEmail: String(fromEmail),
        displayName: displayName ? String(displayName) : undefined,
        startAt: startAt ? String(startAt) : undefined,
        sourceName: sourceName ? String(sourceName) : undefined,
        steps,
        contacts,
      });

      res.status(201).json({ campaign });
    } catch (err) {
      next(err);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await campaignsService.getById(req.user!.id, String(req.params.id));
      if (!data) {
        res.status(404).json({ error: 'Campaign not found' });
        return;
      }
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  async pause(req: Request, res: Response, next: NextFunction) {
    try {
      const campaign = await campaignsService.updateStatus(req.user!.id, String(req.params.id), 'paused');
      if (!campaign) {
        res.status(404).json({ error: 'Campaign not found' });
        return;
      }
      res.json({ campaign });
    } catch (err) {
      next(err);
    }
  }

  async resume(req: Request, res: Response, next: NextFunction) {
    try {
      const campaign = await campaignsService.updateStatus(req.user!.id, String(req.params.id), 'active');
      if (!campaign) {
        res.status(404).json({ error: 'Campaign not found' });
        return;
      }
      res.json({ campaign });
    } catch (err) {
      next(err);
    }
  }

  async stop(req: Request, res: Response, next: NextFunction) {
    try {
      const campaign = await campaignsService.updateStatus(req.user!.id, String(req.params.id), 'stopped');
      if (!campaign) {
        res.status(404).json({ error: 'Campaign not found' });
        return;
      }
      res.json({ campaign });
    } catch (err) {
      next(err);
    }
  }

  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const deleted = await campaignsService.delete(req.user!.id, String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: 'Campaign not found' });
        return;
      }
      res.json({ message: 'Campaign deleted' });
    } catch (err) {
      next(err);
    }
  }

  async testEmail(req: Request, res: Response, next: NextFunction) {
    try {
      const { apiKey, fromEmail, displayName, to, subject, body } = req.body || {};
      if (!apiKey || !fromEmail || !to || !subject || !body) {
        res.status(400).json({ error: 'apiKey, fromEmail, to, subject, and body are required' });
        return;
      }
      const id = await campaignsService.sendTestEmail({
        apiKey: String(apiKey),
        fromEmail: String(fromEmail),
        displayName: displayName ? String(displayName) : undefined,
        to: String(to),
        subject: String(subject),
        body: String(body),
      });
      res.json({ message: 'Test email sent', id });
    } catch (err) {
      next(err);
    }
  }
}

export const campaignsController = new CampaignsController();
