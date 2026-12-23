// ── State ─────────────────────────────────────────────────────────────────────
let recipients = []; // { email, source: 'excel'|'manual' }

// ── API key toggle ────────────────────────────────────────────────────────────
function toggleApiKey() {
  const inp  = document.getElementById('apiKey');
  const icon = document.getElementById('eyeIcon');
  if (inp.type === 'password') {
    inp.type = 'text';
    icon.innerHTML = `
      <path d="M3.707 2.293a1 1 0 00-1.414 1.414l14 14a1 1 0 001.414-1.414l-1.473-1.473A10.014 10.014 0 0019.542 10C18.268 5.943 14.478 3 10 3a9.958 9.958 0 00-4.512 1.074l-1.78-1.781zm4.261 4.26l1.514 1.515a2.003 2.003 0 012.45 2.45l1.514 1.514a4 4 0 00-5.478-5.478z"/>
      <path d="M12.454 16.697L9.75 13.992a4 4 0 01-3.742-3.741L2.335 6.578A9.98 9.98 0 00.458 10c1.274 4.057 5.065 7 9.542 7 .847 0 1.669-.105 2.454-.303z"/>`;
  } else {
    inp.type = 'password';
    icon.innerHTML = `
      <path d="M10 12a2 2 0 100-4 2 2 0 000 4z"/>
      <path fill-rule="evenodd" d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z" clip-rule="evenodd"/>`;
  }
}

// ── Tab switching ─────────────────────────────────────────────────────────────
function activateEmailRecipientTab(tabKey) {
  const targetBtn = document.querySelector(`.tab-btn[data-tab="${tabKey}"]`);
  const targetPanel = document.getElementById('tab-' + tabKey);
  if (!targetBtn || !targetPanel) return;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  targetBtn.classList.add('active');
  targetPanel.classList.add('active');
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    activateEmailRecipientTab(btn.dataset.tab);
  });
});

(function initEmailOnboardingTabFocus() {
  const params = new URLSearchParams(window.location.search);
  const sub = params.get('onb_sub');
  if (sub === 'manual') {
    activateEmailRecipientTab('manual');
  }
})();

// ── Drop Zone ─────────────────────────────────────────────────────────────────
const dropZone  = document.getElementById('dropZone');
const excelFile = document.getElementById('excelFile');

dropZone.addEventListener('click', () => excelFile.click());

['dragenter', 'dragover'].forEach(e =>
  dropZone.addEventListener(e, ev => { ev.preventDefault(); dropZone.classList.add('dragover'); })
);
['dragleave', 'drop'].forEach(e =>
  dropZone.addEventListener(e, ev => { ev.preventDefault(); dropZone.classList.remove('dragover'); })
);

dropZone.addEventListener('drop', ev => {
  const file = ev.dataTransfer.files[0];
  if (file) handleExcelFile(file);
});

excelFile.addEventListener('change', () => {
  if (excelFile.files[0]) handleExcelFile(excelFile.files[0]);
});

async function handleExcelFile(file) {
  const formData = new FormData();
  formData.append('file', file);

  try {
    setStatus('sending', 'Parsing file…');
    dropZone.style.opacity = '0.5';
    dropZone.style.pointerEvents = 'none';

    const token = window.Auth ? Auth.getToken() : '';
    const res  = await fetch('/api/parse-excel', {
      method: 'POST',
      body: formData,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Parse failed');

    recipients = recipients.filter(r => r.source !== 'excel');
    data.emails.forEach(email => {
      if (!recipients.find(r => r.email === email))
        recipients.push({ email, source: 'excel' });
    });

    renderTags();
    updateSummary();

    window.uploadedSheetName = file.name;
    document.getElementById('parsedCount').textContent =
      `${data.count} email${data.count !== 1 ? 's' : ''} found in "${file.name}"`;
    document.getElementById('parseResult').classList.remove('hidden');
    setStatus('done', 'File parsed');
  } catch (err) {
    if (window.HubModal) {
      window.HubModal.alert({ title: 'File Parse Error', message: err.message, type: 'danger' });
    } else {
      console.error('File Parse Error:', err.message);
    }
    setStatus('error', 'Parse error');
  } finally {
    dropZone.style.opacity = '1';
    dropZone.style.pointerEvents = '';
  }
}

// ── Email tags ────────────────────────────────────────────────────────────────
function renderTags() {
  const container = document.getElementById('emailTags');
  container.innerHTML = '';
  recipients
    .filter(r => r.source === 'excel')
    .forEach(r => {
      const tag = document.createElement('div');
      tag.className = 'email-tag';
      tag.innerHTML = `${escapeHtml(r.email)}<button title="Remove" onclick="removeRecipient('${escapeHtml(r.email)}')">×</button>`;
      container.appendChild(tag);
    });
}

function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function removeRecipient(email) {
  recipients = recipients.filter(r => r.email !== email);
  renderTags();
  updateSummary();
  if (!recipients.find(r => r.source === 'excel')) {
    document.getElementById('parseResult').classList.add('hidden');
    excelFile.value = '';
  }
}

document.getElementById('clearExcel').addEventListener('click', () => {
  recipients = recipients.filter(r => r.source !== 'excel');
  document.getElementById('parseResult').classList.add('hidden');
  excelFile.value = '';
  updateSummary();
});

// ── Manual entry ──────────────────────────────────────────────────────────────
function parseManual() {
  const raw   = document.getElementById('manualEmails').value;
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  let added   = 0;

  raw.split(/[\n,]+/).map(s => s.trim()).filter(Boolean).forEach(email => {
    if (regex.test(email) && !recipients.find(r => r.email === email)) {
      recipients.push({ email, source: 'manual' });
      added++;
    }
  });

  updateSummary();
  if (added > 0) {
    document.getElementById('manualEmails').value = '';
  } else {
    if (window.HubModal) {
      window.HubModal.alert({ title: 'No Addresses Found', message: 'No valid new email addresses were found to add.', type: 'primary' });
    } else {
      console.warn('No valid new email addresses found.');
    }
  }
}

function updateSummary() {
  const total   = recipients.length;
  const summary = document.getElementById('recipientSummary');

  document.getElementById('totalCount').textContent = total;
  summary.classList.toggle('hidden', total === 0);
}

function clearAll() {
  recipients = [];
  renderTags();
  updateSummary();
  document.getElementById('parseResult').classList.add('hidden');
  document.getElementById('manualEmails').value = '';
  excelFile.value = '';
}

// ── Rich text editor ──────────────────────────────────────────────────────────
let sourceMode = false;

function fmt(cmd) {
  document.getElementById('bodyEditor').focus();
  document.execCommand(cmd, false, null);
}

function insertLink() {
  const url = prompt('Enter URL:');
  if (url) {
    document.getElementById('bodyEditor').focus();
    document.execCommand('createLink', false, url);
  }
}

function toggleSource() {
  const editor    = document.getElementById('bodyEditor');
  const source    = document.getElementById('bodySource');
  const htmlBtn   = document.getElementById('htmlToggle');
  sourceMode      = !sourceMode;

  if (sourceMode) {
    source.value = editor.innerHTML;
    editor.classList.add('hidden');
    source.classList.remove('hidden');
    htmlBtn.classList.add('active');
  } else {
    editor.innerHTML = source.value;
    source.classList.add('hidden');
    editor.classList.remove('hidden');
    htmlBtn.classList.remove('active');
  }
}

function getBody() {
  return sourceMode
    ? document.getElementById('bodySource').value
    : document.getElementById('bodyEditor').innerHTML;
}

// ── Status pill ───────────────────────────────────────────────────────────────
function setStatus(state, text) {
  const dot  = document.querySelector('.status-dot');
  const label = document.getElementById('statusText');
  dot.className  = 'status-dot ' + state;
  label.textContent = text;
}

// ── Validation ────────────────────────────────────────────────────────────────
function validate() {
  const errors = [];
  if (!document.getElementById('apiKey').value.trim())    errors.push('Resend API key is required.');
  if (!document.getElementById('fromEmail').value.trim()) errors.push('From Email is required.');
  if (!document.getElementById('subject').value.trim())   errors.push('Subject is required.');
  const body = getBody().trim();
  if (!body || body === '<br>')                            errors.push('Email body is required.');
  if (recipients.length === 0)                             errors.push('Add at least one recipient.');

  const msgEl = document.getElementById('validationMsg');
  if (errors.length) {
    msgEl.innerHTML = errors.map(e => `• ${e}`).join('<br>');
    msgEl.classList.remove('hidden');
    msgEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return false;
  }
  msgEl.classList.add('hidden');
  return true;
}

// ── Send ──────────────────────────────────────────────────────────────────────
document.getElementById('emailForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!validate()) return;

  const sendBtn    = document.getElementById('sendBtn');
  const sendLabel  = document.getElementById('sendLabel');
  const sendSpinner = document.getElementById('sendSpinner');

  sendBtn.disabled = true;
  sendLabel.textContent = 'Sending…';
  sendSpinner.classList.remove('hidden');
  setStatus('sending', `Sending to ${recipients.length}…`);

  const payload = {
    apiKey:     document.getElementById('apiKey').value.trim(),
    fromEmail:  document.getElementById('fromEmail').value.trim(),
    fromName:   document.getElementById('fromName').value.trim(),
    subject:    document.getElementById('subject').value.trim(),
    body:       getBody(),
    recipients: recipients.map(r => r.email),
  };

  try {
    const token = window.Auth ? Auth.getToken() : '';
    const res  = await fetch('/api/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ ...payload, sourceName: window.uploadedSheetName || 'Manual' }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Send failed');

    showResults(data);
    const failed = data.results.filter(r => r.status !== 'sent').length;
    setStatus(failed === 0 ? 'done' : 'error',
      failed === 0 ? 'All sent!' : `${failed} failed`);
    if (window.HubOnboarding && typeof window.HubOnboarding.refreshNavProgress === 'function') {
      window.HubOnboarding.refreshNavProgress('email');
    }
  } catch (err) {
    if (window.HubModal) {
      window.HubModal.alert({ title: 'Send Failed', message: err.message, type: 'danger' });
    } else {
      console.error('Send error:', err.message);
    }
    setStatus('error', 'Failed');
  } finally {
    sendBtn.disabled = false;
    sendLabel.textContent = 'Send Emails';
    sendSpinner.classList.add('hidden');
  }
});

// ── Results ───────────────────────────────────────────────────────────────────
function showResults(data) {
  const panel   = document.getElementById('resultsPanel');
  const summary = document.getElementById('resultSummary');
  const tbody   = document.getElementById('resultsBody');

  panel.classList.remove('hidden');
  panel.scrollIntoView({ behavior: 'smooth' });

  const success = data.results.filter(r => r.status === 'sent').length;
  const failed  = data.results.length - success;

  summary.textContent = data.message;
  summary.className   = 'result-summary ' +
    (failed === 0 ? 'success' : failed === data.results.length ? 'error' : 'partial');

  tbody.innerHTML = '';
  data.results.forEach(r => {
    const tr = document.createElement('tr');
    const statusMsg = r.status === 'sent' ? 'Email sent successfully' : r.error || 'Failed to send';
    tr.innerHTML = `
      <td>${escapeHtml(r.email)}</td>
      <td><span class="badge ${r.status}">${r.status}</span></td>
      <td>${escapeHtml(statusMsg)}</td>`;
    tbody.appendChild(tr);
  });
}

// ── Automated Email Sequence Builder ─────────────────────────────────────────
(function initSequenceBuilder() {
  const oneTimeBtn = document.getElementById('mode-onetime-btn');
  const seqBtn = document.getElementById('mode-sequence-btn');
  const seqWrap = document.getElementById('sequence-builder-wrap');
  const oneTimeSection = document.getElementById('sec-content');
  const oneTimeActions = document.getElementById('sendBtn')?.closest('.hub-actions-row, div');
  const stepsList = document.getElementById('seq-steps-list');
  const addStepBtn = document.getElementById('seq-add-step-btn');
  const launchBtn = document.getElementById('seq-launch-btn');
  const statusMsg = document.getElementById('seq-status-msg');

  if (!oneTimeBtn || !seqBtn || !seqWrap || !stepsList) return;

  let steps = [
    { subject: '', body: '', delayDays: 0, delayHours: 0, delayMinutes: 0 },
    { subject: '', body: '', delayDays: 2, delayHours: 0, delayMinutes: 0 },
  ];

  function renderSteps() {
    stepsList.innerHTML = steps.map((s, idx) => `
      <div style="border: 1px solid var(--line); border-radius: 10px; padding: 14px; background: #f8fafc;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; gap: 8px; flex-wrap: wrap;">
          <strong>Email ${idx + 1}</strong>
          <div style="display: flex; align-items: center; gap: 8px;">
            ${idx === 0
              ? '<span style="font-size: 12px; color: var(--mute);">Sent immediately (or at start time)</span>'
              : `<label style="font-size: 12px; color: var(--mute);">Delay:
                  <input type="number" min="0" data-delay-days="${idx}" value="${s.delayDays}" style="width: 54px; padding: 3px 6px; border: 1px solid #cbd5e1; border-radius: 6px;" /> days
                  <input type="number" min="0" max="23" data-delay-hours="${idx}" value="${s.delayHours}" style="width: 54px; padding: 3px 6px; border: 1px solid #cbd5e1; border-radius: 6px;" /> hrs
                  <input type="number" min="0" max="59" data-delay-mins="${idx}" value="${s.delayMinutes || 0}" style="width: 54px; padding: 3px 6px; border: 1px solid #cbd5e1; border-radius: 6px;" /> mins
                </label>`}
            ${steps.length > 1 ? `<button type="button" data-del-step="${idx}" class="btn-secondary" style="padding: 3px 8px; font-size: 12px; color: #dc2626;">Remove</button>` : ''}
          </div>
        </div>
        <input type="text" data-step-subject="${idx}" value="${String(s.subject || '').replace(/"/g, '&quot;')}" placeholder="Subject for Email ${idx + 1}" class="hub-input" style="margin-bottom: 8px;" />
        <textarea data-step-body="${idx}" rows="3" placeholder="Write Email ${idx + 1} content (supports {{first_name}}, {{company_name}})..." class="hub-textarea">${String(s.body || '').replace(/</g, '&lt;')}</textarea>
      </div>
    `).join('');

    stepsList.querySelectorAll('[data-step-subject]').forEach((el) => {
      el.addEventListener('input', () => { steps[el.dataset.stepSubject].subject = el.value; });
    });
    stepsList.querySelectorAll('[data-step-body]').forEach((el) => {
      el.addEventListener('input', () => { steps[el.dataset.stepBody].body = el.value; });
    });
    stepsList.querySelectorAll('[data-delay-days]').forEach((el) => {
      el.addEventListener('input', () => { steps[el.dataset.delayDays].delayDays = parseInt(el.value || 0, 10); });
    });
    stepsList.querySelectorAll('[data-delay-hours]').forEach((el) => {
      el.addEventListener('input', () => { steps[el.dataset.delayHours].delayHours = parseInt(el.value || 0, 10); });
    });
    stepsList.querySelectorAll('[data-delay-mins]').forEach((el) => {
      el.addEventListener('input', () => { steps[el.dataset.delayMins].delayMinutes = parseInt(el.value || 0, 10); });
    });
    stepsList.querySelectorAll('[data-del-step]').forEach((el) => {
      el.addEventListener('click', () => {
        steps.splice(parseInt(el.dataset.delStep, 10), 1);
        renderSteps();
      });
    });
  }

  let currentMode = '';

  function setStepState(stepId, done) {
    const el = document.getElementById(stepId);
    const num = el?.querySelector('.ready-num');
    if (!num) return;
    num.style.background = done ? '#e6f4f0' : '#fef3c7';
    num.style.color = done ? '#0f766e' : '#b45309';
  }

  function updateReadyChecklist() {
    const apiKeyOk = Boolean(document.getElementById('apiKey')?.value?.trim());
    const fromEmailOk = Boolean(document.getElementById('fromEmail')?.value?.trim());
    const fileInput = document.getElementById('recipientsFile');
    const chipsEl = document.getElementById('recipientChips');
    const recipientsOk = Boolean((typeof recipients !== 'undefined' && Array.isArray(recipients) && recipients.length > 0) || (chipsEl && chipsEl.children.length > 0) || (fileInput?.files && fileInput.files.length > 0));

    let contentOk = false;
    if (currentMode === 'onetime') {
      const subj = document.getElementById('subject')?.value?.trim();
      const bodyEd = document.getElementById('bodyEditor')?.textContent?.trim();
      const bodySrc = document.getElementById('bodySource')?.value?.trim();
      contentOk = Boolean(subj && (bodyEd || bodySrc));
    } else if (currentMode === 'sequence') {
      contentOk = steps.length > 0 && steps.every((s) => String(s.subject || '').trim() && String(s.body || '').trim());
    }

    const modeOk = currentMode === 'onetime' || currentMode === 'sequence';
    setStepState('ready-step-1', apiKeyOk);
    setStepState('ready-step-2', fromEmailOk);
    setStepState('ready-step-3', recipientsOk);
    setStepState('ready-step-4', modeOk);
    setStepState('ready-step-5', contentOk);

    const sendBtn = document.getElementById('sendBtn');
    if (sendBtn) sendBtn.disabled = !(apiKeyOk && fromEmailOk && recipientsOk && modeOk && contentOk);
  }

  ['apiKey', 'fromEmail', 'recipientsFile', 'manualEmails', 'subject', 'bodyEditor', 'bodySource'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', updateReadyChecklist);
      el.addEventListener('change', updateReadyChecklist);
    }
  });
  document.getElementById('addManualBtn')?.addEventListener('click', () => {
    setTimeout(updateReadyChecklist, 50);
  });
  stepsList.addEventListener('input', updateReadyChecklist);
  updateReadyChecklist();

  const sendBtn = document.getElementById('sendBtn');
  const sendLabel = document.getElementById('sendLabel');
  sendBtn?.addEventListener('click', () => {
    if (currentMode === 'sequence') {
      launchBtn?.click();
    }
  });

  oneTimeBtn.addEventListener('click', () => {
    currentMode = 'onetime';
    oneTimeBtn.style.background = 'var(--brand)';
    oneTimeBtn.style.color = '#fff';
    seqBtn.style.background = 'transparent';
    seqBtn.style.color = 'var(--mute)';
    seqWrap.classList.add('hidden');
    oneTimeSection?.classList.remove('hidden');
    if (sendLabel) sendLabel.textContent = 'Send emails';
    if (sendBtn) sendBtn.type = 'submit';
    updateReadyChecklist();
  });

  seqBtn.addEventListener('click', () => {
    currentMode = 'sequence';
    seqBtn.style.background = 'var(--brand)';
    seqBtn.style.color = '#fff';
    oneTimeBtn.style.background = 'transparent';
    oneTimeBtn.style.color = 'var(--mute)';
    seqWrap.classList.remove('hidden');
    oneTimeSection?.classList.add('hidden');
    if (sendLabel) sendLabel.textContent = 'Start Automated Sequence';
    if (sendBtn) sendBtn.type = 'button';
    renderSteps();
    updateReadyChecklist();
  });

  addStepBtn?.addEventListener('click', () => {
    steps.push({ subject: '', body: '', delayDays: 2, delayHours: 0, delayMinutes: 0 });
    renderSteps();
    updateReadyChecklist();
  });

  launchBtn?.addEventListener('click', async () => {
    const name = document.getElementById('seq-campaign-name')?.value?.trim();
    const startAt = document.getElementById('seq-start-at')?.value || null;
    const apiKey = document.getElementById('apiKey')?.value?.trim();
    const fromEmail = document.getElementById('fromEmail')?.value?.trim();
    const displayName = document.getElementById('displayName')?.value?.trim();
    const seqRecipients = Array.isArray(recipients) ? recipients : [];

    if (!name || !apiKey || !fromEmail || !seqRecipients.length) {
      if (statusMsg) {
        statusMsg.style.color = '#dc2626';
        statusMsg.textContent = 'Please enter Campaign name, Resend API key, From email, and at least 1 recipient.';
      }
      return;
    }

    launchBtn.disabled = true;
    launchBtn.textContent = 'Starting...';
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          type: 'sequence',
          fromEmail,
          displayName,
          startAt,
          steps,
          contacts: recipients.map((r) => ({ email: typeof r === 'string' ? r : (r?.email || '') })),
          apiKey,
          sourceName: window.uploadedSheetName || 'Manual',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to start sequence');
      if (statusMsg) {
        statusMsg.style.color = '#0f766e';
        statusMsg.innerHTML = `Sequence started! <a href="/campaigns.html" style="font-weight:600;">View in Campaigns →</a>`;
      }
      const existingPop = document.getElementById('seq-success-modal');
      if (existingPop) existingPop.remove();
      const pop = document.createElement('div');
      pop.id = 'seq-success-modal';
      pop.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;z-index:2000;padding:16px;';
      pop.innerHTML = `
        <div style="background:#fff;border-radius:16px;padding:28px;max-width:420px;width:100%;box-shadow:0 20px 40px rgba(0,0,0,0.15);text-align:center;">
          <div style="width:48px;height:48px;border-radius:999px;background:#e6f4f0;color:#0f766e;display:inline-flex;align-items:center;justify-content:center;font-size:22px;margin-bottom:14px;">✓</div>
          <h3 style="margin:0 0 8px;font-size:18px;font-weight:700;color:var(--ink);">Automated Sequence Started</h3>
          <p style="margin:0 0 20px;font-size:14px;color:var(--mute);">Your campaign <strong>${name.replace(/</g, '&lt;')}</strong> is now active.</p>
          <div style="display:flex;gap:10px;justify-content:center;">
            <button type="button" id="seq-pop-close" class="btn-secondary">Close</button>
            <a href="/campaigns.html" class="btn-primary btn-email" style="text-decoration:none;">View in Campaigns →</a>
          </div>
        </div>
      `;
      document.body.appendChild(pop);
      pop.querySelector('#seq-pop-close')?.addEventListener('click', () => pop.remove());
      pop.addEventListener('click', (e) => { if (e.target === pop) pop.remove(); });
    } catch (err) {
      if (statusMsg) {
        statusMsg.style.color = '#dc2626';
        statusMsg.textContent = err.message;
      }
    } finally {
      launchBtn.disabled = false;
      launchBtn.textContent = 'Start Automated Sequence →';
    }
  });
})();
