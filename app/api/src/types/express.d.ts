import type { NextFunction, Request, Response } from 'express';
import type { Session } from '@outreach-hub/shared';
import type { AuthUser } from '../config/auth.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      session?: Session;
    }
  }
}

export {};
