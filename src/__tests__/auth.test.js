const request = require('supertest');
const path = require('path');
const fs = require('fs');

const { pool, initDb } = require('../config/db');

const testUsersPath = path.join(__dirname, '../../data/test-users.json');
const testSessionsPath = path.join(__dirname, '../../data/test-sessions.json');
process.env.USERS_FILE = testUsersPath;
process.env.SESSIONS_FILE = testSessionsPath;

const app = require('../server');

async function cleanTestData() {
  if (fs.existsSync(testUsersPath)) {
    try { fs.unlinkSync(testUsersPath); } catch {}
  }
  if (fs.existsSync(testSessionsPath)) {
    try { fs.unlinkSync(testSessionsPath); } catch {}
  }
  try {
    if (pool && typeof pool.query === 'function') {
      try {
        await pool.query("DELETE FROM user_sessions");
      } catch {}
      await pool.query("DELETE FROM users WHERE email LIKE '%@example.com' OR email LIKE '%@test.com'");
    }
  } catch (err) {
    console.error('cleanTestData error:', err);
  }
}

beforeAll(async () => {
  await initDb().catch(() => {});
  await cleanTestData();
});

beforeEach(async () => {
  await cleanTestData();
});

afterAll(async () => {
  await cleanTestData();
});

describe('Authentication API & Route Protection', () => {
  test('returns 401 for /api/auth/me when unauthenticated', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/not authenticated/i);
  });

  test('hides signup: blocks POST /api/auth/register and redirects /register URLs to /login.html', async () => {
    const postRes = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Alice Smith', email: 'alice@example.com', password: 'securePassword123' });
    expect(postRes.status).toBe(403);
    expect(postRes.body.error).toMatch(/disabled/i);

    const registerRes = await request(app).get('/register');
    expect(registerRes.status).toBe(302);
    expect(registerRes.headers.location).toBe('/login.html');

    const registerHtmlRes = await request(app).get('/register.html');
    expect(registerHtmlRes.status).toBe(302);
    expect(registerHtmlRes.headers.location).toBe('/login.html');

    const pagesRegisterRes = await request(app).get('/pages/register.html');
    expect(pagesRegisterRes.status).toBe(302);
    expect(pagesRegisterRes.headers.location).toBe('/login.html');

    const loginPageRes = await request(app).get('/login.html');
    expect(loginPageRes.status).toBe(200);
    expect(loginPageRes.text).not.toContain('/register.html');
  });

  test('logs in provisioned user with correct password and rejects wrong password', async () => {
    await app._authStore.createUser({
      name: 'Charlie',
      email: 'charlie@example.com',
      password: 'charliePassword',
    });

    // Wrong password
    const wrongRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'charlie@example.com', password: 'wrong' });
    expect(wrongRes.status).toBe(401);

    // Correct password
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'charlie@example.com', password: 'charliePassword' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.email).toBe('charlie@example.com');
    const cookies = loginRes.headers['set-cookie'];
    expect(cookies).toBeDefined();
    expect(cookies[0]).toContain('auth_token=');
    expect(cookies[0]).toContain('HttpOnly');

    // GET /api/auth/me with Bearer token
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.name).toBe('Charlie');

    // GET /api/auth/me with Cookie
    const meCookieRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`auth_token=${loginRes.body.token}`]);
    expect(meCookieRes.status).toBe(200);
    expect(meCookieRes.body.user.name).toBe('Charlie');

    // Logout clears session
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(logoutRes.status).toBe(200);

    // After logout, token is no longer valid
    const afterLogoutRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(afterLogoutRes.status).toBe(401);
  });

  test('protects routes: redirects unauthenticated browser requests including /onboarding to /login.html', async () => {
    const unauthedRes = await request(app)
      .get('/home.html')
      .set('x-require-auth-test', 'true');

    expect(unauthedRes.status).toBe(302);
    expect(unauthedRes.headers.location).toContain('/login.html');

    const guestOnboardingRes = await request(app)
      .get('/onboarding.html')
      .set('x-require-auth-test', 'true');
    expect(guestOnboardingRes.status).toBe(302);
    expect(guestOnboardingRes.headers.location).toContain('/login.html');

    const guestOnboardingShortRes = await request(app)
      .get('/onboarding')
      .set('x-require-auth-test', 'true');
    expect(guestOnboardingShortRes.status).toBe(302);
    expect(guestOnboardingShortRes.headers.location).toContain('/login.html');

    const guestOnboardingStaticRes = await request(app)
      .get('/pages/onboarding.html')
      .set('x-require-auth-test', 'true');
    expect(guestOnboardingStaticRes.status).toBe(302);
    expect(guestOnboardingStaticRes.headers.location).toContain('/login.html');
  });

  test('protects routes: allows access when valid session cookie is provided and serves onboarding', async () => {
    const dan = await app._authStore.createUser({
      name: 'Dan',
      email: 'dan@example.com',
      password: 'danPassword123',
    });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'dan@example.com', password: 'danPassword123' });
    expect(loginRes.status).toBe(200);
    expect(dan.email).toBe('dan@example.com');

    const authedRes = await request(app)
      .get('/home.html')
      .set('x-require-auth-test', 'true')
      .set('Cookie', [`auth_token=${loginRes.body.token}`]);

    expect(authedRes.status).toBe(200);
    expect(authedRes.text).toContain('Hello,');
    expect(authedRes.text).toContain('View Onboarding Guide');

    const onboardingRes = await request(app)
      .get('/onboarding.html')
      .set('x-require-auth-test', 'true')
      .set('Cookie', [`auth_token=${loginRes.body.token}`]);
    expect(onboardingRes.status).toBe(200);
    expect(onboardingRes.text).toContain('Choose what you want to set up');
    expect(onboardingRes.text).toContain('LinkedIn Automation');
    expect(onboardingRes.text).toContain('Email Sender');
    expect(onboardingRes.text).toContain('Verify your domain in Resend');
    expect(onboardingRes.text).toContain('Set up Resend webhook for tracking');
    expect(onboardingRes.text).toContain('Your progress');
    expect(onboardingRes.text).toContain('App screenshot');
    expect(onboardingRes.text).toContain('/images/onboarding/linkedin-step1-connect.png');
    expect(onboardingRes.text).toContain('/images/onboarding/linkedin-step1-apikey.png');
    expect(onboardingRes.text).toContain('/images/onboarding/linkedin-step2-search-url.jpg');
    expect(onboardingRes.text).toContain('Send email · Sender');
  });

  test('protects API routes: rejects unauthenticated requests with 401', async () => {
    const apiRes = await request(app)
      .post('/api/linkedin/history/sync')
      .set('x-require-auth-test', 'true');

    expect(apiRes.status).toBe(401);
    expect(apiRes.body.error).toMatch(/authentication required/i);
  });

  test('user isolation: each user sees only their own data', async () => {
    // 1. Provision User 1 & log in
    await app._authStore.createUser({ name: 'User One', email: 'user1@test.com', password: 'password123' });
    const u1Res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'user1@test.com', password: 'password123' });
    expect(u1Res.status).toBe(200);
    const token1 = u1Res.body.token;

    // 2. Provision User 2 & log in
    await app._authStore.createUser({ name: 'User Two', email: 'user2@test.com', password: 'password123' });
    const u2Res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'user2@test.com', password: 'password123' });
    expect(u2Res.status).toBe(200);
    const token2 = u2Res.body.token;

    // 3. User 1 imports LinkedIn profile CSV
    const csvContent = 'URL,Status\nhttps://www.linkedin.com/in/unique-profile-user1,Pending\n';
    const importRes = await request(app)
      .post('/api/linkedin/import')
      .set('Authorization', `Bearer ${token1}`)
      .attach('file', Buffer.from(csvContent, 'utf8'), 'lead.csv');
    expect(importRes.status).toBe(201);

    // User 1 sees 1 request in queue
    const u1Queue = await request(app)
      .get('/api/linkedin/requests')
      .set('Authorization', `Bearer ${token1}`);
    expect(u1Queue.body.requests).toHaveLength(1);
    expect(u1Queue.body.requests[0].publicIdentifier).toBe('unique-profile-user1');

    // User 2 sees 0 requests in queue (cannot see User 1's queue!)
    const u2Queue = await request(app)
      .get('/api/linkedin/requests')
      .set('Authorization', `Bearer ${token2}`);
    expect(u2Queue.body.requests).toHaveLength(0);

    // 4. User 1 checks tracking stats -> total_sent is 0 for u1
    const u1Tracking = await request(app)
      .get('/api/tracking/stats')
      .set('Authorization', `Bearer ${token1}`);
    expect(u1Tracking.status).toBe(200);

    // User 2 checks tracking stats -> also isolated
    const u2Tracking = await request(app)
      .get('/api/tracking/stats')
      .set('Authorization', `Bearer ${token2}`);
    expect(u2Tracking.status).toBe(200);
  });

  test('onboarding: redirects only on first login, auto-detects progress, supports dismiss and manual fallback', async () => {
    await app._authStore.createUser({ name: 'Eve', email: 'eve@example.com', password: 'evePassword123' });

    // 1. First login flags firstLoginOnboarding and records onboardingSeenAt
    const firstLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'eve@example.com', password: 'evePassword123' });
    expect(firstLogin.status).toBe(200);
    expect(firstLogin.body.firstLoginOnboarding).toBe(true);
    expect(firstLogin.body.user.onboardingSeenAt).toBeTruthy();

    // 2. Second login does NOT force onboarding again
    const secondLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'eve@example.com', password: 'evePassword123' });
    expect(secondLogin.status).toBe(200);
    expect(secondLogin.body.firstLoginOnboarding).toBe(false);
    const token = secondLogin.body.token;

    // 3. Initial status is 0/4 with activeStep = 1 and Resume nav chip
    const initStatus = await request(app)
      .get('/api/onboarding/status')
      .set('Authorization', `Bearer ${token}`)
      .set('x-require-auth-test', 'true');
    expect(initStatus.status).toBe(200);
    expect(initStatus.body.guides.linkedin.completedCount).toBe(0);
    expect(initStatus.body.guides.linkedin.activeStep).toBe(1);
    expect(initStatus.body.guides.email.completedCount).toBe(0);
    expect(initStatus.body.nav.showChip).toBe(true);
    expect(initStatus.body.nav.label).toBe('Resume');

    // 4. Dismiss ("Skip for now") sets onboardingDismissedAt
    const dismissRes = await request(app)
      .post('/api/onboarding/dismiss')
      .set('Authorization', `Bearer ${token}`)
      .set('x-require-auth-test', 'true');
    expect(dismissRes.status).toBe(200);
    expect(dismissRes.body.user.onboardingDismissedAt).toBeTruthy();

    // 5. Importing a CSV auto-detects Step 2 (leads) without clicking "Mark done"
    const csvContent = 'URL,Status\nhttps://www.linkedin.com/in/eve-lead-1,Pending\n';
    const importRes = await request(app)
      .post('/api/linkedin/import')
      .set('Authorization', `Bearer ${token}`)
      .set('x-require-auth-test', 'true')
      .attach('file', Buffer.from(csvContent, 'utf8'), 'eve-leads.csv');
    expect(importRes.status).toBe(201);

    const afterImport = await request(app)
      .get('/api/onboarding/status')
      .set('Authorization', `Bearer ${token}`)
      .set('x-require-auth-test', 'true');
    expect(afterImport.body.guides.linkedin.autoSteps.leads).toBe(true);
    expect(afterImport.body.guides.linkedin.steps.leads).toBe(true);
    // Step 1 (connect) is still incomplete so activeStep opens at 1
    expect(afterImport.body.guides.linkedin.activeStep).toBe(1);
    expect(afterImport.body.nav.completedCount).toBe(1);

    // 6. Completing remaining LinkedIn steps manually hides nav chip and marks guide complete
    for (const stepKey of ['connect', 'send', 'history']) {
      await request(app)
        .post('/api/onboarding/complete')
        .set('Authorization', `Bearer ${token}`)
        .set('x-require-auth-test', 'true')
        .send({ guide: 'linkedin', stepKey });
    }
    const completeStatus = await request(app)
      .get('/api/onboarding/status')
      .set('Authorization', `Bearer ${token}`)
      .set('x-require-auth-test', 'true');
    expect(completeStatus.body.guides.linkedin.completedCount).toBe(4);
    expect(completeStatus.body.guides.linkedin.isComplete).toBe(true);
    expect(completeStatus.body.guides.email.completedCount).toBe(0);
    expect(completeStatus.body.guides.email.totalCount).toBe(6);
    expect(completeStatus.body.guides.email.order).toEqual(['sender', 'domain', 'webhook', 'recipients', 'compose', 'tracking']);
    expect(completeStatus.body.nav.isComplete).toBe(true);
    expect(completeStatus.body.nav.showChip).toBe(false);
    expect(completeStatus.body.nav.label).toBe('Onboarding');

    // 7. Email onboarding tracks domain & webhook steps separately out of 6
    await request(app)
      .post('/api/onboarding/complete')
      .set('Authorization', `Bearer ${token}`)
      .set('x-require-auth-test', 'true')
      .send({ guide: 'email', stepKey: 'domain' });
    await request(app)
      .post('/api/onboarding/complete')
      .set('Authorization', `Bearer ${token}`)
      .set('x-require-auth-test', 'true')
      .send({ guide: 'email', stepKey: 'webhook' });

    const emailStepStatus = await request(app)
      .get('/api/onboarding/status?guide=email')
      .set('Authorization', `Bearer ${token}`)
      .set('x-require-auth-test', 'true');
    expect(emailStepStatus.body.guides.email.steps.domain).toBe(true);
    expect(emailStepStatus.body.guides.email.steps.webhook).toBe(true);
    expect(emailStepStatus.body.guides.email.completedCount).toBe(2);
    expect(emailStepStatus.body.nav.totalCount).toBe(6);
    expect(emailStepStatus.body.nav.completedCount).toBe(2);
    expect(emailStepStatus.body.nav.showChip).toBe(true);
  });

  test('default seeded user logs in with jigar.shah@mettlebyte.com and same password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'jigar.shah@mettlebyte.com', password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('jigar.shah@mettlebyte.com');
    expect(res.body.user.name).toBe('Jigar Shah');
    expect(res.body.token).toBeTruthy();
  });
});
