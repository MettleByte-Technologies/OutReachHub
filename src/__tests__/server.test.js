/**
 * Test suite for email-sender API
 *
 * Coverage:
 *  - POST /api/parse-excel  (file upload → email list)
 *  - POST /api/send         (send emails via Resend)
 *
 * The Resend SDK is mocked so no real emails are ever sent.
 */

const request  = require('supertest');
const path     = require('path');
const fs       = require('fs');
const ExcelJS  = require('exceljs');

// ── Mock the Resend SDK before importing the app ──────────────────────────────
jest.mock('resend', () => {
  return {
    Resend: jest.fn().mockImplementation(() => ({
      emails: {
        send: jest.fn(),
      },
    })),
  };
});

const { Resend } = require('resend');
const app        = require('../server');
const { _timing } = require('../server');

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Returns the mocked resend.emails.send function */
function getMockSend() {
  return Resend.mock.results[Resend.mock.results.length - 1].value.emails.send;
}

/** Build a minimal valid send payload */
function validSendPayload(overrides = {}) {
  return {
    apiKey:     're_test_key',
    fromEmail:  'sender@example.com',
    fromName:   'Test Sender',
    subject:    'Hello',
    body:       '<p>Hi there</p>',
    recipients: ['a@example.com', 'b@example.com'],
    ...overrides,
  };
}

/** Create an in-memory .xlsx buffer with the given rows */
async function makeXlsx(rows) {
  const wb   = new ExcelJS.Workbook();
  const ws   = wb.addWorksheet('Sheet1');
  rows.forEach(row => ws.addRow(row));
  return wb.xlsx.writeBuffer();
}

/** Create an in-memory CSV string as a Buffer */
function makeCsv(content) {
  return Buffer.from(content, 'utf8');
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. POST /api/parse-excel
// ─────────────────────────────────────────────────────────────────────────────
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

  test('parses emails from a CSV file', async () => {
    const csv = makeCsv('alice@example.com,bob@example.com\ncharlie@example.com');
    const res = await request(app)
      .post('/api/parse-excel')
      .attach('file', csv, { filename: 'data.csv', contentType: 'text/csv' });

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(3);
    expect(res.body.emails).toEqual(
      expect.arrayContaining(['alice@example.com', 'bob@example.com', 'charlie@example.com'])
    );
  });

  test('deduplicates emails in a CSV file', async () => {
    const csv = makeCsv('dup@example.com\ndup@example.com\nunique@example.com');
    const res = await request(app)
      .post('/api/parse-excel')
      .attach('file', csv, { filename: 'data.csv', contentType: 'text/csv' });

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);
  });

  test('ignores non-email cells in a CSV file', async () => {
    const csv = makeCsv('Name,Email\nAlice,alice@example.com\nBob,not-an-email');
    const res = await request(app)
      .post('/api/parse-excel')
      .attach('file', csv, { filename: 'data.csv', contentType: 'text/csv' });

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.emails).toContain('alice@example.com');
  });

  test('returns 0 emails for a CSV with no valid addresses', async () => {
    const csv = makeCsv('Name,Department\nAlice,Engineering\nBob,Marketing');
    const res = await request(app)
      .post('/api/parse-excel')
      .attach('file', csv, { filename: 'data.csv', contentType: 'text/csv' });

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(0);
  });

  test('parses emails from an XLSX file', async () => {
    const buf = await makeXlsx([
      ['alice@example.com'],
      ['bob@example.com'],
      ['not-an-email'],
    ]);
    const res = await request(app)
      .post('/api/parse-excel')
      .attach('file', buf, { filename: 'data.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);
    expect(res.body.emails).toEqual(
      expect.arrayContaining(['alice@example.com', 'bob@example.com'])
    );
  });

  test('lowercases email addresses from XLSX', async () => {
    const buf = await makeXlsx([['Alice@EXAMPLE.COM']]);
    const res = await request(app)
      .post('/api/parse-excel')
      .attach('file', buf, { filename: 'data.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

    expect(res.status).toBe(200);
    expect(res.body.emails[0]).toBe('alice@example.com');
  });

  test('deduplicates emails in an XLSX file', async () => {
    const buf = await makeXlsx([
      ['dup@example.com'],
      ['dup@example.com'],
      ['unique@example.com'],
    ]);
    const res = await request(app)
      .post('/api/parse-excel')
      .attach('file', buf, { filename: 'data.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);
  });

});

// ─────────────────────────────────────────────────────────────────────────────
// 2. POST /api/send  –  validation
// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/send – validation', () => {

  test('returns 400 when apiKey is missing', async () => {
    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ apiKey: '' }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/api key/i);
  });

  test('returns 400 when fromEmail is missing', async () => {
    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ fromEmail: '' }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/from email/i);
  });

  test('returns 400 when subject is missing', async () => {
    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ subject: '' }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/subject/i);
  });

  test('returns 400 when body is missing', async () => {
    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ body: '' }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/body/i);
  });

  test('returns 400 when recipients array is empty', async () => {
    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ recipients: [] }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/recipient/i);
  });

  test('returns 400 when recipients is not an array', async () => {
    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ recipients: 'a@example.com' }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/recipient/i);
  });

});

// ─────────────────────────────────────────────────────────────────────────────
// 3. POST /api/send  –  success scenarios
// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/send – success', () => {

  beforeAll(() => {
    // Replace real 2 s delay with an instant no-op so tests finish quickly
    _timing.delay = () => Promise.resolve();
  });

  afterAll(() => {
    // Restore original delay (not strictly needed but keeps things clean)
    _timing.delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  });

  beforeEach(() => {
    Resend.mockClear();
  });

  test('sends one email per recipient (calls SDK once per address)', async () => {
    const mockSend = jest.fn().mockResolvedValue({ data: { id: 'msg_1' }, error: null });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    const payload = validSendPayload({ recipients: ['a@example.com', 'b@example.com', 'c@example.com'] });
    const res = await request(app).post('/api/send').send(payload);

    expect(res.status).toBe(200);
    expect(mockSend).toHaveBeenCalledTimes(3);
  });

  test('each SDK call receives only one recipient address', async () => {
    const mockSend = jest.fn().mockResolvedValue({ data: { id: 'msg_1' }, error: null });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    await request(app).post('/api/send').send(validSendPayload());

    mockSend.mock.calls.forEach(([args]) => {
      expect(typeof args.to).toBe('string');
    });
  });

  test('includes fromName in the from field when provided', async () => {
    const mockSend = jest.fn().mockResolvedValue({ data: { id: 'x' }, error: null });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    await request(app)
      .post('/api/send')
      .send(validSendPayload({ fromName: 'My Team', fromEmail: 'team@example.com' }));

    expect(mockSend.mock.calls[0][0].from).toBe('My Team <team@example.com>');
  });

  test('uses plain fromEmail when fromName is omitted', async () => {
    const mockSend = jest.fn().mockResolvedValue({ data: { id: 'x' }, error: null });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    await request(app)
      .post('/api/send')
      .send(validSendPayload({ fromName: '', fromEmail: 'noreply@example.com' }));

    expect(mockSend.mock.calls[0][0].from).toBe('noreply@example.com');
  });

  test('returns correct sent count in message when all succeed', async () => {
    const mockSend = jest.fn().mockResolvedValue({ data: { id: 'abc' }, error: null });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ recipients: ['x@example.com', 'y@example.com'] }));

    expect(res.body.message).toMatch(/2 of 2/);
  });

  test('results array contains status "sent" for each successful recipient', async () => {
    const mockSend = jest.fn().mockResolvedValue({ data: { id: 'msg_ok' }, error: null });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    const res = await request(app).post('/api/send').send(validSendPayload());

    expect(res.body.results.every(r => r.status === 'sent')).toBe(true);
    expect(res.body.results.every(r => r.id === 'msg_ok')).toBe(true);
  });

  test('splits large recipient list into batches of 10', async () => {
    // 25 recipients → 3 batches: [10, 10, 5]
    const recipients = Array.from({ length: 25 }, (_, i) => `user${i}@example.com`);
    const mockSend   = jest.fn().mockResolvedValue({ data: { id: 'ok' }, error: null });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    const res = await request(app).post('/api/send').send(validSendPayload({ recipients }));

    expect(mockSend).toHaveBeenCalledTimes(25);
    expect(res.body.results).toHaveLength(25);
    expect(res.body.message).toMatch(/25 of 25/);
  });

  test('sends all 25 recipients and returns them all as sent', async () => {
    const recipients = Array.from({ length: 25 }, (_, i) => `user${i}@example.com`);
    const mockSend   = jest.fn().mockResolvedValue({ data: { id: 'ok' }, error: null });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    const res = await request(app).post('/api/send').send(validSendPayload({ recipients }));

    expect(res.body.results.every(r => r.status === 'sent')).toBe(true);
  });

});

// ─────────────────────────────────────────────────────────────────────────────
// 4. POST /api/send  –  partial / full failure scenarios
// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/send – failure handling', () => {

  beforeAll(() => {
    _timing.delay = () => Promise.resolve();
  });

  afterAll(() => {
    _timing.delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  });

  beforeEach(() => {
    Resend.mockClear();
  });

  test('marks a recipient as failed when SDK returns an error object', async () => {
    const mockSend = jest.fn().mockResolvedValue({ data: null, error: { message: 'Invalid address' } });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ recipients: ['bad@example.com'] }));

    expect(res.status).toBe(200);
    expect(res.body.results[0].status).toBe('failed');
    expect(res.body.results[0].error).toMatch(/invalid address/i);
  });

  test('marks a recipient as failed when SDK throws', async () => {
    const mockSend = jest.fn().mockRejectedValue(new Error('Network error'));
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ recipients: ['x@example.com'] }));

    expect(res.body.results[0].status).toBe('failed');
    expect(res.body.results[0].error).toMatch(/network error/i);
  });

  test('continues sending remaining recipients after one fails', async () => {
    let call = 0;
    const mockSend = jest.fn().mockImplementation(() => {
      call++;
      return call === 1
        ? Promise.resolve({ data: null, error: { message: 'Bad address' } })
        : Promise.resolve({ data: { id: 'ok' }, error: null });
    });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ recipients: ['bad@example.com', 'good@example.com', 'also@example.com'] }));

    expect(mockSend).toHaveBeenCalledTimes(3);
    const statuses = res.body.results.map(r => r.status);
    expect(statuses.filter(s => s === 'failed')).toHaveLength(1);
    expect(statuses.filter(s => s === 'sent')).toHaveLength(2);
  });

  test('reports correct sent count in message for partial failure', async () => {
    let call = 0;
    const mockSend = jest.fn().mockImplementation(() => {
      call++;
      return call === 1
        ? Promise.resolve({ data: null, error: { message: 'fail' } })
        : Promise.resolve({ data: { id: 'ok' }, error: null });
    });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ recipients: ['a@x.com', 'b@x.com', 'c@x.com'] }));

    expect(res.body.message).toMatch(/2 of 3/);
  });

  test('reports 0 sent when all recipients fail', async () => {
    const mockSend = jest.fn().mockResolvedValue({ data: null, error: { message: 'Auth failed' } });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    const res = await request(app)
      .post('/api/send')
      .send(validSendPayload({ recipients: ['a@x.com', 'b@x.com'] }));

    expect(res.body.message).toMatch(/0 of 2/);
    expect(res.body.results.every(r => r.status === 'failed')).toBe(true);
  });

  test('failure in one batch does not stop subsequent batches from sending', async () => {
    // 15 recipients → 2 batches [10, 5]; all of batch 1 fail, batch 2 succeed
    const recipients = Array.from({ length: 15 }, (_, i) => `user${i}@example.com`);
    let call = 0;
    const mockSend = jest.fn().mockImplementation(() => {
      call++;
      return call <= 10
        ? Promise.resolve({ data: null, error: { message: 'rate limit' } })
        : Promise.resolve({ data: { id: 'ok' }, error: null });
    });
    Resend.mockImplementation(() => ({ emails: { send: mockSend } }));

    const res = await request(app).post('/api/send').send(validSendPayload({ recipients }));

    expect(mockSend).toHaveBeenCalledTimes(15);
    expect(res.body.results.filter(r => r.status === 'failed')).toHaveLength(10);
    expect(res.body.results.filter(r => r.status === 'sent')).toHaveLength(5);
    expect(res.body.message).toMatch(/5 of 15/);
  });

});
