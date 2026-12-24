import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';

export interface HttpError extends Error {
  status?: number;
  statusCode?: number;
  retryAfterSeconds?: number;
}

export function errorHandler(
  err: HttpError,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (env.NODE_ENV !== 'test') {
    console.error('Unhandled Application Error:', err);
  }

  if (res.headersSent) {
    next(err);
    return;
  }

  const statusCode = err.status || err.statusCode || 500;
  const message = err.message || 'Internal Server Error';

  res.status(statusCode).json({
    success: false,
    error: message,
    ...(err.retryAfterSeconds ? { retryAfterSeconds: err.retryAfterSeconds } : {}),
    ...(env.NODE_ENV === 'development' ? { stack: err.stack } : {}),
  });
}
