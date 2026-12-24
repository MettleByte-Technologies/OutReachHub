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

  router.post('/register', controller.register);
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
