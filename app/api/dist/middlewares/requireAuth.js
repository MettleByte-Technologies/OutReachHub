import { env } from '../config/env.js';
import { AuthService } from '../modules/auth/auth.service.js';
const PUBLIC_WEBHOOK_PATHS = [
    '/api/webhook',
    '/api/linkedin/webhook',
    '/api/linkedin/account/callback',
];
export function createRequireAuth(authProvider) {
    const authService = authProvider instanceof AuthService ? authProvider : new AuthService(authProvider);
    return async function requireAuth(req, res, next) {
        const url = req.originalUrl || req.url || '';
        if (PUBLIC_WEBHOOK_PATHS.some((p) => url.includes(p))) {
            next();
            return;
        }
        const auth = await authService.authenticateRequest(req);
        if (auth) {
            req.user = auth.user;
            if (auth.session) {
                req.session = auth.session;
            }
            next();
            return;
        }
        // In automated Jest test runs, allow requests unless testing auth explicitly
        if (env.NODE_ENV === 'test' && !req.headers['x-require-auth-test']) {
            next();
            return;
        }
        // Always return 401 JSON for unauthenticated API requests (never HTML redirects)
        res.status(401).json({ error: 'Authentication required. Please log in.' });
    };
}
