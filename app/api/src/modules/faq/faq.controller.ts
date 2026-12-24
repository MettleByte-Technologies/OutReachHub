import type { NextFunction, Request, Response } from 'express';
import { getFaqsGrouped } from './faq.service.js';

export async function getFaqsHandler(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const categories = await getFaqsGrouped();
    res.json({ categories });
  } catch (err) {
    next(err);
  }
}
