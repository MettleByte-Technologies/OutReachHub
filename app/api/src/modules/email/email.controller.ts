import type { Request, Response } from 'express';
import { parseExcelOrCsv } from './excelParser.js';
import { sendBulkEmails } from './email.service.js';

export async function parseExcelHandler(req: Request, res: Response): Promise<Response> {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const result = await parseExcelOrCsv(req.file);
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
}

export async function sendBulkEmailsHandler(req: Request, res: Response): Promise<Response> {
  const {
    apiKey,
    fromEmail,
    fromName,
    subject,
    body,
    recipients,
    sourceName = 'Manual',
  } = (req.body || {}) as {
    apiKey?: string;
    fromEmail?: string;
    fromName?: string;
    subject?: string;
    body?: string;
    recipients?: string[];
    sourceName?: string;
  };

  const userId = req.user?.id || 'usr_default';
  const userEmail = req.user?.email || null;

  if (!apiKey) return res.status(400).json({ error: 'Resend API key is required.' });
  if (!fromEmail) return res.status(400).json({ error: 'From email is required.' });
  if (!subject) return res.status(400).json({ error: 'Subject is required.' });
  if (!body) return res.status(400).json({ error: 'Email body is required.' });
  if (!Array.isArray(recipients) || recipients.length === 0) {
    return res.status(400).json({ error: 'At least one recipient is required.' });
  }

  try {
    const result = await sendBulkEmails({
      apiKey,
      fromEmail,
      fromName,
      subject,
      body,
      recipients,
      sourceName,
      userId,
      userEmail,
    });
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
}
