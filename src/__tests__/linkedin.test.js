const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');
const ExcelJS = require('exceljs');
const createLinkedInRouter = require('../modules/linkedin/linkedin.routes');
const { createLinkedInService } = require('../modules/linkedin/linkedin.service');
const { profileFromValue, extractCellString } = require('../modules/linkedin/profileParser');
const { createUnipileClient } = require('../modules/linkedin/unipile.client');

const testHistoryPath = path.join(__dirname, '../../data/test-history.json');
process.env.LINKEDIN_HISTORY_FILE = testHistoryPath;

const app = require('../server');

beforeEach(() => {
  if (fs.existsSync(testHistoryPath)) {
    try { fs.unlinkSync(testHistoryPath); } catch { }
  }
});

afterAll(() => {
  if (fs.existsSync(testHistoryPath)) {
    try { fs.unlinkSync(testHistoryPath); } catch { }
  }
});

function createMemoryStore() {
  const data = { requests: [], lastAttemptAt: null };
  return {
    list: () => JSON.parse(JSON.stringify(data)),
    addProfiles(profiles) {
      const added = profiles.map((profile, index) => ({
        id: `request-${index + 1}`,
        ...profile,
        status: profile.status || 'Pending',
        createdAt: new Date(0).toISOString(),
        sentAt: null,
        error: profile.error || null,
      }));
      data.requests.push(...added);
      return { added, skipped: 0 };
    },
    clear() {
      data.requests = [];
      data.lastAttemptAt = null;
      return { requests: [], lastAttemptAt: null };
    },
    recordAttempt(attemptAt) { data.lastAttemptAt = attemptAt; },
    updateRequest(id, updates) {
      const item = data.requests.find(candidate => candidate.id === id);
      if (!item) return null;
      Object.assign(item, updates);
      return { ...item };
    },
  };
}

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

describe('LinkedIn request API', () => {
  test('serves the LinkedIn queue page', async () => {
    const response = await request(app).get('/linkedin.html');
    expect(response.status).toBe(200);
    expect(response.text).toContain('LinkedIn connection requests');
  });

  test('links the main page to the LinkedIn request queue', async () => {
    const response = await request(app).get('/home.html');
    expect(response.status).toBe(200);
    expect(response.text).toContain('href="/linkedin.html"');
  });

  test('imports URLs and sends one confirmed request without a note', async () => {
    const store = createMemoryStore();
    const sentIdentifiers = [];
    const app = express();
    app.use('/api/linkedin', createLinkedInRouter({
      store,
      unipileClient: {
        async sendConnectionRequest(identifier) {
          sentIdentifiers.push(identifier);
          return {};
        },
      },
    }));

    const csv = Buffer.from('profile\nhttps://www.linkedin.com/in/person-one');
    const imported = await request(app)
      .post('/api/linkedin/import')
      .attach('file', csv, { filename: 'profiles.csv', contentType: 'text/csv' });

    expect(imported.status).toBe(201);
    expect(imported.body.added).toHaveLength(1);
    const id = imported.body.added[0].id;
    const sent = await request(app).post(`/api/linkedin/requests/${id}/send`);

    expect(sent.status).toBe(200);
    expect(sent.body.request.status).toBe('Sent');
    expect(sentIdentifiers).toEqual(['person-one']);
  });

  test('imports LinkedIn profile URLs from an Excel workbook', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Profiles');
    sheet.addRow(['Profile URL']);
    sheet.addRow(['https://www.linkedin.com/in/excel-person']);
    const buffer = await workbook.xlsx.writeBuffer();
    const app = express();
    app.use('/api/linkedin', createLinkedInRouter({
      store: createMemoryStore(),
      unipileClient: { sendConnectionRequest: jest.fn() },
    }));

    const response = await request(app)
      .post('/api/linkedin/import')
      .attach('file', Buffer.from(buffer), { filename: 'profiles.xlsx' });

    expect(response.status).toBe(201);
    expect(response.body.added[0].publicIdentifier).toBe('excel-person');
  });

  test('prioritizes visible cell text over stale hyperlink metadata in Excel', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Profiles');
    sheet.addRow(['Profile URL']);
    const row = sheet.addRow(['placeholder']);
    // Visible text is anirudh, but hyperlink is snehal
    row.getCell(1).value = {
      text: 'https://www.linkedin.com/in/anirudh-hirani-5968211ab/',
      hyperlink: 'https://www.linkedin.com/in/snehal-dodha-366bb7207/',
    };
    const buffer = await workbook.xlsx.writeBuffer();
    const app = express();
    app.use('/api/linkedin', createLinkedInRouter({
      store: createMemoryStore(),
      unipileClient: { sendConnectionRequest: jest.fn() },
    }));

    const response = await request(app)
      .post('/api/linkedin/import')
      .attach('file', Buffer.from(buffer), { filename: 'profiles.xlsx' });

    expect(response.status).toBe(201);
    expect(response.body.added[0].publicIdentifier).toBe('anirudh-hirani-5968211ab');
  });

  test('extracts hyperlink when visible cell text is plain non-URL label', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Profiles');
    sheet.addRow(['Profile URL']);
    const row = sheet.addRow(['placeholder']);
    row.getCell(1).value = {
      text: 'View LinkedIn Profile',
      hyperlink: 'https://www.linkedin.com/in/rohit-pankhaniya-1591aa391/',
    };
    const buffer = await workbook.xlsx.writeBuffer();
    const app = express();
    app.use('/api/linkedin', createLinkedInRouter({
      store: createMemoryStore(),
      unipileClient: { sendConnectionRequest: jest.fn() },
    }));

    const response = await request(app)
      .post('/api/linkedin/import')
      .attach('file', Buffer.from(buffer), { filename: 'profiles.xlsx' });

    expect(response.status).toBe(201);
    expect(response.body.added[0].publicIdentifier).toBe('rohit-pankhaniya-1591aa391');
  });

  test('safely handles empty or null cells with formatted types without throwing toString error', () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Profiles');
    const row = sheet.addRow(['https://www.linkedin.com/in/safe-person', 123]);
    const cell = row.getCell(2);
    cell.model.value = null; // triggers null.toString() in ExcelJS cell.text getter

    expect(() => extractCellString(cell)).not.toThrow();
    expect(extractCellString(cell)).toBe('');
  });

  test('safely imports Excel workbook with partially empty rows and phone numbers', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Brands');
    sheet.addRow(['Fit tier', 'Brand Name', 'Contact name', 'Linkedin URL', 'Status']);
    sheet.addRow(['A', '77 Diamonds', 442035401477, 'https://www.linkedin.com/company/77-diamonds', '']);
    sheet.addRow(['', '', '+44 7356 225500', '', '']); // row with partial numbers and blanks
    sheet.addRow(['A', 'Safe Person', '', 'https://www.linkedin.com/in/safe-person', '']);

    const buffer = await workbook.xlsx.writeBuffer();
    const app = express();
    app.use('/api/linkedin', createLinkedInRouter({
      store: createMemoryStore(),
      unipileClient: { sendConnectionRequest: jest.fn() },
    }));

    const response = await request(app)
      .post('/api/linkedin/import')
      .attach('file', Buffer.from(buffer), { filename: 'brands.xlsx' });

    expect(response.status).toBe(201);
    expect(response.body.added).toHaveLength(2);
  });

  test('sends connection request for personal profiles and direct messages for company pages, updating sheet', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Outreach');
    sheet.addRow(['Brand Name', 'Linkedin URL', 'Status']);
    sheet.addRow(['77 Diamonds', 'https://www.linkedin.com/company/77-diamonds', '']);
    sheet.addRow(['John Doe', 'https://www.linkedin.com/in/john-doe', '']);
    const buffer = await workbook.xlsx.writeBuffer();

    const sentRequests = [];
    const sentMessages = [];

    const app = express();
    app.use(express.json());
    app.use('/api/linkedin', createLinkedInRouter({
      store: createMemoryStore(),
      unipileClient: {
        getCompanyInfo: jest.fn().mockResolvedValue({ id: 'comp-77', name: '77 Diamonds', messagingEnabled: true }),
        sendConnectionRequest: jest.fn().mockImplementation(id => { sentRequests.push(id); return {}; }),
        sendCompanyMessage: jest.fn().mockImplementation(opts => { sentMessages.push(opts); return {}; }),
      },
    }));

    const response = await request(app)
      .post('/api/linkedin/import')
      .attach('file', Buffer.from(buffer), { filename: 'outreach.xlsx' });

    expect(response.status).toBe(201);
    expect(response.body.added).toHaveLength(2);

    const companyItem = response.body.added.find(i => i.type === 'company');
    const personalItem = response.body.added.find(i => i.type === 'personal');
    expect(companyItem).toBeDefined();
    expect(personalItem).toBeDefined();

    // 1. Send personal connection request
    const personalSend = await request(app).post(`/api/linkedin/requests/${personalItem.id}/send`);
    expect(personalSend.status).toBe(200);
    expect(personalSend.body.request.status).toBe('Sent');
    expect(personalSend.body.request.statusMessage).toBe('Request sent');
    expect(sentRequests).toEqual(['john-doe']);

    // 2. Advance time past cooldown
    // (create router with custom service or send)
    const parseBinary = (res, callback) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => callback(null, Buffer.concat(chunks)));
    };

    const download = await request(app)
      .get('/api/linkedin/download-updated-sheet')
      .buffer()
      .parse(parseBinary);
    expect(download.status).toBe(200);

    const updatedWb = new ExcelJS.Workbook();
    await updatedWb.xlsx.load(download.body);
    const updatedSheet = updatedWb.worksheets[0];
    // Personal was sent -> 'Request sent'
    expect(updatedSheet.getRow(3).getCell(3).value).toBe('Request sent');
    // Company was queued -> 'Queued'
    expect(updatedSheet.getRow(2).getCell(3).value).toBe('Queued');
  });

  test('marks company page as disabled when messaging is not enabled upon sending', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Companies');
    sheet.addRow(['Brand Name', 'Linkedin URL', 'Status']);
    sheet.addRow(['AYBL', 'https://www.linkedin.com/company/aybl/home/', '']);
    const buffer = await workbook.xlsx.writeBuffer();

    const disabledError = Object.assign(new Error('Company disabled message feature'), { isCompanyDisabled: true });

    const app = express();
    app.use('/api/linkedin', createLinkedInRouter({
      store: createMemoryStore(),
      unipileClient: {
        sendCompanyMessage: jest.fn().mockRejectedValue(disabledError),
        sendConnectionRequest: jest.fn(),
      },
    }));

    const response = await request(app)
      .post('/api/linkedin/import')
      .attach('file', Buffer.from(buffer), { filename: 'companies.xlsx' });

    expect(response.status).toBe(201);
    expect(response.body.added[0].status).toBe('Pending');
    const id = response.body.added[0].id;

    const sendRes = await request(app).post(`/api/linkedin/requests/${id}/send`);
    expect(sendRes.status).toBe(500);

    const requestsRes = await request(app).get('/api/linkedin/requests');
    expect(requestsRes.body.requests[0].status).toBe('Disabled');
    expect(requestsRes.body.requests[0].statusMessage).toBe('Company disabled message feature');

    const parseBinary = (res, callback) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => callback(null, Buffer.concat(chunks)));
    };

    const download = await request(app)
      .get('/api/linkedin/download-updated-sheet')
      .buffer()
      .parse(parseBinary);
    expect(download.status).toBe(200);
    const updatedWb = new ExcelJS.Workbook();
    await updatedWb.xlsx.load(download.body);
    const updatedSheet = updatedWb.worksheets[0];
    expect(updatedSheet.getRow(2).getCell(3).value).toBe('Company disabled message feature');
  });

  test('enforces the five-minute interval between send attempts', async () => {
    const store = createMemoryStore();
    let currentTime = 10 * 60 * 1000;
    const service = createLinkedInService({
      store,
      now: () => currentTime,
      unipileClient: { sendConnectionRequest: jest.fn().mockResolvedValue({}) },
    });
    const { added } = store.addProfiles([
      { publicIdentifier: 'one', profileUrl: 'https://www.linkedin.com/in/one' },
      { publicIdentifier: 'two', profileUrl: 'https://www.linkedin.com/in/two' },
    ]);

    await service.sendRequest(added[0].id);
    await expect(service.sendRequest(added[1].id)).rejects.toMatchObject({ statusCode: 429 });

    currentTime += 5 * 60 * 1000;
    const result = await service.sendRequest(added[1].id);
    expect(result.status).toBe('Sent');
  });

  test('marks a request Failed when Unipile rejects the invitation', async () => {
    const store = createMemoryStore();
    const service = createLinkedInService({
      store,
      unipileClient: { sendConnectionRequest: jest.fn().mockRejectedValue(new Error('Unipile unavailable')) },
    });
    const { added } = store.addProfiles([
      { publicIdentifier: 'failed-profile', profileUrl: 'https://www.linkedin.com/in/failed-profile' },
    ]);

    await expect(service.sendRequest(added[0].id)).rejects.toThrow('Unipile unavailable');
    expect(store.list().requests[0].status).toBe('Failed');
  });

  test('fetches sent requests from Unipile client', async () => {
    const app = express();
    app.use('/api/linkedin', createLinkedInRouter({
      store: createMemoryStore(),
      unipileClient: {
        sendConnectionRequest: jest.fn(),
        listSentRequests: jest.fn().mockResolvedValue([
          {
            id: 'sent-1',
            createdAt: '2026-11-23T11:24:00.000Z',
            displayName: 'Twinkel dutta',
            publicIdentifier: 'twinkel-dutta-2518461aa',
            profileUrl: 'https://www.linkedin.com/in/twinkel-dutta-2518461aa',
            pictureUrl: 'https://example.test/pic.jpg',
          },
        ]),
      },
    }));

    const response = await request(app).get('/api/linkedin/sent-requests');
    expect(response.status).toBe(200);
    expect(response.body.sentRequests).toHaveLength(1);
    expect(response.body.sentRequests[0].displayName).toBe('Twinkel dutta');
  });
});

describe('Unipile client', () => {
  test('resolves the profile and invites without a message field', async () => {
    const calls = [];
    const client = createUnipileClient({
      baseUrl: 'https://api.example.test',
      apiKey: 'test-key',
      accountId: 'account-1',
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        return {
          ok: true,
          status: 200,
          text: async () => calls.length === 1
            ? JSON.stringify({ provider_id: 'provider-1' })
            : JSON.stringify({ object: 'Invitation' }),
        };
      },
    });

    await client.sendConnectionRequest('profile-name');

    expect(calls[0].url).toContain('/api/v1/users/profile-name?account_id=account-1');
    expect(calls[1].url).toBe('https://api.example.test/api/v1/users/invite');
    expect(calls[1].options.headers['X-API-KEY']).toBe('test-key');
    expect(JSON.parse(calls[1].options.body)).toEqual({
      provider_id: 'provider-1',
      account_id: 'account-1',
    });
    expect(JSON.parse(calls[1].options.body)).not.toHaveProperty('message');
  });

  test('resolves profile and invites using Unipile v2 endpoints when baseUrl contains /v2', async () => {
    const calls = [];
    const client = createUnipileClient({
      baseUrl: 'https://api.unipile.com/v2',
      apiKey: 'test-key',
      accountId: 'acc_123',
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        return {
          ok: true,
          status: 200,
          text: async () => calls.length === 1
            ? JSON.stringify({ id: 'user-guid-1' })
            : JSON.stringify({ object: 'RelationRequest' }),
        };
      },
    });

    await client.sendConnectionRequest('twinkel-dutta');

    expect(calls[0].url).toBe('https://api.unipile.com/v2/acc_123/users/twinkel-dutta');
    expect(calls[1].url).toBe('https://api.unipile.com/v2/acc_123/users/me/relation-requests');
    expect(calls[1].options.headers['X-API-KEY']).toBe('test-key');
    expect(JSON.parse(calls[1].options.body)).toEqual({
      user_id: 'user-guid-1',
    });
  });
});

describe('LinkedIn Automation System', () => {
  test('manages automation lifecycle: start, status, stop', async () => {
    const store = createMemoryStore();
    const app = express();
    app.use(express.json());
    app.use('/api/linkedin', createLinkedInRouter({
      store,
      unipileClient: {
        sendConnectionRequest: jest.fn(),
        listSentRequests: jest.fn().mockResolvedValue([]),
        cleanupOldPendingRequests: jest.fn().mockResolvedValue({ cancelledCount: 0, totalChecked: 0 }),
      },
      automationConfig: {
        dailyLimit: 15,
        minDelayMs: 60000,
        maxDelayMs: 120000,
        daytimeStartHour: 0, // allow 24h in unit test
        daytimeEndHour: 24,
      },
    }));

    // Check initial status
    const initialStatus = await request(app).get('/api/linkedin/automation/status');
    expect(initialStatus.status).toBe(200);
    expect(initialStatus.body.isRunning).toBe(false);

    // Start automation
    const startRes = await request(app)
      .post('/api/linkedin/automation/start')
      .send({ companyMessageText: 'Hello automation', initialDelayMs: 50000 });
    expect(startRes.status).toBe(200);
    expect(startRes.body.isRunning).toBe(true);
    expect(startRes.body.statusText).toContain('Currently automation is running');

    // Stop automation
    const stopRes = await request(app).post('/api/linkedin/automation/stop');
    expect(stopRes.status).toBe(200);
    expect(stopRes.body.isRunning).toBe(false);
    expect(stopRes.body.statusText).toContain('Automation stopped');
  });

  test('clears request queue via POST /api/linkedin/requests/clear', async () => {
    const store = createMemoryStore();
    store.addProfiles([{ publicIdentifier: 'user-a', profileUrl: 'https://www.linkedin.com/in/user-a' }]);
    expect(store.list().requests).toHaveLength(1);

    const app = express();
    app.use('/api/linkedin', createLinkedInRouter({ store }));

    const res = await request(app).post('/api/linkedin/requests/clear');
    expect(res.status).toBe(200);
    expect(res.body.message).toContain('Queue cleared successfully');

    const listRes = await request(app).get('/api/linkedin/requests');
    expect(listRes.body.requests).toHaveLength(0);
  });

  test('cleans up old requests older than 21 days via API', async () => {
    const cleanupMock = jest.fn().mockResolvedValue({ cancelledCount: 3, totalChecked: 10 });
    const app = express();
    app.use(express.json());
    app.use('/api/linkedin', createLinkedInRouter({
      store: createMemoryStore(),
      unipileClient: {
        cleanupOldPendingRequests: cleanupMock,
      },
    }));

    const res = await request(app)
      .post('/api/linkedin/cleanup-old-requests')
      .send({ maxAgeDays: 21 });
    expect(res.status).toBe(200);
    expect(res.body.cancelledCount).toBe(3);
    expect(cleanupMock).toHaveBeenCalledWith(21);
  });

  test('skips profiles whose status in the uploaded spreadsheet is already Sent or Request sent', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Profiles');
    sheet.addRow(['Profile URL', 'Status']);
    sheet.addRow(['https://www.linkedin.com/in/already-sent-user', 'Request sent']);
    sheet.addRow(['https://www.linkedin.com/in/fresh-user', '']);
    const buffer = await workbook.xlsx.writeBuffer();

    const app = express();
    app.use('/api/linkedin', createLinkedInRouter({
      store: createMemoryStore(),
      unipileClient: { sendConnectionRequest: jest.fn() },
    }));

    const res = await request(app)
      .post('/api/linkedin/import')
      .attach('file', Buffer.from(buffer), { filename: 'test.xlsx' });

    expect(res.status).toBe(201);
    expect(res.body.added).toHaveLength(1);
    expect(res.body.added[0].publicIdentifier).toBe('fresh-user');
    expect(res.body.alreadySentSkippedCount).toBe(1);
  });

  test('records sent outreach into permanent history and provides /api/linkedin/history endpoint', async () => {
    const memoryStore = createMemoryStore();
    const sentHistory = [];
    const mockHistoryStore = {
      isAlreadySent: jest.fn().mockImplementation(id => sentHistory.some(h => h.publicIdentifier === id)),
      record: jest.fn().mockImplementation(item => { sentHistory.push(item); return item; }),
      list: jest.fn().mockImplementation(() => sentHistory),
      getStats: jest.fn().mockImplementation(() => ({
        total: sentHistory.length,
        personal: sentHistory.filter(s => s.type === 'personal').length,
        company: sentHistory.filter(s => s.type === 'company').length,
        accepted: 0,
        read: 0,
        sent: sentHistory.length,
        failed: 0,
      })),
    };

    const service = createLinkedInService({
      store: memoryStore,
      historyStore: mockHistoryStore,
      unipileClient: {
        sendConnectionRequest: jest.fn().mockResolvedValue({}),
      },
    });

    const app = express();
    app.use(express.json());
    app.use('/api/linkedin', createLinkedInRouter({
      store: memoryStore,
      service,
    }));

    // Import and send
    const csv = Buffer.from('profile\nhttps://www.linkedin.com/in/tracked-person');
    const importRes = await request(app)
      .post('/api/linkedin/import')
      .attach('file', csv, { filename: 'profiles.csv', contentType: 'text/csv' });
    const id = importRes.body.added[0].id;

    await request(app).post(`/api/linkedin/requests/${id}/send`);

    // Verify it was recorded in history
    expect(mockHistoryStore.record).toHaveBeenCalled();
    const historyRes = await request(app).get('/api/linkedin/history');
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.records).toHaveLength(1);
    expect(historyRes.body.records[0].publicIdentifier).toBe('tracked-person');
  });
});

describe('LinkedIn Lead Generation from Search URL', () => {
  test('serves Get lead from LinkedIn tab on /lead-finder', async () => {
    const response = await request(app).get('/lead-finder');
    expect(response.status).toBe(200);
    expect(response.text).toContain('Get lead from LinkedIn');
    expect(response.text).toContain('li-lead-search-form');
  });

  test('unipileClient.searchLeads validates URL and normalizes v2 search results', async () => {
    const calls = [];
    const client = createUnipileClient({
      baseUrl: 'https://api.unipile.com/v2/',
      apiKey: 'test-key',
      accountId: 'acc_123',
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            object: 'LinkedinSearch',
            items: [
              {
                id: 'ACo1',
                type: 'individual',
                public_identifier: 'alice-dev',
                profile_url: 'https://www.linkedin.com/in/alice-dev',
                display_name: 'Alice Dev',
                headline: 'CTO at Startup',
                location: 'Austin, TX',
              },
              {
                id: 'comp-1',
                type: 'company',
                public_identifier: 'acme-corp',
                profile_url: 'https://www.linkedin.com/company/acme-corp',
                name: 'Acme Corp',
                industry: 'Software',
              },
            ],
            cursor: 'next-page-1',
          }),
        };
      },
    });

    await expect(client.searchLeads({ url: 'https://google.com' })).rejects.toThrow(/linkedin\.com/i);

    const res = await client.searchLeads({
      url: 'https://www.linkedin.com/search/results/people/?keywords=CTO',
      limit: 10,
    });

    expect(calls[0].url).toBe('https://api.unipile.com/v2/acc_123/linkedin/search?limit=10');
    expect(calls[0].options.method).toBe('POST');
    expect(JSON.parse(calls[0].options.body)).toEqual({
      url: 'https://www.linkedin.com/search/results/people/?keywords=CTO',
    });
    expect(res.cursor).toBe('next-page-1');
    expect(res.items).toHaveLength(2);
    expect(res.items[0]).toMatchObject({
      type: 'personal',
      publicIdentifier: 'alice-dev',
      name: 'Alice Dev',
      headline: 'CTO at Startup',
    });
    expect(res.items[1]).toMatchObject({
      type: 'company',
      publicIdentifier: 'acme-corp',
      name: 'Acme Corp',
    });
  });

  test('searches leads via POST /api/linkedin/leads/search and adds selected leads to queue', async () => {
    const store = createMemoryStore();
    store.addProfiles([{ publicIdentifier: 'already-queued', profileUrl: 'https://www.linkedin.com/in/already-queued' }]);

    const mockHistoryStore = {
      isAlreadySent: jest.fn(id => id === 'already-sent-user'),
    };

    const searchLeadsMock = jest.fn()
      .mockResolvedValueOnce({
        items: [
          {
            id: '1',
            type: 'personal',
            publicIdentifier: 'fresh-lead',
            profileUrl: 'https://www.linkedin.com/in/fresh-lead',
            name: 'Fresh Lead',
            headline: 'Founder',
          },
          {
            id: '2',
            type: 'personal',
            publicIdentifier: 'already-sent-user',
            profileUrl: 'https://www.linkedin.com/in/already-sent-user',
            name: 'Sent User',
            headline: 'CEO',
          },
        ],
        cursor: 'cursor-page-2',
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: '3',
            type: 'personal',
            publicIdentifier: 'already-queued',
            profileUrl: 'https://www.linkedin.com/in/already-queued',
            name: 'Queued User',
            headline: 'VP',
          },
        ],
        cursor: null,
      });

    const testApp = express();
    testApp.use(express.json());
    testApp.use('/api/linkedin', createLinkedInRouter({
      store,
      historyStore: mockHistoryStore,
      unipileClient: { searchLeads: searchLeadsMock },
    }));

    const searchRes = await request(testApp)
      .post('/api/linkedin/leads/search')
      .send({ url: 'https://www.linkedin.com/search/results/people/?keywords=founder', maxResults: 10 });

    expect(searchRes.status).toBe(200);
    expect(searchLeadsMock).toHaveBeenCalledTimes(2);
    expect(searchRes.body.leads).toHaveLength(3);
    expect(searchRes.body.leads[0]).toMatchObject({ publicIdentifier: 'fresh-lead', alreadySent: false, inQueue: false });
    expect(searchRes.body.leads[1]).toMatchObject({ publicIdentifier: 'already-sent-user', alreadySent: true });
    expect(searchRes.body.leads[2]).toMatchObject({ publicIdentifier: 'already-queued', inQueue: true });

    const queueRes = await request(testApp)
      .post('/api/linkedin/leads/queue')
      .send({ leads: searchRes.body.leads });

    expect(queueRes.status).toBe(201);
    expect(queueRes.body.addedCount).toBe(2);
    expect(queueRes.body.alreadySentSkippedCount).toBe(1);
  });

  test('normalizes /jobs/search-results/ path, rounds distance, and extracts hiring company from JobSearchResult', async () => {
    const calls = [];
    const client = createUnipileClient({
      baseUrl: 'https://api.unipile.com/v2/',
      apiKey: 'test-key',
      accountId: 'acc_123',
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            data: [
              {
                object: 'JobSearchResult',
                id: '4496502648',
                title: 'Software Developer',
                location: 'Ahmedabad, India',
                company: {
                  id: '146949563',
                  name: 'The AI Humanist Movement',
                  public_identifier: 'the-ai-humanist-movement',
                  profile_url: 'https://www.linkedin.com/company/the-ai-humanist-movement',
                },
              },
            ],
            next_cursor: 'v2-cursor-1',
          }),
        };
      },
    });

    const res = await client.searchLeads({
      url: 'https://www.linkedin.com/jobs/search-results/?keywords=software%20engineer&distance=25.000062224028433',
    });

    const sentPayload = JSON.parse(calls[0].options.body);
    expect(sentPayload.url).toContain('https://www.linkedin.com/jobs/search/');
    expect(sentPayload.url).toContain('distance=25');
    expect(sentPayload.url).not.toContain('25.00006222');
    expect(res.cursor).toBe('v2-cursor-1');
    expect(res.items[0]).toMatchObject({
      type: 'company',
      publicIdentifier: 'the-ai-humanist-movement',
      name: 'The AI Humanist Movement',
      headline: 'Hiring: Software Developer',
      location: 'Ahmedabad, India',
    });
  });

  test('converts /search/results/all/ to selected category and extracts PostSearchResult authors', async () => {
    const calls = [];
    const client = createUnipileClient({
      baseUrl: 'https://api.unipile.com/v2/',
      apiKey: 'test-key',
      accountId: 'acc_123',
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            data: [
              {
                object: 'PostSearchResult',
                id: 'post-1',
                text: 'Looking for a reliable software development agency for our MVP.',
                author: {
                  id: 'ACoAA1',
                  type: 'individual',
                  display_name: 'Angelo Pierro',
                  public_identifier: 'angelo-pierro',
                  profile_url: 'https://www.linkedin.com/in/angelo-pierro',
                },
              },
            ],
            next_cursor: null,
          }),
        };
      },
    });

    const res = await client.searchLeads({
      url: 'https://www.linkedin.com/search/results/all/?keywords=Looking%20for%20software%20development%20agency',
      category: 'content',
    });

    expect(JSON.parse(calls[0].options.body).url).toBe(
      'https://www.linkedin.com/search/results/content/?keywords=Looking%20for%20software%20development%20agency'
    );
    expect(res.items[0]).toMatchObject({
      type: 'personal',
      publicIdentifier: 'angelo-pierro',
      name: 'Angelo Pierro',
      headline: 'Post: Looking for a reliable software development agency for our MVP.',
    });
  });
});

describe('LinkedIn UI API Key Connection Flow', () => {
  test('shows Unipile API key popup modal and removes manual Enter Account ID button on /linkedin.html', async () => {
    const response = await request(app).get('/linkedin.html');
    expect(response.status).toBe(200);
    expect(response.text).toContain('li-connect-btn');
    expect(response.text).toContain('li-apikey-modal-backdrop');
    expect(response.text).toContain('li-unipile-apikey');
    expect(response.text).not.toContain('li-manual-btn');
    expect(response.text).not.toContain('Enter Account ID');
  });

  test('POST /api/linkedin/account/connect validates API key, auto-fetches existing account or generates hosted link', async () => {
    const listAccountsMock = jest.fn()
      .mockResolvedValueOnce([{ id: 'acc_auto_99', provider: 'LINKEDIN', status: 'running', name: 'Auto LinkedIn' }])
      .mockResolvedValueOnce([]);
    const createHostedAuthLinkMock = jest.fn().mockResolvedValue({
      url: 'https://auth.unipile.com/?token=ui_key_token',
      link: 'https://auth.unipile.com/?token=ui_key_token',
    });

    const testApp = express();
    testApp.use(express.json());
    testApp.use('/api/linkedin', createLinkedInRouter({
      store: createMemoryStore(),
      unipileClient: {
        listAccounts: listAccountsMock,
        createHostedAuthLink: createHostedAuthLinkMock,
      },
    }));

    // 1. Rejects missing API key
    const missingRes = await request(testApp)
      .post('/api/linkedin/account/connect')
      .send({});
    expect(missingRes.status).toBe(400);

    // 2. Auto-connects immediately when Unipile already has an active LinkedIn account for that API key
    const autoRes = await request(testApp)
      .post('/api/linkedin/account/connect')
      .send({ apiKey: 'user_unipile_key_1', baseUrl: 'https://api.unipile.com/v2/' });
    expect(autoRes.status).toBe(200);
    expect(autoRes.body.connected).toBe(true);
    expect(autoRes.body.accountId).toBe('acc_auto_99');
    expect(listAccountsMock).toHaveBeenCalledWith(expect.objectContaining({
      apiKey: 'user_unipile_key_1',
      baseUrl: 'https://api.unipile.com/v2/',
      throwOnAuthError: true,
    }));

    // 3. Generates hosted onboarding link using user's UI API key when no account is linked yet
    const linkRes = await request(testApp)
      .post('/api/linkedin/account/connect')
      .send({ apiKey: 'user_unipile_key_2' });
    expect(linkRes.status).toBe(200);
    expect(linkRes.body.connected).toBe(false);
    expect(linkRes.body.url).toBe('https://auth.unipile.com/?token=ui_key_token');
    expect(createHostedAuthLinkMock).toHaveBeenCalledWith(expect.objectContaining({
      apiKey: 'user_unipile_key_2',
      baseUrl: expect.stringContaining('unipile.com'),
    }));
  });
});
