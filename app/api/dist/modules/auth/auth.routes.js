import crypto from 'crypto';
import { Router } from 'express';
import { toNodeHandler } from 'better-auth/node';
import { Resend } from 'resend';
import { extractToken, getBetterAuth } from '../../config/auth.js';
import { env } from '../../config/env.js';
import { AuthStore } from './auth.store.js';
function setAuthCookie(res, token) {
    res.setHeader('Set-Cookie', `auth_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
}
function clearAuthCookie(res) {
    res.setHeader('Set-Cookie', 'auth_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}
export function createAuthRouter(options = {}) {
    const router = Router();
    const authStore = options.authStore || new AuthStore();
    // POST /api/auth/register (disabled: public signup is hidden)
    router.post('/register', (_req, res) => {
        return res.status(403).json({
            error: 'Public sign up is disabled. Please log in with an administrator-provisioned account.',
        });
    });
    // POST /api/auth/login
    router.post('/login', async (req, res) => {
        try {
            const { email, password } = (req.body || {});
            if (!email || !password) {
                return res.status(400).json({ error: 'Email and password are required' });
            }
            const user = await authStore.findByEmail(email);
            if (!user || !authStore.verifyPassword(password, user.passwordHash)) {
                return res.status(401).json({ error: 'Invalid email or password' });
            }
            const firstLoginOnboarding = !user.onboardingSeenAt;
            let activeUser = {
                id: user.id,
                name: user.name,
                email: user.email,
                onboardingSeenAt: user.onboardingSeenAt,
                onboardingDismissedAt: user.onboardingDismissedAt,
            };
            if (firstLoginOnboarding) {
                const updated = await authStore.markOnboardingSeen(user.id);
                if (updated)
                    activeUser = updated;
            }
            const session = await authStore.createSession(user.id);
            setAuthCookie(res, session.token);
            return res.json({
                message: 'Logged in successfully',
                firstLoginOnboarding,
                user: {
                    id: activeUser.id,
                    name: activeUser.name,
                    email: activeUser.email,
                    onboardingSeenAt: activeUser.onboardingSeenAt || null,
                    onboardingDismissedAt: activeUser.onboardingDismissedAt || null,
                },
                token: session.token,
            });
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    });
    // GET /api/auth/me
    router.get('/me', async (req, res) => {
        try {
            const betterAuth = getBetterAuth();
            if (betterAuth) {
                const headers = new Headers();
                for (const [k, v] of Object.entries(req.headers)) {
                    if (typeof v === 'string')
                        headers.set(k, v);
                }
                const sessionData = await betterAuth.api.getSession({ headers }).catch(() => null);
                if (sessionData?.user) {
                    return res.json({ user: sessionData.user });
                }
            }
            const token = extractToken(req);
            if (token) {
                const user = await authStore.validateSession(token);
                if (user) {
                    return res.json({ user });
                }
            }
            return res.status(401).json({ error: 'Not authenticated' });
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    });
    // POST /api/auth/logout
    router.post('/logout', async (req, res) => {
        try {
            const token = extractToken(req);
            if (token) {
                await authStore.destroySession(token);
            }
            clearAuthCookie(res);
            return res.json({ message: 'Logged out successfully' });
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    });
    // POST /api/auth/change-password
    router.post('/change-password', async (req, res) => {
        try {
            const token = extractToken(req);
            if (!token)
                return res.status(401).json({ error: 'Authentication required.' });
            const user = await authStore.validateSession(token);
            if (!user)
                return res.status(401).json({ error: 'Session expired. Please log in again.' });
            const { currentPassword, newPassword } = (req.body || {});
            if (!currentPassword || !newPassword) {
                return res.status(400).json({ error: 'Current password and new password are required.' });
            }
            if (newPassword.length < 6) {
                return res.status(400).json({ error: 'New password must be at least 6 characters.' });
            }
            const fullUser = await authStore.findByEmail(user.email);
            if (!fullUser || !authStore.verifyPassword(currentPassword, fullUser.passwordHash)) {
                return res.status(401).json({ error: 'Current password is incorrect.' });
            }
            await authStore.updatePassword(user.id, newPassword);
            return res.json({ message: 'Password changed successfully.' });
        }
        catch {
            return res.status(500).json({ error: 'Something went wrong. Please try again.' });
        }
    });
    // POST /api/auth/forgot-password
    router.post('/forgot-password', async (req, res) => {
        try {
            const { email } = (req.body || {});
            if (!email || !email.includes('@')) {
                return res.status(400).json({ error: 'Valid email address is required' });
            }
            const user = await authStore.findByEmail(email);
            if (!user) {
                return res.json({ message: 'If that email exists, a reset link has been sent.' });
            }
            const token = crypto.randomBytes(32).toString('hex');
            const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
            await authStore.saveResetToken(email, token, expiresAt);
            const resetLink = `${env.APP_URL}/reset-password?token=${token}`;
            if (env.RESEND_API_KEY) {
                try {
                    const resend = new Resend(env.RESEND_API_KEY);
                    await resend.emails.send({
                        from: env.RESEND_FROM_EMAIL,
                        to: user.email,
                        subject: 'Reset your Outreach Hub password',
                        html: `<p>Click <a href="${resetLink}">here</a> to reset your Outreach Hub password. This link expires in 1 hour.</p>`,
                    });
                }
                catch {
                    // Do not leak email send failure
                }
            }
            return res.json({ message: 'If that email exists, a reset link has been sent.' });
        }
        catch {
            return res.status(500).json({ error: 'Something went wrong. Please try again.' });
        }
    });
    // POST /api/auth/reset-password
    router.post('/reset-password', async (req, res) => {
        try {
            const { token, newPassword } = (req.body || {});
            if (!token) {
                return res.status(400).json({ error: 'Reset token is required' });
            }
            if (!newPassword || newPassword.length < 6) {
                return res.status(400).json({ error: 'Password must be at least 6 characters' });
            }
            const email = await authStore.consumeResetToken(token);
            if (!email) {
                return res.status(400).json({ error: 'Reset link is invalid or has expired.' });
            }
            const user = await authStore.findByEmail(email);
            if (!user) {
                return res.status(400).json({ error: 'User not found.' });
            }
            await authStore.updatePassword(user.id, newPassword);
            await authStore.destroyAllSessionsForUser(user.id);
            return res.json({ message: 'Password reset successfully. You can now log in.' });
        }
        catch {
            return res.status(500).json({ error: 'Something went wrong. Please try again.' });
        }
    });
    // Mount Better Auth handler for /api/auth/* when DB_MODE=postgres
    const betterAuth = getBetterAuth();
    if (betterAuth) {
        router.all('/*', toNodeHandler(betterAuth));
    }
    return router;
}
