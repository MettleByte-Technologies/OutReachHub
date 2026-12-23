// ── Shared Outreach Hub Auth & Route Guard ──

const Auth = {
  getUser() {
    try {
      const stored = localStorage.getItem('auth_user');
      if (stored) return JSON.parse(stored);
    } catch { }
    return null;
  },

  getToken() {
    return localStorage.getItem('auth_token') || '';
  },

  setUser(user, token) {
    if (user) localStorage.setItem('auth_user', JSON.stringify(user));
    if (token) localStorage.setItem('auth_token', token);
  },

  clear() {
    localStorage.removeItem('auth_user');
    localStorage.removeItem('auth_token');
    // Clear cookie
    document.cookie = 'auth_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; SameSite=Lax';
  },

  async checkAuth() {
    const isAuthPage = window.location.pathname.endsWith('/login.html') ||
      window.location.pathname.endsWith('/login') ||
      window.location.pathname.endsWith('/register.html') ||
      window.location.pathname.endsWith('/register') ||
      window.location.pathname.endsWith('/forgot-password.html') ||
      window.location.pathname.endsWith('/forgot-password') ||
      window.location.pathname.endsWith('/reset-password.html') ||
      window.location.pathname.endsWith('/reset-password');

    const isPublicPage = window.location.pathname === '/' ||
      window.location.pathname.endsWith('/terms.html') ||
      window.location.pathname.endsWith('/terms') ||
      window.location.pathname.endsWith('/privacy.html') ||
      window.location.pathname.endsWith('/privacy') ||
      window.location.pathname.endsWith('/landing.html') ||
      window.location.pathname.endsWith('/landing') ||
      window.location.pathname.endsWith('/faq.html') ||
      window.location.pathname.endsWith('/faq');

    const token = this.getToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      const res = await fetch('/api/auth/me', { headers });
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          this.setUser(data.user, token);
          this.updateNav(data.user);
          this.toggleAuthElements(true);

          // If user is already logged in and visits login page, forward to home
          if (isAuthPage) {
            window.location.replace('/home.html');
            return data.user;
          }
          if (window.HubOnboarding && typeof window.HubOnboarding.maybeAutoOpen === 'function') {
            window.HubOnboarding.maybeAutoOpen(data.user);
          }
          if (window.HubOnboarding && typeof window.HubOnboarding.refreshNavProgress === 'function') {
            window.HubOnboarding.refreshNavProgress();
          }
          return data.user;
        }
      }
    } catch (e) {
      console.warn('Auth check error:', e);
    }

    // Unauthenticated
    this.clear();
    this.toggleAuthElements(false);
    if (!isAuthPage && !isPublicPage) {
      const redirect = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.replace(`/login.html?redirect=${redirect}`);
    }
    return null;
  },

  toggleAuthElements(isAuthed) {
    document.querySelectorAll('[data-auth-only]').forEach(el => {
      el.style.display = isAuthed ? '' : 'none';
    });
    document.querySelectorAll('[data-guest-only]').forEach(el => {
      el.style.display = isAuthed ? 'none' : '';
    });
  },

  updateNav(user) {
    const avatarEl = document.getElementById('nav-avatar');
    const nameEl = document.getElementById('nav-user-name');
    const menuNameEl = document.getElementById('menu-user-name');
    const menuEmailEl = document.getElementById('menu-user-email');

    if (avatarEl && user && user.name) {
      avatarEl.textContent = user.name.charAt(0).toUpperCase();
    }
    if (nameEl && user && user.name) {
      nameEl.textContent = user.name;
    }
    if (menuNameEl && user && user.name) {
      menuNameEl.textContent = user.name;
    }
    if (menuEmailEl && user && user.email) {
      menuEmailEl.textContent = user.email;
    }
  },

  async logout() {
    try {
      const token = this.getToken();
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch { }
    this.clear();
    window.location.replace('/');
  },

  showChangePasswordModal() {
    // Remove existing modal if any
    const existing = document.getElementById('change-pw-modal');
    if (existing) existing.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'change-pw-modal';
    backdrop.style.cssText = 'position:fixed;inset:0;background:rgba(14,21,19,0.45);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:20px;z-index:9999;';
    backdrop.innerHTML = `
      <div style="background:var(--surface);border:1px solid var(--line);border-radius:16px;box-shadow:0 16px 40px rgba(0,0,0,0.12);width:100%;max-width:420px;padding:28px;">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:20px;">
          <div style="width:40px;height:40px;border-radius:10px;background:var(--soft);color:var(--brand);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          </div>
          <h3 style="font-family:var(--font-heading);font-size:18px;font-weight:700;color:var(--ink);margin:0;">Change password</h3>
          <button id="change-pw-close" style="margin-left:auto;background:none;border:none;cursor:pointer;color:var(--mute);padding:4px;" aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <div id="change-pw-alert" style="display:none;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:14px;"></div>

        <form id="change-pw-form">
          <div style="margin-bottom:14px;">
            <label style="display:block;font-size:13px;font-weight:600;color:var(--ink);margin-bottom:6px;">Current password</label>
            <div style="position:relative;display:flex;align-items:center;">
              <input id="cp-current" type="password" placeholder="Enter current password" style="width:100%;padding:10px 40px 10px 12px;border:1px solid var(--line);border-radius:8px;font-size:14px;font-family:inherit;color:var(--ink);background:var(--surface);box-sizing:border-box;" />
              <button type="button" onclick="this.previousElementSibling.type=this.previousElementSibling.type==='password'?'text':'password'" style="position:absolute;right:10px;background:none;border:none;cursor:pointer;color:var(--mute);padding:2px;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </div>
          <div style="margin-bottom:14px;">
            <label style="display:block;font-size:13px;font-weight:600;color:var(--ink);margin-bottom:6px;">New password</label>
            <div style="position:relative;display:flex;align-items:center;">
              <input id="cp-new" type="password" placeholder="At least 6 characters" style="width:100%;padding:10px 40px 10px 12px;border:1px solid var(--line);border-radius:8px;font-size:14px;font-family:inherit;color:var(--ink);background:var(--surface);box-sizing:border-box;" />
              <button type="button" onclick="this.previousElementSibling.type=this.previousElementSibling.type==='password'?'text':'password'" style="position:absolute;right:10px;background:none;border:none;cursor:pointer;color:var(--mute);padding:2px;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </div>
          <div style="margin-bottom:20px;">
            <label style="display:block;font-size:13px;font-weight:600;color:var(--ink);margin-bottom:6px;">Confirm new password</label>
            <div style="position:relative;display:flex;align-items:center;">
              <input id="cp-confirm" type="password" placeholder="Repeat new password" style="width:100%;padding:10px 40px 10px 12px;border:1px solid var(--line);border-radius:8px;font-size:14px;font-family:inherit;color:var(--ink);background:var(--surface);box-sizing:border-box;" />
              <button type="button" onclick="this.previousElementSibling.type=this.previousElementSibling.type==='password'?'text':'password'" style="position:absolute;right:10px;background:none;border:none;cursor:pointer;color:var(--mute);padding:2px;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </div>
          <div style="display:flex;gap:10px;justify-content:flex-end;">
            <button type="button" id="change-pw-cancel" style="padding:9px 18px;border:1px solid var(--line);border-radius:8px;background:transparent;font-size:14px;font-weight:500;font-family:inherit;cursor:pointer;color:var(--ink);">Cancel</button>
            <button type="submit" id="change-pw-submit" style="padding:9px 18px;border:none;border-radius:8px;background:var(--brand);color:#fff;font-size:14px;font-weight:600;font-family:inherit;cursor:pointer;">Save password</button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(backdrop);

    const close = () => backdrop.remove();
    document.getElementById('change-pw-close').addEventListener('click', close);
    document.getElementById('change-pw-cancel').addEventListener('click', close);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });

    document.getElementById('change-pw-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const alertEl = document.getElementById('change-pw-alert');
      const submitBtn = document.getElementById('change-pw-submit');
      const currentPassword = document.getElementById('cp-current').value;
      const newPassword = document.getElementById('cp-new').value;
      const confirmPassword = document.getElementById('cp-confirm').value;

      alertEl.style.display = 'none';

      if (newPassword !== confirmPassword) {
        alertEl.style.cssText = 'display:block;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:14px;background:#fbe4e2;color:#b3261e;';
        alertEl.textContent = 'New passwords do not match.';
        return;
      }
      if (newPassword.length < 6) {
        alertEl.style.cssText = 'display:block;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:14px;background:#fbe4e2;color:#b3261e;';
        alertEl.textContent = 'New password must be at least 6 characters.';
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Saving...';

      try {
        const token = Auth.getToken();
        const res = await fetch('/api/auth/change-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const data = await res.json();

        if (res.ok) {
          alertEl.style.cssText = 'display:block;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:14px;background:#ddf3e5;color:#157a43;';
          alertEl.textContent = 'Password changed successfully!';
          document.getElementById('change-pw-form').style.display = 'none';
          setTimeout(() => close(), 1500);
        } else {
          alertEl.style.cssText = 'display:block;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:14px;background:#fbe4e2;color:#b3261e;';
          alertEl.textContent = data.error || 'Something went wrong.';
          submitBtn.disabled = false;
          submitBtn.textContent = 'Save password';
        }
      } catch {
        alertEl.style.cssText = 'display:block;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:14px;background:#fbe4e2;color:#b3261e;';
        alertEl.textContent = 'Network error. Please try again.';
        submitBtn.disabled = false;
        submitBtn.textContent = 'Save password';
      }
    });
  }
};

// Protect page and run auth check on load
document.addEventListener('DOMContentLoaded', () => {
  Auth.checkAuth();

  // Profile dropdown toggle
  const dropdownEl = document.getElementById('hub-profile-dropdown');
  const triggerEl = document.getElementById('hub-profile-trigger');
  const logoutBtn = document.getElementById('nav-logout-btn');

  if (triggerEl && dropdownEl) {
    triggerEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = dropdownEl.classList.toggle('open');
      triggerEl.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    document.addEventListener('click', (e) => {
      if (!dropdownEl.contains(e.target)) {
        dropdownEl.classList.remove('open');
        triggerEl.setAttribute('aria-expanded', 'false');
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && dropdownEl.classList.contains('open')) {
        dropdownEl.classList.remove('open');
        triggerEl.setAttribute('aria-expanded', 'false');
      }
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => Auth.logout());
  }

  if (window.HubOnboarding && typeof window.HubOnboarding.mountNavTriggers === 'function') {
    window.HubOnboarding.mountNavTriggers();
  }
});

// ── Custom Design System Modal Popup ──
const HubModal = {
  create() {
    let backdrop = document.getElementById('hub-modal-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'hub-modal-backdrop';
      backdrop.className = 'hub-modal-backdrop';
      backdrop.innerHTML = `
        <div class="hub-modal-card" role="dialog" aria-modal="true">
          <div class="hub-modal-header">
            <div class="hub-modal-icon" id="hub-modal-icon"></div>
            <div>
              <h3 class="hub-modal-title" id="hub-modal-title"></h3>
            </div>
          </div>
          <p class="hub-modal-message" id="hub-modal-message"></p>
          <div class="hub-modal-actions">
            <button type="button" class="btn-secondary" id="hub-modal-cancel">Cancel</button>
            <button type="button" class="btn-primary" id="hub-modal-confirm">Confirm</button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);
    }
    return backdrop;
  },

  confirm({
    title = 'Confirm action',
    message = '',
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    type = 'primary', // 'primary' | 'linkedin' | 'danger' | 'email'
  } = {}) {
    return new Promise(resolve => {
      const backdrop = this.create();
      const titleEl = document.getElementById('hub-modal-title');
      const msgEl = document.getElementById('hub-modal-message');
      const iconEl = document.getElementById('hub-modal-icon');
      const cancelBtn = document.getElementById('hub-modal-cancel');
      const confirmBtn = document.getElementById('hub-modal-confirm');

      titleEl.textContent = title;
      msgEl.textContent = message;

      const effectiveType = (type === 'primary' || type === 'info' || !type) && /^\/(index\.html|tracking\.html)?$/.test(window.location.pathname) ? 'email' : type;
      iconEl.className = `hub-modal-icon icon-${effectiveType}`;
      confirmBtn.className = `btn-primary ${effectiveType === 'linkedin' ? 'btn-linkedin' : (effectiveType === 'danger' ? 'btn-danger' : (effectiveType === 'email' ? 'btn-email' : ''))}`;
      confirmBtn.textContent = confirmText;
      cancelBtn.textContent = cancelText;
      cancelBtn.style.display = 'inline-flex';

      if (type === 'linkedin') {
        iconEl.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z"/></svg>`;
      } else if (type === 'danger') {
        iconEl.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
      } else if (type === 'email') {
        iconEl.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>`;
      } else {
        iconEl.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`;
      }

      function cleanup(res) {
        backdrop.classList.remove('open');
        cancelBtn.removeEventListener('click', onCancel);
        confirmBtn.removeEventListener('click', onConfirm);
        document.removeEventListener('keydown', onKey);
        backdrop.removeEventListener('click', onBackdrop);
        resolve(res);
      }

      function onCancel() { cleanup(false); }
      function onConfirm() { cleanup(true); }
      function onKey(e) { if (e.key === 'Escape') cleanup(false); }
      function onBackdrop(e) { if (e.target === backdrop) cleanup(false); }

      cancelBtn.addEventListener('click', onCancel);
      confirmBtn.addEventListener('click', onConfirm);
      document.addEventListener('keydown', onKey);
      backdrop.addEventListener('click', onBackdrop);

      backdrop.classList.add('open');
      confirmBtn.focus();
    });
  },

  alert({
    title = 'Notice',
    message = '',
    buttonText = 'Got it',
    type = 'primary',
  } = {}) {
    return new Promise(resolve => {
      const backdrop = this.create();
      const titleEl = document.getElementById('hub-modal-title');
      const msgEl = document.getElementById('hub-modal-message');
      const iconEl = document.getElementById('hub-modal-icon');
      const cancelBtn = document.getElementById('hub-modal-cancel');
      const confirmBtn = document.getElementById('hub-modal-confirm');

      titleEl.textContent = title;
      msgEl.textContent = message;
      cancelBtn.style.display = 'none';

      const effectiveType = (type === 'primary' || type === 'info' || !type) && /^\/(index\.html|tracking\.html)?$/.test(window.location.pathname) ? 'email' : type;
      iconEl.className = `hub-modal-icon icon-${effectiveType}`;
      confirmBtn.className = `btn-primary ${effectiveType === 'danger' ? 'btn-danger' : (effectiveType === 'linkedin' ? 'btn-linkedin' : (effectiveType === 'email' ? 'btn-email' : ''))}`;
      confirmBtn.textContent = buttonText;

      iconEl.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;

      function cleanup() {
        backdrop.classList.remove('open');
        confirmBtn.removeEventListener('click', onConfirm);
        document.removeEventListener('keydown', onKey);
        backdrop.removeEventListener('click', onBackdrop);
        resolve(true);
      }

      function onConfirm() { cleanup(); }
      function onKey(e) { if (e.key === 'Escape' || e.key === 'Enter') cleanup(); }
      function onBackdrop(e) { if (e.target === backdrop) cleanup(); }

      confirmBtn.addEventListener('click', onConfirm);
      document.addEventListener('keydown', onKey);
      backdrop.addEventListener('click', onBackdrop);

      backdrop.classList.add('open');
      confirmBtn.focus();
    });
  }
};

window.Auth = Auth;
window.HubModal = HubModal;

// ── Always-Accessible Onboarding Walkthrough ──
const HubOnboarding = {
  steps: [
    {
      number: '01',
      label: '01 Connect',
      badge: 'Step 01 of 05 · Connection setup',
      title: 'Connect LinkedIn',
      goToLabel: 'Connection setup',
      description: 'Connect your LinkedIn account through Unipile so Outreach Hub can safely send connection requests, direct messages, and lead searches on your behalf.',
      checklist: [
        'Create an account on Unipile and copy your Unipile API Key.',
        'Open the LinkedIn page and click the blue "Connect LinkedIn" button in the top-right banner.',
        'Enter your Unipile API Key in the popup and click "Continue to Connect".',
        'Complete your LinkedIn login—your Account ID is fetched automatically and your status turns green ("LinkedIn Connected").'
      ],
      actionLabel: 'Go to Connection setup',
      actionHref: '/linkedin.html?tab=tab-queue',
    },
    {
      number: '02',
      label: '02 Import',
      badge: 'Step 02 of 05 · Path A (Already have leads)',
      title: 'Import Existing Leads',
      goToLabel: 'Queue and automation',
      description: 'Already have a list of prospects in a spreadsheet? Upload your CSV or Excel file directly and skip Step 03.',
      checklist: [
        'Open the "Queue and automation" tab on the LinkedIn page.',
        'Prepare your lead sheet in .csv or .xlsx format containing LinkedIn profile or company URLs.',
        'Write your company outreach message in the Direct Message field.',
        'Click "Import profiles" — your leads will appear in Active Queue (duplicates & already-sent profiles are skipped automatically).'
      ],
      actionLabel: 'Go to Queue and automation',
      actionHref: '/linkedin.html?tab=tab-queue',
      altActionLabel: 'Skip to Step 04 (Manage Queue)',
      altStepIndex: 3,
    },
    {
      number: '03',
      label: '03 Find Leads',
      badge: 'Step 03 of 05 · Path B (Collect new leads from LinkedIn)',
      title: 'Find Leads on LinkedIn',
      goToLabel: 'Get lead from LinkedIn',
      description: 'No lead spreadsheet yet? Copy any LinkedIn search URL and let Outreach Hub collect matching prospects for you via Unipile.',
      checklist: [
        'Open LinkedIn, search for your target audience (People, Posts, Companies, Jobs, or Sales Navigator), and apply your filters.',
        'Copy the search URL from your browser and paste it into the "Get lead from LinkedIn" tab.',
        'Choose your category (for "All" URLs) and maximum leads, then click "Find leads".',
        'Review the discovered leads and click "Add selected to queue" (or Export CSV).'
      ],
      actionLabel: 'Go to Get lead from LinkedIn',
      actionHref: '/lead-finder?tab=tab-linkedin',
    },
    {
      number: '04',
      label: '04 Queue & Auto',
      badge: 'Step 04 of 05 · Queue & Automation',
      title: 'Manage Queue & Automation',
      goToLabel: 'Queue and automation',
      description: 'Send connection requests and company direct messages one by one, or turn on safe daily automation.',
      checklist: [
        'Review your pending targets and current status in the Active Queue table.',
        'Click "Send request" on any lead to send an individual request immediately.',
        'Or click "Start automation" to send automatically with a safe 15/day cap and randomized 6–12 minute intervals.',
        'Monitor the daily progress bar and countdown timer anytime.'
      ],
      actionLabel: 'Go to Queue and automation',
      actionHref: '/linkedin.html?tab=tab-queue',
    },
    {
      number: '05',
      label: '05 History',
      badge: 'Step 05 of 05 · Outreach history',
      title: 'Track Outreach History',
      goToLabel: 'Outreach history',
      description: 'Keep a permanent log of every invitation and message sent so your team never messages the same person twice.',
      checklist: [
        'Open the "Outreach history" tab to view all sent connection requests and company messages.',
        'Search by name, LinkedIn URL, or slug, and filter by type or status.',
        'Click "Sync statuses" to check LinkedIn for newly accepted invitations and reads.',
        'Use "Clean up requests older than 3 weeks" anytime to keep pending invites healthy.'
      ],
      actionLabel: 'Go to Outreach history',
      actionHref: '/linkedin.html?tab=tab-history',
    },
  ],
  currentIndex: 0,

  ensureModal() {
    let backdrop = document.getElementById('hub-onboarding-backdrop');
    if (backdrop) return backdrop;

    backdrop = document.createElement('div');
    backdrop.id = 'hub-onboarding-backdrop';
    backdrop.className = 'hub-modal-backdrop';
    backdrop.innerHTML = `
      <div class="hub-modal-card hub-onb-card" role="dialog" aria-modal="true" aria-labelledby="hub-onb-title">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:12px;">
          <div>
            <h3 class="hub-modal-title" id="hub-onb-title">Start your LinkedIn outreach journey</h3>
            <p style="margin:2px 0 0; font-size:13px; color:var(--mute);">Follow these simple steps to connect LinkedIn, find leads, and manage your outreach.</p>
          </div>
          <button type="button" id="hub-onb-close-x" class="btn-secondary" style="padding:4px 10px; font-size:13px;" aria-label="Close onboarding">✕</button>
        </div>

        <div class="hub-onb-steps-bar" id="hub-onb-pills"></div>

        <div class="hub-onb-body">
          <span class="hub-onb-step-badge" id="hub-onb-badge"></span>
          <h4 class="hub-onb-step-heading" id="hub-onb-heading"></h4>
          <p class="hub-onb-step-desc" id="hub-onb-desc"></p>
          <ul class="hub-onb-checklist" id="hub-onb-checklist"></ul>
        </div>

        <div class="hub-onb-footer">
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <a id="hub-onb-action-link" href="/linkedin.html" class="btn-secondary" style="text-decoration:none; font-size:13px; padding:7px 12px;"></a>
            <button type="button" id="hub-onb-alt-btn" class="btn-secondary" style="display:none; font-size:12px; padding:7px 10px;"></button>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn-secondary" id="hub-onb-prev">Previous</button>
            <button type="button" class="btn-primary" id="hub-onb-next">Next</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    document.getElementById('hub-onb-close-x').addEventListener('click', () => this.close());
    document.getElementById('hub-onb-prev').addEventListener('click', () => {
      if (this.currentIndex > 0) this.renderStep(this.currentIndex - 1);
    });
    document.getElementById('hub-onb-next').addEventListener('click', () => {
      if (this.currentIndex < this.steps.length - 1) {
        this.renderStep(this.currentIndex + 1);
      } else {
        this.close();
      }
    });
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && backdrop.classList.contains('open')) {
        this.close();
      }
    });

    return backdrop;
  },

  renderStep(index) {
    this.currentIndex = Math.max(0, Math.min(this.steps.length - 1, index));
    const step = this.steps[this.currentIndex];

    const pillsEl = document.getElementById('hub-onb-pills');
    pillsEl.innerHTML = '';
    this.steps.forEach((s, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hub-onb-step-pill${idx === this.currentIndex ? ' active' : ''}`;
      btn.textContent = s.label;
      btn.addEventListener('click', () => this.renderStep(idx));
      pillsEl.appendChild(btn);
    });

    document.getElementById('hub-onb-badge').textContent = step.badge;
    document.getElementById('hub-onb-heading').textContent = step.title;
    document.getElementById('hub-onb-desc').textContent = step.description;

    const listEl = document.getElementById('hub-onb-checklist');
    listEl.innerHTML = '';
    step.checklist.forEach(item => {
      const li = document.createElement('li');
      li.textContent = item;
      listEl.appendChild(li);
    });

    const actionEl = document.getElementById('hub-onb-action-link');
    actionEl.textContent = step.actionLabel;
    actionEl.href = step.actionHref;

    const altBtn = document.getElementById('hub-onb-alt-btn');
    if (altBtn) {
      if (step.altActionLabel && Number.isInteger(step.altStepIndex)) {
        altBtn.style.display = 'inline-flex';
        altBtn.textContent = step.altActionLabel;
        altBtn.onclick = () => this.renderStep(step.altStepIndex);
      } else {
        altBtn.style.display = 'none';
        altBtn.onclick = null;
      }
    }

    const prevBtn = document.getElementById('hub-onb-prev');
    const nextBtn = document.getElementById('hub-onb-next');
    prevBtn.disabled = this.currentIndex === 0;
    nextBtn.textContent = this.currentIndex === this.steps.length - 1 ? 'Done' : 'Next';
  },

  open(stepIndex = 0) {
    const backdrop = this.ensureModal();
    this.renderStep(stepIndex);
    backdrop.classList.add('open');
  },

  close() {
    const backdrop = document.getElementById('hub-onboarding-backdrop');
    if (backdrop) backdrop.classList.remove('open');
    const user = Auth.getUser();
    if (user && user.id) {
      try {
        localStorage.setItem(`outreach_onboarding_seen_${user.id}`, '1');
      } catch { }
    }
  },

  maybeAutoOpen() {
    // Dedicated full-page /onboarding.html handles first-login walkthrough
  },

  detectCurrentPageGuide() {
    const pathname = window.location.pathname;
    if (pathname.endsWith('/index.html') || pathname.endsWith('/email') || pathname.endsWith('/tracking.html') || pathname.endsWith('/tracking')) {
      return 'email';
    }
    if (pathname.endsWith('/linkedin.html') || pathname.endsWith('/linkedin')) {
      return 'linkedin';
    }
    return null;
  },

  async refreshNavProgress(preferredGuide = null) {
    try {
      const guide = preferredGuide || this.detectCurrentPageGuide();
      const qs = guide ? `?guide=${encodeURIComponent(guide)}` : '';
      const token = Auth.getToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`/api/onboarding/status${qs}`, { headers });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && data.nav) {
        this.applyNavStatus(data.nav, data);
      }
      return data;
    } catch {
      return null;
    }
  },

  async completeStep(guide, stepKey) {
    try {
      const token = Auth.getToken();
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      const res = await fetch('/api/onboarding/complete', {
        method: 'POST',
        headers,
        body: JSON.stringify({ guide, stepKey }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && data.nav) {
        this.applyNavStatus(data.nav, data);
      }
      return data;
    } catch {
      return null;
    }
  },

  applyNavStatus(nav, fullData = null) {
    const labelEl = document.getElementById('nav-onboarding-label');
    const chipEl = document.getElementById('nav-onboarding-chip');
    const btnEl = document.getElementById('nav-onboarding-btn');
    const menuLabelEl = document.getElementById('menu-onboarding-label');

    if (!nav) return;

    if (nav.isComplete || !nav.showChip) {
      if (labelEl) labelEl.textContent = 'Onboarding';
      if (chipEl) {
        chipEl.style.display = 'none';
        chipEl.textContent = '';
      }
      if (btnEl) btnEl.title = 'Onboarding guide (Complete)';
      if (menuLabelEl) menuLabelEl.textContent = 'Onboarding guide';
    } else {
      if (labelEl) labelEl.textContent = 'Resume';
      if (chipEl) {
        chipEl.textContent = `${nav.completedCount}/${nav.totalCount || 4}`;
        chipEl.style.display = 'inline-flex';
      }
      if (btnEl) btnEl.title = `Resume onboarding (${nav.completedCount}/${nav.totalCount || 4} steps)`;
      if (menuLabelEl) menuLabelEl.textContent = `Resume onboarding (${nav.completedCount}/${nav.totalCount || 4})`;
    }

    const total = Number(nav.totalCount || 4);
    const completed = Number(nav.completedCount || 0);
    const remaining = Math.max(0, total - completed);
    const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
    const guideType = nav.guide || this.detectCurrentPageGuide();
    const guideLabel = guideType === 'linkedin' || total === 4 ? 'LinkedIn Setup' : (guideType === 'email' || total === 6 ? 'Email Setup' : 'Setup');
    const cardTitle = document.getElementById('nav-onb-title');
    const cardBar = document.getElementById('nav-onb-bar');
    const cardSub = document.getElementById('nav-onb-sub');
    if (cardTitle) cardTitle.textContent = `${guideLabel} ${completed}/${total}`;
    if (cardBar) cardBar.style.width = `${pct}%`;
    if (cardSub) cardSub.textContent = remaining > 0 ? `${remaining} step${remaining === 1 ? '' : 's'} left · Resume` : 'Onboarding complete';

    const liObj = fullData?.guides?.linkedin || fullData?.linkedin;
    const emObj = fullData?.guides?.email || fullData?.email;
    const hoverText = (liObj && emObj)
      ? `LinkedIn: ${liObj.completedCount ?? 0}/${liObj.totalCount ?? 4} · Email: ${emObj.completedCount ?? 0}/${emObj.totalCount ?? 6}`
      : `${guideLabel}: ${completed}/${total}`;
    document.querySelectorAll('#nav-onboarding-btn, #home-onboarding-btn, a[href*="onboarding"]').forEach((el) => {
      el.title = hoverText;
    });
  },

  mountStepContextBanner() {
    try {
      const params = new URLSearchParams(window.location.search);
      const guide = params.get('onb_guide');
      const stepNum = Number(params.get('onb_step') || 0);
      const pathname = window.location.pathname;

      // Auto-mark history / tracking visits even when navigating directly without ?onb_step
      if ((pathname.endsWith('/linkedin.html') || pathname.endsWith('/linkedin')) && params.get('tab') === 'tab-history') {
        this.completeStep('linkedin', 'history');
      }
      if (pathname.endsWith('/tracking.html') || pathname.endsWith('/tracking')) {
        this.completeStep('email', 'tracking');
      }

      if (!guide || !stepNum || document.getElementById('hub-onb-context-banner')) return;

      const defaultLabels = {
        linkedin: {
          1: 'Connect your LinkedIn account',
          2: 'Import your leads',
          3: 'Run your queue',
          4: 'Track your outreach',
        },
        email: {
          1: 'Configure your Resend API key',
          2: 'Verify your domain in Resend',
          3: 'Set up Resend webhook',
          4: 'Load your recipients',
          5: 'Compose & send emails',
          6: 'Track opens, clicks & delivery',
        },
      };

      const cleanGuide = guide === 'email' ? 'email' : 'linkedin';
      const totalSteps = Number(params.get('onb_total')) || (cleanGuide === 'email' ? 6 : 4);
      const label = params.get('onb_label') || (defaultLabels[cleanGuide] && defaultLabels[cleanGuide][stepNum]) || 'Onboarding step';
      const mainContainer = document.querySelector('main.hub-page-container') || document.querySelector('main');
      if (!mainContainer) return;

      const banner = document.createElement('div');
      banner.id = 'hub-onb-context-banner';
      banner.className = `hub-onb-context-banner${cleanGuide === 'email' ? ' email-context' : ''}`;
      banner.innerHTML = `
        <div class="hub-onb-context-left">
          <span class="hub-onb-context-badge">Step ${stepNum} of ${totalSteps}</span>
          <strong>${label.replace(/[<>&]/g, '')}</strong>
        </div>
        <div class="hub-onb-context-actions">
          <a href="/onboarding.html?track=${cleanGuide}" class="hub-onb-back-link">← Back to guide</a>
          <button type="button" id="hub-onb-banner-close" class="btn-secondary" style="padding:2px 8px; font-size:12px;" aria-label="Hide step banner">✕</button>
        </div>
      `;

      mainContainer.insertBefore(banner, mainContainer.firstChild);
      const closeBtn = document.getElementById('hub-onb-banner-close');
      if (closeBtn) {
        closeBtn.addEventListener('click', () => banner.remove());
      }
    } catch { }
  },

  mountNavTriggers() {
    const isOnboardingPage = window.location.pathname.endsWith('/onboarding.html') ||
      window.location.pathname.endsWith('/onboarding');
    const navLinks = document.querySelector('.hub-nav-links[data-auth-only]') ||
      document.querySelector('.hub-nav-links:not([data-guest-only])');

    if (navLinks && !document.getElementById('nav-onboarding-btn')) {
      const btn = document.createElement('a');
      btn.id = 'nav-onboarding-btn';
      btn.href = '/onboarding.html';
      btn.className = 'hub-nav-btn-onboarding';
      btn.style.textDecoration = 'none';
      if (isOnboardingPage) {
        btn.style.borderColor = 'var(--brand)';
        btn.style.backgroundColor = 'var(--soft)';
        btn.style.color = 'var(--brand)';
      }
      btn.innerHTML = '<span>?</span><span id="nav-onboarding-label">Onboarding</span><span id="nav-onboarding-chip" class="hub-onb-chip" style="display:none;"></span>';
      navLinks.appendChild(btn);
    }

    const profileMenu = document.getElementById('hub-profile-menu');
    const logoutBtn = document.getElementById('nav-logout-btn');
    if (profileMenu && !document.getElementById('menu-onboarding-btn')) {
      const menuBtn = document.createElement('button');
      menuBtn.id = 'menu-onboarding-btn';
      menuBtn.type = 'button';
      menuBtn.className = 'hub-profile-menu-item';
      menuBtn.innerHTML = `
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
          <line x1="12" y1="17" x2="12.01" y2="17"></line>
        </svg>
        <span id="menu-onboarding-label">Onboarding guide</span>
      `;
      menuBtn.addEventListener('click', () => {
        window.location.href = '/onboarding.html';
      });
      if (logoutBtn && logoutBtn.parentNode === profileMenu) {
        profileMenu.insertBefore(menuBtn, logoutBtn);
      } else {
        profileMenu.appendChild(menuBtn);
      }
    }

    this.mountStepContextBanner();
  }
};

window.HubOnboarding = HubOnboarding;

// Global safety override for native window.alert to always use the design system modal
window.alert = function (message) {
  if (window.HubModal && window.HubModal.alert) {
    window.HubModal.alert({ title: 'Notice', message: String(message), type: 'primary' });
  } else {
    console.warn('Alert:', message);
  }
};


// ── Sidebar Icons & Bottom Onboarding Pin ────────────────────────────────────
(function enhanceSidebarNav() {
  const icons = {
    '/home.html': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
    '/index.html': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>',
    '/campaigns.html': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
    '/linkedin.html': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>',
    '/leads.html': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
  };

  const navLinks = document.querySelector('.hub-nav-links');
  if (navLinks) {
    navLinks.querySelectorAll('a[href="/campaigns.html"]').forEach((el) => el.remove());
  }

  document.querySelectorAll('.hub-nav-item').forEach((link) => {
    const href = link.getAttribute('href');
    if (href && icons[href] && !link.querySelector('svg')) {
      link.insertAdjacentHTML('afterbegin', icons[href]);
    }
  });

  function pinOnboardingCard() {
    const navRight = document.querySelector('.hub-nav-right');
    const profileDrop = document.getElementById('hub-profile-dropdown');
    const onbLink = document.querySelector('.hub-nav-links a[href*="onboarding"], .hub-nav-right a[href*="onboarding"], #hub-onboarding-nav-btn, #nav-onboarding-btn');
    if (!navRight || !profileDrop || !onbLink) return;

    const text = onbLink.textContent.trim();
    const parts = text.match(/(\d+)\s*\/\s*(\d+)/);
    if (onbLink.dataset.pinnedCard === '1' && (!parts || onbLink.dataset.pinnedCount === `${parts[1]}/${parts[2]}`)) return;

    const completed = parts ? Number(parts[1]) : 0;
    const total = parts ? Number(parts[2]) : 4;
    const remaining = Math.max(0, total - completed);
    const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;

    onbLink.dataset.pinnedCard = '1';
    if (parts) onbLink.dataset.pinnedCount = `${completed}/${total}`;
    profileDrop.style.marginTop = '0';
    onbLink.style.cssText = 'display:block; margin-top:auto; margin-bottom:10px; padding:12px 14px; background:#e6f4f0; border-radius:12px; text-decoration:none; color:var(--ink); border:none;';
    onbLink.innerHTML = `
      <div id="nav-onb-title" style="font-weight:700; font-size:13px; margin-bottom:8px;">Setup ${parts ? `${completed}/${total}` : ''}</div>
      <div style="height:6px; background:#d1e7e0; border-radius:999px; overflow:hidden; margin-bottom:8px;">
        <div id="nav-onb-bar" style="height:100%; width:${pct}%; background:#0f766e; border-radius:999px;"></div>
      </div>
      <div id="nav-onb-sub" style="font-size:12.5px; font-weight:600; color:#0f766e; text-decoration:underline;">${parts ? (remaining > 0 ? `${remaining} step${remaining === 1 ? '' : 's'} left · Resume` : 'Onboarding complete') : 'Resume onboarding'}</div>
    `;
    navRight.insertBefore(onbLink, profileDrop);
  }

  pinOnboardingCard();
  const navRightEl = document.querySelector('.hub-nav-right');
  if (navRightEl && typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver(() => pinOnboardingCard());
    obs.observe(navRightEl, { childList: true, subtree: true });
  }
})();
