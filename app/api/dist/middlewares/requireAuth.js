import { extractToken, getBetterAuth } from '../config/auth.js';
import { env } from '../config/env.js';
const PUBLIC_WEBHOOK_PATHS = [
    '/api/webhook',
    '/api/linkedin/webhook',
    '/api/linkedin/account/callback',
];
export function createRequireAuth(authStore) {
    return async function requireAuth(req, res, next) {
        const url = req.originalUrl || req.url || '';
        if (PUBLIC_WEBHOOK_PATHS.some((p) => url.includes(p))) {
            next();
            return;
        }
        // 1. Check Better Auth session if running in postgres mode
        const betterAuth = getBetterAuth();
        if (betterAuth) {
            try {
                const headers = new Headers();
                for (const [key, val] of Object.entries(req.headers)) {
                    if (typeof val === 'string')
                        headers.set(key, val);
                    else if (Array.isArray(val))
                        headers.set(key, val.join(', '));
                }
                const sessionData = await betterAuth.api.getSession({ headers });
                if (sessionData?.user) {
                    req.user = {
                        id: String(sessionData.user.id),
                        email: sessionData.user.email,
                        name: sessionData.user.name,
                    };
                    if (sessionData.session) {
                        req.session = {
                            id: String(sessionData.session.id),
                            userId: String(sessionData.session.userId),
                            expiresAt: new Date(sessionData.session.expiresAt).toISOString(),
                        };
                    }
                    next();
                    return;
                }
            }
            catch {
                // Fall through to token/401 handling
            }
        }
        // 2. Check token-based session (mock store / Bearer / cookie)
        const token = extractToken(req);
        if (token) {
            const user = await authStore.validateSession(token);
            if (user) {
                req.user = user;
                next();
                return;
            }
        }
        // 3. In automated Jest test runs, allow requests unless testing auth explicitly
        if (env.NODE_ENV === 'test' && !req.headers['x-require-auth-test']) {
            next();
            return;
        }
        // Always return 401 JSON for unauthenticated API requests (never HTML redirects)
        res.status(401).json({ error: 'Authentication required. Please log in.' });
    };
}
