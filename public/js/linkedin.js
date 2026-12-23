// ── Custom Design System Modal Fallback (ensures HubModal is always available) ──
if (!window.HubModal) {
  window.HubModal = {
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
              <div><h3 class="hub-modal-title" id="hub-modal-title"></h3></div>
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
    confirm({ title = 'Confirm action', message = '', confirmText = 'Confirm', cancelText = 'Cancel', type = 'primary' }) {
      return new Promise(resolve => {
        const backdrop = this.create();
        const titleEl = document.getElementById('hub-modal-title');
        const msgEl = document.getElementById('hub-modal-message');
        const iconEl = document.getElementById('hub-modal-icon');
        const cancelBtn = document.getElementById('hub-modal-cancel');
        const confirmBtn = document.getElementById('hub-modal-confirm');

        titleEl.textContent = title;
        msgEl.textContent = message;
        iconEl.className = `hub-modal-icon icon-${type}`;
        confirmBtn.className = `btn-primary ${type === 'linkedin' ? 'btn-linkedin' : (type === 'danger' ? 'btn-danger' : (type === 'email' ? 'btn-email' : ''))}`;
        confirmBtn.textContent = confirmText;
        cancelBtn.textContent = cancelText;
        cancelBtn.style.display = 'inline-flex';

        if (type === 'linkedin') {
          iconEl.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z"/></svg>`;
        } else if (type === 'danger') {
          iconEl.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
        } else {
          iconEl.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
        }

        function done(val) {
          backdrop.classList.remove('open');
          cancelBtn.onclick = null;
          confirmBtn.onclick = null;
          resolve(val);
        }
        cancelBtn.onclick = () => done(false);
        confirmBtn.onclick = () => done(true);
        backdrop.classList.add('open');
        confirmBtn.focus();
      });
    },
    alert({ title = 'Notice', message = '', buttonText = 'Got it', type = 'primary' }) {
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
        iconEl.className = `hub-modal-icon icon-${type}`;
        confirmBtn.className = `btn-primary ${type === 'danger' ? 'btn-danger' : (type === 'linkedin' ? 'btn-linkedin' : '')}`;
        confirmBtn.textContent = buttonText;
        iconEl.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;

        function done() {
          backdrop.classList.remove('open');
          confirmBtn.onclick = null;
          resolve(true);
        }
        confirmBtn.onclick = () => done();
        backdrop.classList.add('open');
        confirmBtn.focus();
      });
    }
  };
}

const uploadForm = document.getElementById('upload-form');
const message = document.getElementById('message');
const requestBody = document.getElementById('requests');
const emptyMessage = document.getElementById('empty');
const cooldownMessage = document.getElementById('cooldown');
let nextAvailableAt = null;

function showMessage(text, kind) {
  message.textContent = text;
  message.className = `message ${kind || ''}`;
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));
}

async function api(url, options) {
  const response = await fetch(url, options);
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('The LinkedIn API is not loaded. Restart the server and reload this page.');
  }
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'Request failed');
    error.retryAfterSeconds = result.retryAfterSeconds;
    throw error;
  }
  return result;
}

// ── Tab Navigation ────────────────────────────────────────────────────────────
const tabButtons = document.querySelectorAll('.tab-btn');
const tabPanes = document.querySelectorAll('.tab-pane');

function activateTab(targetId) {
  const targetBtn = Array.from(tabButtons).find(b => b.dataset.tab === targetId);
  const pane = document.getElementById(targetId);
  if (!targetBtn || !pane) return;

  tabButtons.forEach(b => b.classList.remove('active'));
  tabPanes.forEach(p => p.classList.remove('active'));
  targetBtn.classList.add('active');
  pane.classList.add('active');

  if (targetId === 'tab-history') {
    fetchHistory();
    if (window.HubOnboarding && typeof window.HubOnboarding.completeStep === 'function') {
      window.HubOnboarding.completeStep('linkedin', 'history');
    }
  }
}

tabButtons.forEach(btn => {
  btn.addEventListener('click', () => activateTab(btn.dataset.tab));
});

const initialTabParam = new URLSearchParams(window.location.search).get('tab');
if (initialTabParam) {
  activateTab(initialTabParam);
}

let activePendingQueueCount = 0;

function updateStartAutomationButtonState() {
  if (!startAutoBtn) return;
  const companyMsg = companyMsgInput ? companyMsgInput.value.trim() : '';
  const hasPending = activePendingQueueCount > 0;
  const hasMsg = companyMsg.length > 0;

  const isDisconnected = document.getElementById('li-status-text')?.textContent?.includes('Not Connected');

  // Disabled if LinkedIn is not connected, no pending leads in queue, OR company message box is empty
  const shouldDisable = isDisconnected || !hasPending || !hasMsg;
  startAutoBtn.disabled = shouldDisable;

  if (isDisconnected) {
    startAutoBtn.title = 'Please connect your LinkedIn account first before starting automation.';
  } else if (!hasPending) {
    startAutoBtn.title = 'No pending leads in queue to automate.';
  } else if (!hasMsg) {
    startAutoBtn.title = 'Please enter a message in the direct message box before starting automation.';
  } else {
    startAutoBtn.title = '';
  }
}

// ── Active Queue Rendering ───────────────────────────────────────────────────
function renderRequests(requests) {
  requestBody.replaceChildren();
  emptyMessage.style.display = requests.length ? 'none' : 'block';

  // Show "Download updated sheet" button whenever queue has items, hide only when queue is empty
  setDownloadAvailable(requests.length > 0);

  const pendingCount = requests.filter(r => r.status === 'Pending').length;
  activePendingQueueCount = pendingCount;
  updateStartAutomationButtonState();
  const kpiQueued = document.getElementById('kpi-queued');
  if (kpiQueued) kpiQueued.textContent = pendingCount;

  requests.forEach(item => {
    const row = document.createElement('tr');
    const isCompany = item.type === 'company';
    const typeBadge = isCompany
      ? '<span class="type-badge type-company">Company</span>'
      : '<span class="type-badge type-personal">Personal</span>';

    let statusText = item.statusMessage || item.status;
    if (statusText === 'Already sent' || item.status === 'Sent') {
      statusText = 'Sent';
    }
    let details = 'Connection invite';
    if (isCompany) {
      details = item.status === 'Disabled'
        ? '<span class="error-detail">Company disabled message feature</span>'
        : 'Direct company message';
    }
    if (item.status === 'Sent' || item.statusMessage === 'Already sent' || item.alreadySent) {
      details = item.sentAt ? `Sent ${new Date(item.sentAt).toLocaleString()}` : 'Already sent';
    }
    if (item.error) {
      details = `<span class="error-detail">${escapeHtml(item.error)}</span>`;
    } else if (item.sentAt && item.status !== 'Sent') {
      details = `Sent ${new Date(item.sentAt).toLocaleString()}`;
    }

    let action = '—';
    if (item.status === 'Pending') {
      const btnText = isCompany ? 'Send message' : 'Send request';
      action = `<button type="button" class="btn-primary btn-linkedin" data-send="${escapeHtml(item.id)}" data-type="${isCompany ? 'company' : 'personal'}" style="padding: 6px 14px; font-size: 13px;">${btnText}</button>`;
    }

    const statusClass = item.status ? item.status.toLowerCase().replace(/[^a-z]/g, '') : 'pending';

    row.innerHTML = `
      <td>${typeBadge}</td>
      <td><a class="profile-link" href="${escapeHtml(item.profileUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.profileUrl)}</a></td>
      <td><span class="status status-${statusClass}">${escapeHtml(statusText)}</span></td>
      <td style="text-align: right;">${action}</td>`;
    requestBody.appendChild(row);
  });
  updateAvailability();
}

function updateAvailability() {
  const waitMs = nextAvailableAt ? Date.parse(nextAvailableAt) - Date.now() : 0;
  if (waitMs > 0) {
    const totalSec = Math.ceil(waitMs / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    const timeFormatted = mins > 0 ? `${mins} min ${secs} sec` : `${secs}s`;
    cooldownMessage.textContent = `Next manual request available in ${timeFormatted}.`;
    if (!currentAutomationState || !currentAutomationState.isRunning) {
      if (autoCountdown) autoCountdown.textContent = timeFormatted;
    }
  } else {
    cooldownMessage.textContent = 'System ready. Requests can be sent now.';
    if (!currentAutomationState || !currentAutomationState.isRunning) {
      if (autoCountdown) autoCountdown.textContent = '—';
    }
  }
  requestBody.querySelectorAll('[data-send]').forEach(button => {
    button.disabled = waitMs > 0;
  });
}

async function refreshRequests() {
  try {
    const result = await api('/api/linkedin/requests');
    nextAvailableAt = result.nextAvailableAt;
    renderRequests(result.requests);
  } catch (error) {
    console.warn('Queue refresh warning:', error.message);
  }
}

// ── Auto-save Custom Message Draft ───────────────────────────────────────────
const companyMsgInput = document.getElementById('company-message-input');
const SAVED_MSG_KEY = 'linkedin_company_message_draft';
if (companyMsgInput) {
  const savedDraft = localStorage.getItem(SAVED_MSG_KEY);
  if (savedDraft !== null && savedDraft.trim() !== '') {
    companyMsgInput.value = savedDraft;
  }
  companyMsgInput.addEventListener('input', () => {
    localStorage.setItem(SAVED_MSG_KEY, companyMsgInput.value);
    updateStartAutomationButtonState();
  });
}

// ── Upload Form ───────────────────────────────────────────────────────────────
const profileFileInput = document.getElementById('profile-file');
const importBtn = document.getElementById('import-btn');
const dropzoneText = document.getElementById('dropzone-text');

function updateImportButtonState() {
  const file = profileFileInput && profileFileInput.files && profileFileInput.files[0];
  if (importBtn) {
    importBtn.disabled = !file;
  }
  if (dropzoneText) {
    if (file) {
      dropzoneText.innerHTML = `Selected file: <strong>${escapeHtml(file.name)}</strong> (${Math.round(file.size / 1024)} KB)`;
    } else {
      dropzoneText.innerHTML = 'Click to choose or drag & drop <strong>.xlsx</strong> or <strong>.csv</strong>';
    }
  }
}

function setDownloadAvailable(isAvailable) {
  const queueDownloadLink = document.getElementById('queue-download-link');
  if (queueDownloadLink) {
    queueDownloadLink.style.display = isAvailable ? 'inline-flex' : 'none';
  }
}

if (profileFileInput) {
  profileFileInput.addEventListener('change', updateImportButtonState);
  updateImportButtonState();
}

uploadForm.addEventListener('submit', async event => {
  event.preventDefault();
  const file = profileFileInput ? profileFileInput.files[0] : null;
  if (!file) return;

  if (importBtn) importBtn.disabled = true;
  const formData = new FormData();
  formData.append('file', file);
  try {
    const result = await api('/api/linkedin/import', { method: 'POST', body: formData });
    showMessage(result.message, 'success');
    setDownloadAvailable(Boolean(result.hasUpdatedFile));
    // Only reset file picker, preserve the user's custom message
    if (profileFileInput) {
      profileFileInput.value = '';
      updateImportButtonState();
    }
    await refreshRequests();
    fetchHistory();
    if (window.HubOnboarding && typeof window.HubOnboarding.refreshNavProgress === 'function') {
      window.HubOnboarding.refreshNavProgress('linkedin');
    }
  } catch (error) {
    setDownloadAvailable(false);
    showMessage(error.message, 'error');
    updateImportButtonState();
  }
});

// ── Individual Send Button ────────────────────────────────────────────────────
requestBody.addEventListener('click', async event => {
  const button = event.target.closest('[data-send]');
  if (!button) return;
  const profileLink = button.closest('tr').querySelector('.profile-link').href;
  const isCompany = button.dataset.type === 'company';
  const messageText = companyMsgInput ? companyMsgInput.value.trim() : '';

  const confirmed = await window.HubModal.confirm({
    title: isCompany ? 'Send Company Message' : 'Send Connection Request',
    message: isCompany
      ? `Send direct message to company ${profileLink}?`
      : `Send a blank LinkedIn connection request to ${profileLink}?`,
    confirmText: isCompany ? 'Send message' : 'Send request',
    cancelText: 'Cancel',
    type: 'linkedin',
  });

  if (!confirmed) return;

  const originalContent = button.innerHTML;
  button.disabled = true;
  button.classList.add('btn-loading');
  button.innerHTML = '<span class="spinner-inline"></span>Sending…';
  showMessage('Sending LinkedIn request… please wait.', 'pending');

  try {
    await api(`/api/linkedin/requests/${encodeURIComponent(button.dataset.send)}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageText }),
    });
    showMessage(isCompany ? 'Direct message sent to company.' : 'Connection request sent.', 'success');
    fetchHistory();
    if (window.HubOnboarding && typeof window.HubOnboarding.refreshNavProgress === 'function') {
      window.HubOnboarding.refreshNavProgress('linkedin');
    }
  } catch (error) {
    button.disabled = false;
    button.classList.remove('btn-loading');
    button.innerHTML = originalContent;
    showMessage(error.retryAfterSeconds
      ? `${error.message}. Try again in about ${Math.ceil(error.retryAfterSeconds / 60)} minute(s).`
      : error.message, 'error');
  }
  await refreshRequests();
});

document.getElementById('refresh').addEventListener('click', refreshRequests);

const emptyImportBtn = document.getElementById('empty-import-btn');
if (emptyImportBtn) {
  emptyImportBtn.addEventListener('click', () => {
    activateTab('tab-queue');
    if (uploadForm) uploadForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (profileFileInput) profileFileInput.click();
  });
}

const emptyFindLeadsBtn = document.getElementById('empty-find-leads-btn');
if (emptyFindLeadsBtn) {
  emptyFindLeadsBtn.addEventListener('click', () => {
    window.location.href = '/lead-finder?tab=tab-linkedin';
  });
}

const clearQueueBtn = document.getElementById('clear-queue-btn');
if (clearQueueBtn) {
  clearQueueBtn.addEventListener('click', async () => {
    const confirmed = await window.HubModal.confirm({
      title: 'Clear Active Queue',
      message: 'Clear all pending items from the active queue? Permanent outreach history is preserved.',
      confirmText: 'Clear queue',
      cancelText: 'Keep queue',
      type: 'danger',
    });

    if (!confirmed) return;
    try {
      await api('/api/linkedin/requests/clear', { method: 'POST' });
      showMessage('Queue cleared successfully.', 'success');
      setDownloadAvailable(false);
      await refreshRequests();
    } catch (err) {
      showMessage(`Failed to clear queue: ${err.message}`, 'error');
    }
  });
}
window.setInterval(updateAvailability, 1000);
refreshRequests();

// ── Safe Automation Controller ────────────────────────────────────────────────
const startAutoBtn = document.getElementById('start-auto-btn');
const stopAutoBtn = document.getElementById('stop-auto-btn');
const cleanupBtn = document.getElementById('cleanup-btn');
const autoBadge = document.getElementById('auto-badge');
const autoStatusText = document.getElementById('auto-status-text');
const autoSentToday = document.getElementById('auto-sent-today');
const autoCountdown = document.getElementById('auto-countdown');
const autoNextTime = document.getElementById('auto-next-time');
const autoDaytimeIndicator = document.getElementById('auto-daytime-indicator');

let currentAutomationState = null;

function updateCountdown() {
  if (currentAutomationState && currentAutomationState.isRunning && currentAutomationState.nextRunAt) {
    const diffMs = Date.parse(currentAutomationState.nextRunAt) - Date.now();
    if (diffMs <= 0) {
      if (autoCountdown) autoCountdown.textContent = 'Sending now…';
      if (autoNextTime) autoNextTime.textContent = 'Dispatching action';
    } else {
      const totalSec = Math.ceil(diffMs / 1000);
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      if (autoCountdown) {
        autoCountdown.textContent = mins > 0 ? `${mins} min ${secs} sec` : `${secs} sec`;
      }
      if (autoNextTime) autoNextTime.textContent = `Scheduled at ${new Date(currentAutomationState.nextRunAt).toLocaleTimeString()}`;
    }
    return;
  }

  // When automation is not running, check manual interval cooldown
  const waitMs = nextAvailableAt ? Date.parse(nextAvailableAt) - Date.now() : 0;
  if (waitMs > 0) {
    const totalSec = Math.ceil(waitMs / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    if (autoCountdown) {
      autoCountdown.textContent = mins > 0 ? `${mins} min ${secs} sec` : `${secs} sec`;
    }
  } else {
    if (autoCountdown) autoCountdown.textContent = 'Ready';
  }

  if (autoNextTime) {
    autoNextTime.textContent = currentAutomationState?.isRunning ? 'Running action…' : 'Waiting to start';
  }
}

async function pollAutomationStatus() {
  try {
    const status = await api('/api/linkedin/automation/status');
    currentAutomationState = status;

    if (autoSentToday) {
      autoSentToday.textContent = `${status.sentTodayCount} / ${status.dailyLimit}`;
    }
    const kpiDaily = document.getElementById('kpi-daily');
    if (kpiDaily) {
      kpiDaily.textContent = `${status.sentTodayCount} / ${status.dailyLimit}`;
    }
    if (autoStatusText) {
      autoStatusText.textContent = status.statusText;
    }
    if (autoDaytimeIndicator) {
      autoDaytimeIndicator.textContent = status.isDaytime
        ? 'Active daytime window'
        : 'Outside hours (paused until 9 AM)';
    }

    if (autoBadge) {
      if (status.isRunning) {
        const isPaused = status.statusText.includes('Paused') || status.statusText.includes('Resting');
        if (isPaused) {
          autoBadge.className = 'badge-auto paused';
          autoBadge.textContent = '⏳ Paused (Safe limits)';
        } else {
          autoBadge.className = 'badge-auto running';
          autoBadge.textContent = '🟢 Currently automation is running';
        }
      } else {
        autoBadge.className = 'badge-auto stopped';
        autoBadge.textContent = '● Stopped';
      }
    }

    const autoProgressFill = document.getElementById('auto-progress-fill');
    if (autoProgressFill) {
      const pct = status.dailyLimit > 0 ? Math.min(100, Math.round(((status.sentTodayCount || 0) / status.dailyLimit) * 100)) : 0;
      autoProgressFill.style.width = `${pct}%`;
    }

    if (startAutoBtn && stopAutoBtn) {
      startAutoBtn.style.display = status.isRunning ? 'none' : 'inline-block';
      stopAutoBtn.style.display = status.isRunning ? 'inline-block' : 'none';
      if (!status.isRunning) {
        updateStartAutomationButtonState();
      }
    }

    if (status.isRunning) {
      await refreshRequests();
    }
  } catch {}
}

if (startAutoBtn) {
  startAutoBtn.addEventListener('click', async () => {
    const isDisconnected = document.getElementById('li-status-text')?.textContent?.includes('Not Connected');
    if (isDisconnected) {
      const msg = 'Please connect your LinkedIn account first before starting automation.';
      if (window.HubModal?.alert) {
        window.HubModal.alert({ title: 'LinkedIn Not Connected', message: msg, type: 'linkedin' });
      } else {
        showMessage(msg, 'error');
      }
      return;
    }
    const companyMessageText = companyMsgInput ? companyMsgInput.value.trim() : '';
    startAutoBtn.disabled = true;
    try {
      const res = await api('/api/linkedin/automation/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyMessageText }),
      });
      showMessage('Automation started with safety limits (15/day, 6-12 min delays).', 'success');
      currentAutomationState = res;
      await pollAutomationStatus();
    } catch (err) {
      showMessage(err.message, 'error');
    } finally {
      updateStartAutomationButtonState();
    }
  });
}

if (stopAutoBtn) {
  stopAutoBtn.addEventListener('click', async () => {
    stopAutoBtn.disabled = true;
    try {
      const res = await api('/api/linkedin/automation/stop', { method: 'POST' });
      showMessage('Automation stopped.', 'success');
      currentAutomationState = res;
      await pollAutomationStatus();
    } catch (err) {
      showMessage(err.message, 'error');
    } finally {
      stopAutoBtn.disabled = false;
    }
  });
}

if (cleanupBtn) {
  cleanupBtn.addEventListener('click', async () => {
    const confirmed = await window.HubModal.confirm({
      title: 'Clean Up Old Requests',
      message: 'Cancel all pending LinkedIn connection requests sent more than 3 weeks (21 days) ago?',
      confirmText: 'Clean up',
      cancelText: 'Cancel',
      type: 'danger',
    });

    if (!confirmed) return;
    cleanupBtn.disabled = true;
    showMessage('Checking and cleaning up old requests…');
    try {
      const res = await api('/api/linkedin/cleanup-old-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maxAgeDays: 21 }),
      });
      showMessage(`Cleanup completed: cancelled ${res.cancelledCount || 0} old request(s).`, 'success');
      fetchHistory();
    } catch (err) {
      showMessage(`Cleanup error: ${err.message}`, 'error');
    } finally {
      cleanupBtn.disabled = false;
    }
  });
}

window.setInterval(updateCountdown, 1000);
window.setInterval(pollAutomationStatus, 3000);
pollAutomationStatus();

// ── Permanent Outreach History & Tracking ─────────────────────────────────────
const historyTbody = document.getElementById('history-tbody');
const historyEmpty = document.getElementById('history-empty');
const historySearch = document.getElementById('history-search');
const historyFilterType = document.getElementById('history-filter-type');
const historyFilterStatus = document.getElementById('history-filter-status');
const syncHistoryBtn = document.getElementById('sync-history-btn');
const historyStatusMsg = document.getElementById('history-status-msg');
const historyBadgeCount = document.getElementById('history-badge-count');

let allHistoryRecords = [];

function renderHistory(records) {
  historyTbody.replaceChildren();
  if (historyEmpty) historyEmpty.style.display = records.length ? 'none' : 'block';

  records.forEach(item => {
    const row = document.createElement('tr');
    const isCompany = item.outreachType === 'company';
    const typeBadge = isCompany
      ? '<span class="type-badge type-company">Company</span>'
      : '<span class="type-badge type-personal">Personal</span>';

    const sentDateStr = item.sentAt ? new Date(item.sentAt).toLocaleString() : '—';
    const contactName = item.displayName || item.publicIdentifier || 'LinkedIn Member';

    let statusBadgeClass = 'sent';
    let statusLabel = item.status || 'Sent';
    const s = statusLabel.toLowerCase();
    if (s.includes('pending')) {
      statusBadgeClass = 'pending';
      statusLabel = 'Pending';
    } else if (s.includes('accept')) {
      statusBadgeClass = 'accepted';
      statusLabel = 'Accepted';
    } else if (s.includes('read') || s.includes('seen')) {
      statusBadgeClass = 'read';
      statusLabel = 'Read';
    } else if (s.includes('fail')) {
      statusBadgeClass = 'failed';
      statusLabel = 'Failed';
    } else if (s.includes('disable')) {
      statusBadgeClass = 'disabled';
      statusLabel = 'Disabled';
    } else {
      statusBadgeClass = 'sent';
      statusLabel = isCompany ? 'Message sent' : 'Request sent';
    }

    const detailText = item.statusDetails || item.messageText || (isCompany ? 'Direct message sent' : 'Connection invite sent');

    row.innerHTML = `
      <td>${typeBadge}</td>
      <td>
        <div style="font-weight: 600;">${escapeHtml(contactName)}</div>
        <a class="profile-link" href="${escapeHtml(item.profileUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.profileUrl)}</a>
      </td>
      <td>${escapeHtml(sentDateStr)}</td>
      <td><span class="status status-${statusBadgeClass}">${escapeHtml(statusLabel)}</span></td>
      <td><span style="font-size: 0.85rem; color: #475569;">${escapeHtml(detailText)}</span></td>
    `;
    historyTbody.appendChild(row);
  });
}

function applyHistoryFilters() {
  const q = (historySearch?.value || '').toLowerCase().trim();
  const typeVal = historyFilterType?.value || 'all';
  const statusVal = historyFilterStatus?.value || 'all';

  let filtered = [...allHistoryRecords];

  if (q) {
    filtered = filtered.filter(r =>
      (r.displayName && r.displayName.toLowerCase().includes(q)) ||
      (r.publicIdentifier && r.publicIdentifier.toLowerCase().includes(q)) ||
      (r.profileUrl && r.profileUrl.toLowerCase().includes(q))
    );
  }

  if (typeVal !== 'all') {
    filtered = filtered.filter(r => r.outreachType === typeVal);
  }

  if (statusVal !== 'all') {
    filtered = filtered.filter(r => (r.status || '').toLowerCase().includes(statusVal.toLowerCase()));
  }

  renderHistory(filtered);
}

async function fetchHistory() {
  try {
    const data = await api('/api/linkedin/history');
    allHistoryRecords = data.records || [];
    if (historyBadgeCount) historyBadgeCount.textContent = allHistoryRecords.length;

    // Update Top KPIs (calculated directly from actual history records for 100% accuracy)
    const acceptedCount = allHistoryRecords.filter(r => {
      const s = (r.status || '').toLowerCase();
      return s.includes('accept') && !s.includes('pending');
    }).length;
    const companyCount = allHistoryRecords.filter(r => r.outreachType === 'company').length;

    const kpiAccepted = document.getElementById('kpi-accepted');
    if (kpiAccepted) kpiAccepted.textContent = acceptedCount;
    const kpiMessages = document.getElementById('kpi-messages');
    if (kpiMessages) kpiMessages.textContent = companyCount;

    applyHistoryFilters();
  } catch (err) {
    if (historyStatusMsg) historyStatusMsg.textContent = `Error loading history: ${err.message}`;
  }
}

if (historySearch) historySearch.addEventListener('input', applyHistoryFilters);
if (historyFilterType) historyFilterType.addEventListener('change', applyHistoryFilters);
if (historyFilterStatus) historyFilterStatus.addEventListener('change', applyHistoryFilters);

if (syncHistoryBtn) {
  syncHistoryBtn.addEventListener('click', async () => {
    syncHistoryBtn.disabled = true;
    syncHistoryBtn.textContent = 'Syncing…';
    if (historyStatusMsg) historyStatusMsg.textContent = 'Checking LinkedIn for accepted invites and read receipts…';
    try {
      const res = await api('/api/linkedin/history/sync', { method: 'POST' });
      if (historyStatusMsg) historyStatusMsg.textContent = res.message;
      await fetchHistory();
    } catch (err) {
      if (historyStatusMsg) historyStatusMsg.textContent = `Sync error: ${err.message}`;
    } finally {
      syncHistoryBtn.disabled = false;
      syncHistoryBtn.textContent = '🔄 Sync Acceptance & Reads';
    }
  });
}

// Initial fetch
fetchHistory();
updateStartAutomationButtonState();

// ── LinkedIn Account Connection Flow (UI Unipile API Key + Hosted Onboarding) ──
const liConnectBtn = document.getElementById('li-connect-btn');
const liDisconnectBtn = document.getElementById('li-disconnect-btn');
const liStatusDot = document.getElementById('li-account-status-dot');
const liStatusText = document.getElementById('li-account-status-text');

const liApiKeyBackdrop = document.getElementById('li-apikey-modal-backdrop');
const liApiKeyForm = document.getElementById('li-apikey-form');
const liApiKeyInput = document.getElementById('li-unipile-apikey');
const liBaseUrlInput = document.getElementById('li-unipile-baseurl');
const liApiKeyError = document.getElementById('li-apikey-error');
const liApiKeyCancel = document.getElementById('li-apikey-cancel');
const liApiKeySubmit = document.getElementById('li-apikey-submit');

function openApiKeyModal() {
  if (!liApiKeyBackdrop) return;
  if (liApiKeyError) {
    liApiKeyError.textContent = '';
    liApiKeyError.style.display = 'none';
  }
  liApiKeyBackdrop.classList.add('open');
  liApiKeyBackdrop.setAttribute('aria-hidden', 'false');
  if (liApiKeyInput) {
    liApiKeyInput.value = '';
    liApiKeyInput.focus();
  }
}

function closeApiKeyModal() {
  if (!liApiKeyBackdrop) return;
  liApiKeyBackdrop.classList.remove('open');
  liApiKeyBackdrop.setAttribute('aria-hidden', 'true');
}

async function checkLinkedInAccountStatus() {
  if (!liStatusText) return;
  try {
    const res = await api('/api/linkedin/account/status');
    if (res.connected) {
      if (liStatusDot) liStatusDot.style.background = '#22c55e'; // green
      const name = res.accountName ? ` (${res.accountName})` : '';
      liStatusText.textContent = `LinkedIn Connected${name}`;
      liStatusText.style.color = 'var(--ink)';
      if (liConnectBtn) liConnectBtn.style.display = 'none';
      if (liDisconnectBtn) liDisconnectBtn.style.display = res.isGlobal ? 'none' : 'inline-block';
    } else {
      if (liStatusDot) liStatusDot.style.background = '#ef4444'; // red
      liStatusText.textContent = 'LinkedIn Not Connected';
      liStatusText.style.color = 'var(--mute)';
      if (liConnectBtn) {
        liConnectBtn.style.display = 'inline-block';
        liConnectBtn.textContent = 'Connect LinkedIn';
      }
      if (liDisconnectBtn) liDisconnectBtn.style.display = 'none';
    }
    updateStartAutomationButtonState();
  } catch {
    if (liStatusText) liStatusText.textContent = 'Status unknown';
  }
}

if (liConnectBtn) {
  liConnectBtn.addEventListener('click', () => {
    openApiKeyModal();
  });
}

if (liApiKeyCancel) {
  liApiKeyCancel.addEventListener('click', closeApiKeyModal);
}

if (liApiKeyBackdrop) {
  liApiKeyBackdrop.addEventListener('click', e => {
    if (e.target === liApiKeyBackdrop) closeApiKeyModal();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && liApiKeyBackdrop.classList.contains('open')) {
      closeApiKeyModal();
    }
  });
}

if (liApiKeyForm) {
  liApiKeyForm.addEventListener('submit', async e => {
    e.preventDefault();
    const apiKey = liApiKeyInput ? liApiKeyInput.value.trim() : '';
    const baseUrl = liBaseUrlInput ? liBaseUrlInput.value.trim() : '';

    if (!apiKey) {
      if (liApiKeyError) {
        liApiKeyError.textContent = 'Please enter your Unipile API key.';
        liApiKeyError.style.display = 'block';
      }
      return;
    }

    if (liApiKeyError) {
      liApiKeyError.textContent = '';
      liApiKeyError.style.display = 'none';
    }
    if (liApiKeySubmit) {
      liApiKeySubmit.disabled = true;
      liApiKeySubmit.textContent = 'Connecting…';
    }

    try {
      const data = await api('/api/linkedin/account/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey, baseUrl }),
      });

      if (data && data.connected) {
        closeApiKeyModal();
        showMessage(data.message || 'LinkedIn account connected successfully!', 'success');
        await checkLinkedInAccountStatus();
        if (window.HubOnboarding && typeof window.HubOnboarding.refreshNavProgress === 'function') {
          window.HubOnboarding.refreshNavProgress('linkedin');
        }
        return;
      }

      const authUrl = data && (data.url || data.link);
      if (authUrl) {
        closeApiKeyModal();
        showMessage('Redirecting to LinkedIn connection wizard…', 'pending');
        window.location.href = authUrl;
      } else {
        throw new Error('No connection URL returned by Unipile');
      }
    } catch (err) {
      if (liApiKeyError) {
        liApiKeyError.textContent = err.message;
        liApiKeyError.style.display = 'block';
      }
    } finally {
      if (liApiKeySubmit) {
        liApiKeySubmit.disabled = false;
        liApiKeySubmit.textContent = 'Continue to Connect';
      }
    }
  });
}

if (liDisconnectBtn) {
  liDisconnectBtn.addEventListener('click', async () => {
    const confirmed = await window.HubModal.confirm({
      title: 'Disconnect LinkedIn',
      message: 'Are you sure you want to disconnect your LinkedIn account?',
      confirmText: 'Disconnect',
      type: 'danger',
    });
    if (!confirmed) return;

    try {
      await api('/api/linkedin/account/disconnect', { method: 'POST' });
      showMessage('LinkedIn account disconnected.', 'info');
      await checkLinkedInAccountStatus();
    } catch (err) {
      showMessage(err.message, 'error');
    }
  });
}

// Check for redirect params after Unipile connection
const urlParams = new URLSearchParams(window.location.search);
const returnedAccountId = urlParams.get('account_id') || urlParams.get('accountId');

if (returnedAccountId) {
  showMessage('Saving connected LinkedIn account…', 'pending');
  api('/api/linkedin/account/callback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accountId: returnedAccountId }),
  }).then(async () => {
    showMessage('LinkedIn account connected successfully!', 'success');
    window.history.replaceState({}, document.title, window.location.pathname);
    await checkLinkedInAccountStatus();
  }).catch(err => {
    showMessage(`Saved account error: ${err.message}`, 'error');
    window.history.replaceState({}, document.title, window.location.pathname);
    checkLinkedInAccountStatus();
  });
} else if (urlParams.get('connection') === 'success') {
  showMessage('LinkedIn account connected successfully!', 'success');
  window.history.replaceState({}, document.title, window.location.pathname);
  checkLinkedInAccountStatus();
} else if (urlParams.get('connection') === 'failed') {
  showMessage('LinkedIn connection failed or was cancelled.', 'error');
  window.history.replaceState({}, document.title, window.location.pathname);
  checkLinkedInAccountStatus();
} else {
  checkLinkedInAccountStatus();
}
