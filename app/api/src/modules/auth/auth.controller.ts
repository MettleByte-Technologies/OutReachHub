import type { NextFunction, Request, Response } from 'express';
import { extractToken } from '../../config/auth.js';
import type { AuthService } from './auth.service.js';

function setAuthCookie(res: Response, token: string): void {
  res.setHeader(
    'Set-Cookie',
    `auth_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`
  );
}

function clearAuthCookie(res: Response): void {
  res.setHeader('Set-Cookie', 'auth_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

export function createAuthController(authService: AuthService) {
  return {
    register(_req: Request, _res: Response, next: NextFunction): void {
      try {
        authService.registerDisabled();
      } catch (err) {
        next(err);
      }
    },

    async login(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { email, password } = (req.body || {}) as { email?: string; password?: string };
        const result = await authService.login(email, password);
        setAuthCookie(res, result.token);
        res.json(result);
      } catch (err) {
        next(err);
      }
    },

    async me(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const auth = await authService.authenticateRequest(req);
        if (!auth) {
          res.status(401).json({ error: 'Not authenticated' });
          return;
        }
        res.json({ user: auth.user });
      } catch (err) {
        next(err);
      }
    },

    async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const token = extractToken(req);
        const result = await authService.logout(token);
        clearAuthCookie(res);
        res.json(result);
      } catch (err) {
        next(err);
      }
    },

    async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        if (!req.user) {
          res.status(401).json({ error: 'Authentication required.' });
          return;
        }
        const { currentPassword, newPassword } = (req.body || {}) as {
          currentPassword?: string;
          newPassword?: string;
        };
        const result = await authService.changePassword(
          req.user.id,
          req.user.email,
          currentPassword,
          newPassword
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    },

    async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { email } = (req.body || {}) as { email?: string };
        const result = await authService.forgotPassword(email);
        res.json(result);
      } catch (err) {
        next(err);
      }
    },

    async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { token, newPassword } = (req.body || {}) as {
          token?: string;
          newPassword?: string;
        };
        const result = await authService.resetPassword(token, newPassword);
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  };
}
