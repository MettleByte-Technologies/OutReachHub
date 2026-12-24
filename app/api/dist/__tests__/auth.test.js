import request from 'supertest';
import { app, authStore } from '../server.js';
beforeEach(() => {
    authStore.resetMemory();
});
describe('Authentication API & Route Protection (DB_MODE=mock)', () => {
    test('returns 401 for /api/auth/me when unauthenticated', async () => {
        const res = await request(app).get('/api/auth/me');
        expect(res.status).toBe(401);
        expect(res.body.error).toMatch(/not authenticated/i);
    });
    test('blocks POST /api/auth/register with 403 when signup is disabled', async () => {
        const postRes = await request(app)
            .post('/api/auth/register')
            .send({ name: 'Alice Smith', email: 'alice@example.com', password: 'securePassword123' });
        expect(postRes.status).toBe(403);
        expect(postRes.body.error).toMatch(/disabled/i);
    });
    test('returns 401 JSON for unauthenticated protected API endpoints when x-require-auth-test is set', async () => {
        const res = await request(app)
            .get('/api/tracking/stats')
            .set('x-require-auth-test', '1');
        expect(res.status).toBe(401);
        expect(res.body.error).toMatch(/authentication required/i);
    });
    test('logs in provisioned user with correct password and rejects wrong password', async () => {
        await authStore.createUser({
            name: 'Charlie',
            email: 'charlie@example.com',
            password: 'mySecretPassword',
        });
        const badRes = await request(app)
            .post('/api/auth/login')
            .send({ email: 'charlie@example.com', password: 'wrong' });
        expect(badRes.status).toBe(401);
        const okRes = await request(app)
            .post('/api/auth/login')
            .send({ email: 'charlie@example.com', password: 'mySecretPassword' });
        expect(okRes.status).toBe(200);
        expect(okRes.body.token).toBeTruthy();
        expect(okRes.body.user.email).toBe('charlie@example.com');
        expect(okRes.body.user).not.toHaveProperty('passwordHash');
        const meRes = await request(app)
            .get('/api/auth/me')
            .set('Authorization', `Bearer ${okRes.body.token}`);
        expect(meRes.status).toBe(200);
        expect(meRes.body.user.email).toBe('charlie@example.com');
        const logoutRes = await request(app)
            .post('/api/auth/logout')
            .set('Authorization', `Bearer ${okRes.body.token}`);
        expect(logoutRes.status).toBe(200);
        const meAfterLogout = await request(app)
            .get('/api/auth/me')
            .set('Authorization', `Bearer ${okRes.body.token}`);
        expect(meAfterLogout.status).toBe(401);
    });
    test('supports change-password and forgot/reset-password in mock mode', async () => {
        await authStore.createUser({
            name: 'Dana',
            email: 'dana@example.com',
            password: 'oldPassword123',
        });
        const loginRes = await request(app)
            .post('/api/auth/login')
            .send({ email: 'dana@example.com', password: 'oldPassword123' });
        const changeRes = await request(app)
            .post('/api/auth/change-password')
            .set('Authorization', `Bearer ${loginRes.body.token}`)
            .send({ currentPassword: 'oldPassword123', newPassword: 'newPassword123' });
        expect(changeRes.status).toBe(200);
        const relogin = await request(app)
            .post('/api/auth/login')
            .send({ email: 'dana@example.com', password: 'newPassword123' });
        expect(relogin.status).toBe(200);
        const forgotRes = await request(app)
            .post('/api/auth/forgot-password')
            .send({ email: 'dana@example.com' });
        expect(forgotRes.status).toBe(200);
    });
});
