(function () {
  const refreshBtn = document.getElementById('leads-refresh-btn');
  const searchInput = document.getElementById('leads-search');
  const emailFilter = document.getElementById('leads-email-filter');
  const linkedinFilter = document.getElementById('leads-linkedin-filter');
  const tbody = document.getElementById('leads-tbody');
  const emptyEl = document.getElementById('leads-empty');

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let lastLeads = [];
  let selectMode = false;
  const selectedEmails = new Set();

  async function fetchLeads() {
    const params = new URLSearchParams({
      search: searchInput?.value?.trim() || '',
      emailStatus: emailFilter?.value || 'all',
      linkedinStatus: linkedinFilter?.value || 'all',
    });
    const res = await fetch(`/api/leads/tracker?${params.toString()}`);
    if (!res.ok) return;
    const data = await res.json();
    lastLeads = data.leads || [];
    renderLeads(lastLeads);
  }

  function renderLeads(leads) {
    if (!tbody) return;
    tbody.innerHTML = '';
    const campFilterEl = document.getElementById('leads-campaign-filter');
    if (campFilterEl) {
      const prev = campFilterEl.value || 'all';
      const names = [...new Set(leads.map((l) => l.campaignName).filter(Boolean))].sort();
      campFilterEl.innerHTML = '<option value="all">All Campaigns</option>' +
        names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
      campFilterEl.value = names.includes(prev) ? prev : 'all';
    }

    const selectedCamp = campFilterEl?.value || 'all';
    const sourceFilterEl = document.getElementById('leads-source-filter');
    if (sourceFilterEl) {
      const prevSrc = sourceFilterEl.value || 'all';
      const sources = [...new Set(leads.map((l) => l.sourceName).filter(Boolean))].sort();
      sourceFilterEl.innerHTML = '<option value="all">All Sources</option>' +
        sources.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
      sourceFilterEl.value = sources.includes(prevSrc) ? prevSrc : 'all';
    }
    const selectedSource = sourceFilterEl?.value || 'all';
    const visibleLeads = leads.filter((l) => {
      if (selectedCamp !== 'all' && l.campaignName !== selectedCamp) return false;
      if (selectedSource !== 'all' && l.sourceName !== selectedSource) return false;
      return true;
    });

    if (!visibleLeads.length) {
      if (emptyEl) emptyEl.style.display = 'block';
      return;
    }
    if (emptyEl) emptyEl.style.display = 'none';

    const seenSelectEmails = new Set();
    visibleLeads.forEach((lead) => {
      const tr = document.createElement('tr');
      const emailHtml = lead.email ? escapeHtml(lead.email) : '<span style="color:#94a3b8;">—</span>';
      const liHtml = lead.linkedinUrl
        ? `<a class="profile-link" href="${escapeHtml(lead.linkedinUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(lead.linkedin)}</a>`
        : (lead.linkedin ? escapeHtml(lead.linkedin) : '<span style="color:#94a3b8;">—</span>');
      const updated = lead.lastActivityAt ? new Date(lead.lastActivityAt).toLocaleString() : '—';

      const currentReason = ['Replied', 'Unsubscribed', 'Moved Ahead'].includes(lead.emailStatus)
        ? lead.emailStatus
        : (['Replied', 'Unsubscribed', 'Moved Ahead'].includes(lead.linkedinStatus) ? lead.linkedinStatus : '');

      const stepDisplay = lead.stepNumber ? `${lead.stepNumber}/${lead.campaignTotalSteps || 0}` : `${lead.campaignEmailsSent || 0}/${lead.campaignTotalSteps || 0}`;
      const sourceHtml = lead.emailSource === 'Campaign'
        ? `<div style="font-size:0.75rem;color:#0f766e;margin-top:4px;font-weight:600;">Campaign (${escapeHtml(lead.campaignStatus || 'Active')} · ${stepDisplay})</div>`
        : (lead.email ? `<div style="font-size:0.75rem;color:#64748b;margin-top:4px;">One-time</div>` : '');

      const emailLower = String(lead.email || '').trim().toLowerCase();
      const canSelect = selectMode && emailLower && lead.emailSource !== 'Campaign' && !seenSelectEmails.has(emailLower);
      if (canSelect) seenSelectEmails.add(emailLower);
      const checked = canSelect && selectedEmails.has(lead.email);
      tr.innerHTML = `
        <td>
          <div style="display: flex; align-items: flex-start; gap: 8px;">
            ${canSelect ? `<input type="checkbox" class="lead-camp-check" data-email="${escapeHtml(lead.email)}" ${checked ? 'checked' : ''} style="margin-top: 4px; cursor: pointer;" />` : ''}
            <div>
              <div style="font-weight: 600;">${escapeHtml(lead.contact || '—')}</div>
              ${lead.subject ? `<div style="font-size: 0.8rem; color: #64748b;">${escapeHtml(lead.subject)}</div>` : ''}
            </div>
          </div>
        </td>
        <td>${emailHtml}</td>
        <td>${lead.emailStatus && lead.emailStatus !== '—' ? `<span class="status status-pending">${escapeHtml(lead.emailStatus)}</span>` : '<span style="color:#94a3b8;">—</span>'}${sourceHtml}</td>
        <td>${lead.campaignName ? escapeHtml(lead.campaignName) : '<span style="color:#94a3b8;">—</span>'}</td>
        <td>${lead.sourceName ? escapeHtml(lead.sourceName) : '<span style="color:#94a3b8;">—</span>'}</td>
        <td>${liHtml}</td>
        <td>${lead.linkedinStatus && lead.linkedinStatus !== '—' ? `<span class="status status-pending">${escapeHtml(lead.linkedinStatus)}</span>` : '<span style="color:#94a3b8;">—</span>'}</td>
        <td style="font-size: 0.85rem; color: #475569;">${escapeHtml(updated)}</td>
        <td style="text-align: right; white-space: nowrap;">
          ${lead.email ? `<button type="button" class="btn-secondary lead-view-mail-btn" data-from="${escapeHtml(lead.fromEmail || '')}" data-to="${escapeHtml(lead.email || '')}" data-date="${escapeHtml(updated)}" data-subject="${escapeHtml(lead.subject || '')}" data-body="${escapeHtml(lead.body || '')}" style="padding: 4px 8px; font-size: 0.78rem; margin-right: 4px;">View mail</button>` : ''}
          <select class="lead-suppress-select" data-email="${escapeHtml(lead.email || '')}" data-slug="${escapeHtml(lead.linkedin || '')}" style="padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.8rem;">
            <option value="">Mark status...</option>
            <option value="Replied" ${currentReason === 'Replied' ? 'selected' : ''}>Replied</option>
            <option value="Unsubscribed" ${currentReason === 'Unsubscribed' ? 'selected' : ''}>Unsubscribed</option>
            <option value="Moved Ahead" ${currentReason === 'Moved Ahead' ? 'selected' : ''}>Moved Ahead</option>
          </select>
        </td>
      `;
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll('.lead-camp-check').forEach((chk) => {
      chk.addEventListener('change', () => {
        if (chk.checked) selectedEmails.add(chk.dataset.email);
        else selectedEmails.delete(chk.dataset.email);
        const btn = document.getElementById('leads-create-camp-btn');
        if (btn && selectMode) btn.textContent = `Continue (${selectedEmails.size} selected)`;
      });
    });

    tbody.querySelectorAll('.lead-view-mail-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const subj = btn.dataset.subject || '(No subject)';
        const from = btn.dataset.from || '—';
        const to = btn.dataset.to || '—';
        const date = btn.dataset.date || '—';
        const rawBody = btn.dataset.body || '(No body stored)';
        const safeHtml = rawBody.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
        const old = document.getElementById('lead-mail-view-modal');
        if (old) old.remove();
        const modal = document.createElement('div');
        modal.id = 'lead-mail-view-modal';
        modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;z-index:2000;padding:16px;';
        modal.innerHTML = `
          <div style="background:#fff;border-radius:16px;max-width:660px;width:100%;max-height:82vh;display:flex;flex-direction:column;box-shadow:0 20px 40px rgba(0,0,0,0.18);">
            <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px;border-bottom:1px solid #e2e8f0;">
              <h3 style="margin:0;font-size:17px;font-weight:700;color:#0f172a;">${escapeHtml(subj)}</h3>
              <button type="button" id="lead-mail-view-close" class="hub-modal-close" aria-label="Close">×</button>
            </div>
            <div style="padding:12px 20px;background:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:13px;color:#475569;display:grid;gap:4px;">
              <div><strong style="color:#0f172a;">From:</strong> ${escapeHtml(from)}</div>
              <div><strong style="color:#0f172a;">To:</strong> ${escapeHtml(to)}</div>
              <div><strong style="color:#0f172a;">Date:</strong> ${escapeHtml(date)}</div>
            </div>
            <div style="padding:18px 20px;overflow-y:auto;font-size:14px;line-height:1.6;color:#1e293b;">${safeHtml}</div>
          </div>
        `;
        document.body.appendChild(modal);
        modal.querySelector('#lead-mail-view-close')?.addEventListener('click', () => modal.remove());
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
      });
    });

    tbody.querySelectorAll('.lead-suppress-select').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const reason = sel.value;
        if (!reason) return;
        sel.disabled = true;
        try {
          await fetch('/api/leads/suppress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: sel.dataset.email || '',
              linkedinSlug: sel.dataset.slug || '',
              reason,
            }),
          });
          await fetchLeads();
        } finally {
          sel.disabled = false;
        }
      });
    });
  }

  refreshBtn?.addEventListener('click', fetchLeads);
  searchInput?.addEventListener('input', fetchLeads);
  emailFilter?.addEventListener('change', fetchLeads);
  linkedinFilter?.addEventListener('change', fetchLeads);

  const linkBackdrop = document.getElementById('leads-link-modal-backdrop');
  const linkEmailSelect = document.getElementById('leads-link-email');
  const linkSlugSelect = document.getElementById('leads-link-slug');
  const linkForm = document.getElementById('leads-link-form');

  function closeLinkModal() {
    if (!linkBackdrop) return;
    linkBackdrop.classList.remove('open');
    linkBackdrop.setAttribute('aria-hidden', 'true');
  }

  document.getElementById('leads-link-btn')?.addEventListener('click', () => {
    if (!linkBackdrop || !linkEmailSelect || !linkSlugSelect) return;
    const unlinkedEmails = lastLeads.filter((l) => l.email && !l.linkedin);
    const unlinkedLis = lastLeads.filter((l) => l.linkedin && !l.email);
    linkEmailSelect.innerHTML = unlinkedEmails.length
      ? unlinkedEmails.map((l) => `<option value="${escapeHtml(l.email)}">${escapeHtml(l.email)}</option>`).join('')
      : '<option value="">No unlinked emails</option>';
    linkSlugSelect.innerHTML = unlinkedLis.length
      ? unlinkedLis.map((l) => `<option value="${escapeHtml(l.linkedin)}">${escapeHtml(l.linkedin)}</option>`).join('')
      : '<option value="">No unlinked LinkedIn profiles</option>';
    linkBackdrop.classList.add('open');
    linkBackdrop.setAttribute('aria-hidden', 'false');
  });

  document.getElementById('leads-campaign-filter')?.addEventListener('change', () => renderLeads(lastLeads));
  document.getElementById('leads-source-filter')?.addEventListener('change', () => renderLeads(lastLeads));

  // ── Create Campaign from Selected Leads ───────────────────────────────────
  const createCampBtn = document.getElementById('leads-create-camp-btn');
  const cancelSelectBtn = document.getElementById('leads-cancel-select-btn');
  const campBackdrop = document.getElementById('leads-camp-modal-backdrop');
  const campForm = document.getElementById('leads-camp-form');
  const campCopySel = document.getElementById('leads-camp-copy-select');
  const campStepsList = document.getElementById('leads-camp-steps-list');
  let campSteps = [{ subject: '', body: '', delayDays: 0, delayHours: 0, delayMinutes: 0 }];

  function renderCampSteps() {
    if (!campStepsList) return;
    campStepsList.innerHTML = campSteps.map((s, idx) => `
      <div style="border:1px solid var(--line);border-radius:10px;padding:12px;background:#f8fafc;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap;">
          <strong>Email ${idx + 1}</strong>
          <div style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--mute);">
            ${idx === 0 ? 'Immediate' : `Delay:
              <input type="number" min="0" data-cs-d="${idx}" value="${s.delayDays || 0}" style="width:48px;padding:2px 4px;border:1px solid #cbd5e1;border-radius:6px;" /> d
              <input type="number" min="0" max="23" data-cs-h="${idx}" value="${s.delayHours || 0}" style="width:48px;padding:2px 4px;border:1px solid #cbd5e1;border-radius:6px;" /> h
              <input type="number" min="0" max="59" data-cs-m="${idx}" value="${s.delayMinutes || 0}" style="width:48px;padding:2px 4px;border:1px solid #cbd5e1;border-radius:6px;" /> m`}
            ${campSteps.length > 1 ? `<button type="button" data-cs-del="${idx}" class="btn-secondary" style="padding:2px 8px;font-size:11px;color:#dc2626;">Remove</button>` : ''}
          </div>
        </div>
        <input type="text" data-cs-subj="${idx}" value="${escapeHtml(s.subject || '')}" placeholder="Subject for Email ${idx + 1}" class="hub-input" style="margin-bottom:6px;" required />
        <textarea data-cs-body="${idx}" rows="3" placeholder="Body for Email ${idx + 1}" class="hub-textarea" required>${escapeHtml(s.body || '')}</textarea>
      </div>
    `).join('');
    campStepsList.querySelectorAll('[data-cs-subj]').forEach((el) => el.addEventListener('input', () => { campSteps[el.dataset.csSubj].subject = el.value; }));
    campStepsList.querySelectorAll('[data-cs-body]').forEach((el) => el.addEventListener('input', () => { campSteps[el.dataset.csBody].body = el.value; }));
    campStepsList.querySelectorAll('[data-cs-d]').forEach((el) => el.addEventListener('input', () => { campSteps[el.dataset.csD].delayDays = parseInt(el.value || 0, 10); }));
    campStepsList.querySelectorAll('[data-cs-h]').forEach((el) => el.addEventListener('input', () => { campSteps[el.dataset.csH].delayHours = parseInt(el.value || 0, 10); }));
    campStepsList.querySelectorAll('[data-cs-m]').forEach((el) => el.addEventListener('input', () => { campSteps[el.dataset.csM].delayMinutes = parseInt(el.value || 0, 10); }));
    campStepsList.querySelectorAll('[data-cs-del]').forEach((el) => el.addEventListener('click', () => { campSteps.splice(parseInt(el.dataset.csDel, 10), 1); renderCampSteps(); }));
  }

  function exitSelectMode() {
    selectMode = false;
    selectedEmails.clear();
    if (createCampBtn) createCampBtn.textContent = '+ Create Campaign';
    if (cancelSelectBtn) cancelSelectBtn.style.display = 'none';
    renderLeads(lastLeads);
  }

  createCampBtn?.addEventListener('click', async () => {
    if (!selectMode) {
      selectMode = true;
      selectedEmails.clear();
      createCampBtn.textContent = 'Continue (0 selected)';
      if (cancelSelectBtn) cancelSelectBtn.style.display = 'inline-flex';
      renderLeads(lastLeads);
      return;
    }
    if (!selectedEmails.size) {
      alert('Please select at least 1 lead.');
      return;
    }
    document.getElementById('leads-camp-count').textContent = `${selectedEmails.size} lead${selectedEmails.size === 1 ? '' : 's'} selected`;
    if (campCopySel) {
      const r = await fetch('/api/campaigns');
      const d = await r.json().catch(() => ({}));
      const list = d.campaigns || [];
      campCopySel.innerHTML = '<option value="">Start from scratch</option>' +
        list.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('');
    }
    renderCampSteps();
    campBackdrop?.classList.add('open');
    campBackdrop?.setAttribute('aria-hidden', 'false');
  });

  function closeCampModal() {
    campBackdrop?.classList.remove('open');
    campBackdrop?.setAttribute('aria-hidden', 'true');
    campForm?.reset();
    if (campCopySel) campCopySel.value = '';
    campSteps = [{ subject: '', body: '', delayDays: 0, delayHours: 0, delayMinutes: 0 }];
    renderCampSteps();
  }

  cancelSelectBtn?.addEventListener('click', exitSelectMode);
  document.getElementById('leads-camp-close')?.addEventListener('click', closeCampModal);
  document.getElementById('leads-camp-cancel')?.addEventListener('click', closeCampModal);
  campBackdrop?.addEventListener('click', (e) => { if (e.target === campBackdrop) closeCampModal(); });
  document.getElementById('leads-camp-add-step')?.addEventListener('click', () => {
    campSteps.push({ subject: '', body: '', delayDays: 2, delayHours: 0, delayMinutes: 0 });
    renderCampSteps();
  });

  campCopySel?.addEventListener('change', async () => {
    const cid = campCopySel.value;
    if (!cid) {
      campSteps = [{ subject: '', body: '', delayDays: 0, delayHours: 0, delayMinutes: 0 }];
      renderCampSteps();
      return;
    }
    const r = await fetch(`/api/campaigns/${cid}`);
    const d = await r.json().catch(() => ({}));
    if (d.campaign?.from_email) document.getElementById('leads-camp-from').value = d.campaign.from_email;
    if (Array.isArray(d.steps) && d.steps.length) {
      campSteps = d.steps.map((s) => ({
        subject: s.subject || '',
        body: s.body || '',
        delayDays: s.delay_days || 0,
        delayHours: s.delay_hours || 0,
        delayMinutes: s.delay_minutes || 0,
      }));
      renderCampSteps();
    }
  });

  campForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('leads-camp-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Launching...';
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: document.getElementById('leads-camp-name').value.trim(),
          type: 'sequence',
          apiKey: document.getElementById('leads-camp-apikey').value.trim(),
          fromEmail: document.getElementById('leads-camp-from').value.trim(),
          steps: campSteps,
          contacts: [...selectedEmails].map((email) => ({ email })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to launch campaign');
      campBackdrop?.classList.remove('open');
      exitSelectMode();
      fetchLeads();
    } catch (err) {
      alert(err.message);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Launch Campaign';
    }
  });
  document.getElementById('leads-link-close')?.addEventListener('click', closeLinkModal);
  document.getElementById('leads-link-cancel')?.addEventListener('click', closeLinkModal);
  linkBackdrop?.addEventListener('click', (e) => { if (e.target === linkBackdrop) closeLinkModal(); });

  linkForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = linkEmailSelect?.value || '';
    const linkedinSlug = linkSlugSelect?.value || '';
    if (!email || !linkedinSlug) return;
    const res = await fetch('/api/leads/link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, linkedinSlug }),
    });
    if (res.ok) {
      closeLinkModal();
      await fetchLeads();
    }
  });

  fetchLeads();
})();
