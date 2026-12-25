import { Router, type RequestHandler } from 'express';
import { toNodeHandler } from 'better-auth/node';
import { getBetterAuth } from '../../config/auth.js';
import { createRequireAuth } from '../../middlewares/requireAuth.js';
import { createAuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthStore } from './auth.store.js';

export interface AuthRouterOptions {
  authStore?: AuthStore;
  authService?: AuthService;
  requireAuth?: RequestHandler;
}

export function createAuthRouter(options: AuthRouterOptions = {}): Router {
  const router = Router();
  const authStore = options.authStore || new AuthStore();
  const authService = options.authService || new AuthService(authStore);
  const requireAuth = options.requireAuth || createRequireAuth(authService);
  const controller = createAuthController(authService);

  router.post('/register', requireAuth, async (req, res, next) => {
    try {
      if (req.user?.email?.toLowerCase() !== 'jigar.shah@mettlebyte.com') {
        res.status(403).json({ error: 'Forbidden: only authorized admin can create users.' });
        return;
      }
      const { name, email, password } = req.body || {};
      if (!name || !email || !password) {
        res.status(400).json({ error: 'Name, email, and password are required.' });
        return;
      }
      const existing = await authStore.findByEmail(String(email));
      if (existing) {
        res.status(409).json({ error: 'A user with this email already exists.' });
        return;
      }
      const created = await authStore.createUser({ name: String(name), email: String(email), password: String(password) });
      res.status(201).json({ message: 'User created successfully', user: created });
    } catch (err) {
      next(err);
    }
  });
  router.post('/login', controller.login);
  router.get('/me', controller.me);
  router.post('/logout', controller.logout);
  router.post('/change-password', requireAuth, controller.changePassword);
  router.post('/forgot-password', controller.forgotPassword);
  router.post('/reset-password', controller.resetPassword);

  // Mount Better Auth handler for /api/auth/* when DB_MODE=postgres
  const betterAuth = getBetterAuth();
  if (betterAuth) {
    router.all('/*', toNodeHandler(betterAuth));
  }

  return router;
}
