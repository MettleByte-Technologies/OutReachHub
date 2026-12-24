import { jest } from '@jest/globals';
import ExcelJS from 'exceljs';
import request from 'supertest';
const mockSend = jest.fn();
jest.unstable_mockModule('resend', () => ({
    Resend: jest.fn().mockImplementation(() => ({
        emails: {
            send: mockSend,
        },
    })),
}));
const { app, timing } = await import('../server.js');
function validSendPayload(overrides = {}) {
    return {
        apiKey: 're_test_key',
        fromEmail: 'sender@example.com',
        fromName: 'Test Sender',
        subject: 'Hello',
        body: '<p>Hi there</p>',
        recipients: ['a@example.com', 'b@example.com'],
        ...overrides,
    };
}
async function makeXlsx(rows) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    rows.forEach((row) => ws.addRow(row));
    return Buffer.from(await wb.xlsx.writeBuffer());
}
describe('GET /health and /api/faq', () => {
    test('returns health status with dbMode mock', async () => {
        const res = await request(app).get('/health');
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('ok');
        expect(res.body.dbMode).toBe('mock');
    });
    test('returns grouped FAQs without authentication', async () => {
        const res = await request(app).get('/api/faq');
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body.categories)).toBe(true);
        expect(res.body.categories.length).toBeGreaterThan(0);
    });
});
describe('POST /api/parse-excel', () => {
    test('returns 400 when no file is attached', async () => {
        const res = await request(app).post('/api/parse-excel');
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/no file/i);
    });
    test('returns 400 for an unsupported file type', async () => {
        const res = await request(app)
            .post('/api/parse-excel')
            .attach('file', Buffer.from('hello'), { filename: 'data.txt', contentType: 'text/plain' });
        expect(res.status).toBe(400);
    });
    test('extracts unique emails from an .xlsx Email column', async () => {
        const buf = await makeXlsx([
            ['Name', 'Email'],
            ['Alice', 'alice@example.com'],
            ['Bob', 'BOB@example.com'],
            ['Dup', 'alice@example.com'],
        ]);
        const res = await request(app)
            .post('/api/parse-excel')
            .attach('file', buf, {
            filename: 'contacts.xlsx',
            contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        expect(res.status).toBe(200);
        expect(res.body.emails).toEqual(['alice@example.com', 'bob@example.com']);
        expect(res.body.count).toBe(2);
    });
    test('extracts emails from a CSV buffer', async () => {
        const csv = Buffer.from('Name,Email\nCharlie,charlie@example.com\n', 'utf8');
        const res = await request(app)
            .post('/api/parse-excel')
            .attach('file', csv, { filename: 'contacts.csv', contentType: 'text/csv' });
        expect(res.status).toBe(200);
        expect(res.body.emails).toEqual(['charlie@example.com']);
    });
});
describe('POST /api/send & tracking webhook', () => {
    beforeEach(() => {
        mockSend.mockReset();
        timing.delay = jest.fn(() => Promise.resolve());
    });
    test('validates required fields', async () => {
        const res = await request(app).post('/api/send').send(validSendPayload({ apiKey: '' }));
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/api key/i);
    });
    test('sends bulk emails and records tracking in mock mode', async () => {
        mockSend
            .mockResolvedValueOnce({ data: { id: 're_id_1' }, error: null })
            .mockResolvedValueOnce({ data: { id: 're_id_2' }, error: null });
        const res = await request(app).post('/api/send').send(validSendPayload());
        expect(res.status).toBe(200);
        expect(res.body.results).toHaveLength(2);
        expect(res.body.results.every((r) => r.status === 'sent')).toBe(true);
        const hookRes = await request(app).post('/api/webhook').send({
            type: 'email.opened',
            data: { email_id: 're_id_1' },
        });
        expect(hookRes.status).toBe(200);
        const statsRes = await request(app).get('/api/tracking/stats');
        expect(statsRes.status).toBe(200);
        expect(statsRes.body.total_sent).toBeGreaterThanOrEqual(2);
        expect(statsRes.body.total_opened).toBeGreaterThanOrEqual(1);
    });
});
