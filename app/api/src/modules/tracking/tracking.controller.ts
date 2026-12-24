import type { Request, Response } from 'express';
import { getTrackingEmails, getTrackingStats, handleWebhookEvent } from './tracking.service.js';

export async function webhookHandler(req: Request, res: Response): Promise<Response> {
  const { type, data } = (req.body || {}) as { type?: string; data?: { email_id?: string } };
  try {
    const result = await handleWebhookEvent(type || '', data);
    if (result.error) return res.sendStatus(result.statusCode || 400);
    return res.sendStatus(200);
  } catch {
    return res.sendStatus(500);
  }
}

export async function getTrackingEmailsHandler(req: Request, res: Response): Promise<Response> {
  const userId = req.user?.id || 'usr_default';
  const userEmail = req.user?.email || null;
  try {
    const rows = await getTrackingEmails(userId, userEmail);
    return res.json({ rows });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
}

export async function getTrackingStatsHandler(req: Request, res: Response): Promise<Response> {
  const userId = req.user?.id || 'usr_default';
  const userEmail = req.user?.email || null;
  try {
    const stats = await getTrackingStats(userId, userEmail);
    return res.json(stats);
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
}
