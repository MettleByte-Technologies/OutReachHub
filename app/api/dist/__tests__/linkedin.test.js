import express from 'express';
import request from 'supertest';
import { createLinkedInRouter } from '../modules/linkedin/linkedin.routes.js';
import { OutreachHistoryStore, RequestStore } from '../modules/linkedin/linkedin.repo.js';
import { profileFromValue } from '../modules/linkedin/profileParser.js';
import { createUnipileClient } from '../modules/linkedin/unipile.client.js';
describe('LinkedIn profile parsing', () => {
    test('accepts LinkedIn profile URLs and removes query parameters', () => {
        expect(profileFromValue('https://www.linkedin.com/in/example-person/?trk=abc')).toEqual({
            publicIdentifier: 'example-person',
            profileUrl: 'https://www.linkedin.com/in/example-person',
        });
    });
    test('rejects non-profile URLs and non-LinkedIn hosts', () => {
        expect(profileFromValue('https://linkedin.com/company/example')).toBeNull();
        expect(profileFromValue('https://example.com/in/someone')).toBeNull();
    });
});
describe('LinkedIn API router', () => {
    test('imports CSV profiles, lists queue, sends connection request, and records history', async () => {
        const store = new RequestStore();
        const historyStore = new OutreachHistoryStore();
        const unipileClient = createUnipileClient({
            baseUrl: 'https://api.unipile.com/v2/',
            apiKey: 'test-key',
            accountId: 'acc_123',
            fetchImpl: async (url) => {
                const u = String(url);
                if (u.includes('/users/example-person')) {
                    return {
                        ok: true,
                        status: 200,
                        text: async () => JSON.stringify({ id: 'usr_uni_1', provider_id: 'prov_1' }),
                    };
                }
                return {
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify({ invitation_id: 'inv_1' }),
                };
            },
        });
        const app = express();
        app.use(express.json());
        app.use((req, _res, next) => {
            req.user = { id: 'usr_default', email: 'test@example.com' };
            next();
        });
        app.use('/api/linkedin', createLinkedInRouter({ store, historyStore, unipileClient }));
        const csv = Buffer.from('LinkedIn\nhttps://www.linkedin.com/in/example-person\n', 'utf8');
        const importRes = await request(app)
            .post('/api/linkedin/import')
            .attach('file', csv, { filename: 'leads.csv', contentType: 'text/csv' });
        expect(importRes.status).toBe(201);
        expect(importRes.body.added).toHaveLength(1);
        const requestId = importRes.body.added[0].id;
        const sendRes = await request(app).post(`/api/linkedin/requests/${requestId}/send`).send({});
        expect(sendRes.status).toBe(200);
        expect(sendRes.body.request.status).toBe('Sent');
        const historyRes = await request(app).get('/api/linkedin/history');
        expect(historyRes.status).toBe(200);
        expect(historyRes.body.records).toHaveLength(1);
        expect(historyRes.body.records[0].publicIdentifier).toBe('example-person');
    });
});
