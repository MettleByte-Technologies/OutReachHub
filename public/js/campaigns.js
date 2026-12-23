(function () {
  const tbody = document.getElementById('campaigns-tbody');
  const emptyEl = document.getElementById('campaigns-empty');
  const detailBackdrop = document.getElementById('camp-details-backdrop');
  const detailTitle = document.getElementById('camp-detail-title');
  const detailSub = document.getElementById('camp-detail-sub');
  const detailBody = document.getElementById('camp-detail-body');

  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  async function loadCampaigns() {
    const res = await fetch('/api/campaigns');
    if (!res.ok) return;
    const data = await res.json();
    renderCampaigns(data.campaigns || []);
  }

  function renderCampaigns(list) {
    if (!tbody) return;
    tbody.innerHTML = '';
    if (!list.length) {
      if (emptyEl) emptyEl.style.display = 'block';
      return;
    }
    if (emptyEl) emptyEl.style.display = 'none';

    list.forEach((c) => {
      const tr = document.createElement('tr');
      const created = c.created_at ? new Date(c.created_at).toLocaleDateString() : '—';
      const isPaused = c.status === 'Paused';
      const isActive = c.status === 'Active';

      tr.innerHTML = `
        <td><strong>${esc(c.name)}</strong><div style="font-size:12px; color:var(--mute);">${esc(c.from_email)}</div></td>
        <td>${c.type === 'sequence' ? 'Automated Sequence' : 'One-time'}</td>
        <td><button type="button" class="btn-secondary" data-contacts="${c.id}" style="padding:4px 10px; font-size:12px;">View contacts (${c.contact_count || 0})</button></td>
        <td>${c.sent_count || 0}</td>
        <td>${c.scheduled_count || 0}</td>
        <td><span class="status status-pending">${esc(c.status)}</span></td>
        <td>${esc(created)}</td>
        <td style="text-align:right; white-space:nowrap;">
          <button type="button" class="btn-secondary" data-view="${c.id}" style="padding:5px 10px; font-size:12px;">View</button>
          ${isActive ? `<button type="button" class="btn-secondary" data-pause="${c.id}" style="padding:5px 10px; font-size:12px;">Pause</button>` : ''}
          ${isPaused ? `<button type="button" class="btn-secondary" data-resume="${c.id}" style="padding:5px 10px; font-size:12px;">Resume</button>` : ''}
          <button type="button" class="btn-secondary" data-del="${c.id}" style="padding:5px 10px; font-size:12px; color:#dc2626;">Delete</button>
        </td>
      `;
      tbody.appendChild(tr);
    });

    async function confirmAction(title, message, type = 'primary') {
      if (window.HubModal && typeof window.HubModal.confirm === 'function') {
        return window.HubModal.confirm({ title, message, type });
      }
      return window.confirm(message);
    }

    tbody.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => openDetails(b.dataset.view)));
    tbody.querySelectorAll('[data-contacts]').forEach((b) => b.addEventListener('click', () => openContacts(b.dataset.contacts)));
    tbody.querySelectorAll('[data-pause]').forEach((b) => b.addEventListener('click', async () => {
      if (await confirmAction('Pause Campaign', 'Are you sure you want to pause this campaign?')) {
        action(b.dataset.pause, 'pause');
      }
    }));
    tbody.querySelectorAll('[data-resume]').forEach((b) => b.addEventListener('click', () => action(b.dataset.resume, 'resume')));
    tbody.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      if (await confirmAction('Delete Campaign', 'Are you sure you want to delete this campaign? This cannot be undone.', 'danger')) {
        await fetch(`/api/campaigns/${b.dataset.del}`, { method: 'DELETE' });
        loadCampaigns();
      }
    }));
  }

  async function action(id, act) {
    await fetch(`/api/campaigns/${id}/${act}`, { method: 'POST' });
    loadCampaigns();
  }

  async function openDetails(id) {
    const res = await fetch(`/api/campaigns/${id}`);
    if (!res.ok) return;
    const d = await res.json();
    const a = d.analytics || {};
    const c = d.campaign || {};
    const steps = d.steps || [];
    const enrollments = d.enrollments || [];
    const isActive = c.status === 'Active';
    const isPaused = c.status === 'Paused';

    const completedSteps = steps.filter((s) => enrollments.some((e) => e.status === 'completed' || Number(e.current_step || 0) > Number(s.step_number))).length;
    const statusLabel = steps.length > 0
      ? `${completedSteps}/${steps.length} ${completedSteps >= steps.length ? 'Completed' : 'Sent'}`
      : (c.status || 'Active');

    if (detailTitle) {
      detailTitle.innerHTML = `${esc(c.name || 'Campaign')} <span style="display:inline-flex;align-items:center;gap:5px;background:#e6f4f0;color:#0f766e;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600;vertical-align:middle;margin-left:8px;"><span style="width:6px;height:6px;border-radius:999px;background:#0f766e;"></span>${esc(statusLabel)}</span>`;
    }
    if (detailSub) {
      detailSub.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;color:var(--mute);font-size:13px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>From ${esc(c.from_email || '')}</span>`;
    }
    if (detailBody) {
      detailBody.innerHTML = `
        <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:10px; margin-bottom:20px;">
          <div style="background:#f8fafc;border-radius:12px;padding:12px 14px;">
            <div style="font-size:12px;color:var(--mute);margin-bottom:4px;">Contacts</div>
            <div style="font-size:22px;font-weight:700;color:var(--ink);">${a.totalContacts || 0}</div>
          </div>
          <div style="background:#f8fafc;border-radius:12px;padding:12px 14px;">
            <div style="font-size:12px;color:var(--mute);margin-bottom:4px;">Sent</div>
            <div style="font-size:22px;font-weight:700;color:var(--ink);">${a.totalSent || 0}</div>
          </div>
          <div style="background:#f8fafc;border-radius:12px;padding:12px 14px;">
            <div style="font-size:12px;color:var(--mute);margin-bottom:4px;">Open rate</div>
            <div style="font-size:22px;font-weight:700;color:var(--ink);">${a.openRate || 0}%</div>
            <div style="height:4px;background:#e2e8f0;border-radius:999px;margin-top:8px;overflow:hidden;"><div style="height:100%;width:${a.openRate || 0}%;background:#0f766e;"></div></div>
          </div>
          <div style="background:#f8fafc;border-radius:12px;padding:12px 14px;">
            <div style="font-size:12px;color:var(--mute);margin-bottom:4px;">Completion</div>
            <div style="font-size:22px;font-weight:700;color:var(--ink);">${a.completionRate || 0}%</div>
            <div style="height:4px;background:#e2e8f0;border-radius:999px;margin-top:8px;overflow:hidden;"><div style="height:100%;width:${a.completionRate || 0}%;background:#0f766e;"></div></div>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h4 style="margin:0;font-size:14px;font-weight:700;color:var(--ink);">Email sequence</h4>
          <span style="font-size:12.5px;color:var(--mute);">${steps.length} steps</span>
        </div>
        <div style="display:grid;gap:10px;">
        ${steps.map((s, idx) => {
        const sentForStep = enrollments.filter((e) => e.status === 'completed' || Number(e.current_step || 0) > Number(s.step_number)).length;
        const totalEnrolled = enrollments.length;
        const nextScheduled = enrollments
          .filter((e) => Number(e.current_step) === Number(s.step_number) && e.next_send_at)
          .map((e) => new Date(e.next_send_at).getTime())
          .sort((a2, b2) => a2 - b2)[0];
        const delayText = s.step_number === 1
          ? 'Immediate'
          : `After ${s.delay_days || 0}d ${s.delay_hours || 0}h ${s.delay_minutes || 0}m`;
        const stepBadge = sentForStep > 0
          ? `<span style="background:#e6f4f0;color:#0f766e;padding:3px 10px;border-radius:999px;font-size:11.5px;font-weight:600;">Sent ${sentForStep}/${totalEnrolled}</span>`
          : `<span style="background:#fef3c7;color:#b45309;padding:3px 10px;border-radius:999px;font-size:11.5px;font-weight:600;">Scheduled</span>`;
        const timelineIcon = sentForStep > 0
          ? `<div style="width:24px;height:24px;border-radius:999px;background:#0f766e;color:#fff;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex-shrink:0;">✓</div>`
          : `<div style="width:24px;height:24px;border-radius:999px;border:2px solid #d97706;color:#d97706;background:#fff;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex-shrink:0;">◷</div>`;
        const connector = idx < steps.length - 1 ? `<div style="width:2px;flex:1;background:#e2e8f0;margin:4px auto 0;"></div>` : '';
        return `
          <div style="display:flex;gap:12px;align-items:stretch;">
            <div style="display:flex;flex-direction:column;align-items:center;padding-top:12px;">
              ${timelineIcon}
              ${connector}
            </div>
            <div style="flex:1;padding:12px 14px;border:1px solid var(--line);border-radius:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <strong>Email ${s.step_number}</strong>
                  <span style="background:#f1f5f9;color:var(--mute);padding:2px 8px;border-radius:999px;font-size:11.5px;">${delayText}</span>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  ${stepBadge}
                  ${!sentForStep ? `<button type="button" class="btn-secondary" data-edit-step="${s.step_number}" style="padding:2px 8px;font-size:11.5px;">Edit</button>` : ''}
                </div>
              </div>
              <div style="font-size:13px;color:var(--ink);margin-top:6px;"><span style="color:var(--mute);margin-right:6px;">Subject</span>${esc(s.subject)}</div>
              ${!sentForStep && nextScheduled ? `<div style="font-size:12px;color:var(--mute);margin-top:4px;">Sends ${new Date(nextScheduled).toLocaleString()}</div>` : ''}
              ${!sentForStep ? `
                <div id="edit-step-form-${s.step_number}" style="display:none;margin-top:10px;padding-top:10px;border-top:1px solid var(--line);gap:8px;">
                  <input type="text" id="edit-step-subj-${s.step_number}" class="hub-input" value="${esc(s.subject)}" placeholder="Subject" style="margin-bottom:6px;" />
                  <textarea id="edit-step-body-${s.step_number}" class="hub-textarea" rows="3" placeholder="Body" style="margin-bottom:6px;">${esc(s.body || '')}</textarea>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <input type="datetime-local" id="edit-step-time-${s.step_number}" class="hub-input" style="max-width:220px;" value="${nextScheduled ? new Date(nextScheduled - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''}" />
                    <button type="button" class="btn-primary btn-email" data-save-step="${s.step_number}" style="padding:6px 14px;font-size:12px;">Save</button>
                    <button type="button" class="btn-secondary" data-cancel-step="${s.step_number}" style="padding:6px 12px;font-size:12px;">Cancel</button>
                  </div>
                </div>
              ` : ''}
            </div>
          </div>`;
      }).join('')}
        </div>
      `;

      detailBody.querySelectorAll('[data-edit-step]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const form = detailBody.querySelector(`#edit-step-form-${btn.dataset.editStep}`);
          if (form) form.style.display = form.style.display === 'none' ? 'block' : 'none';
        });
      });
      detailBody.querySelectorAll('[data-cancel-step]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const form = detailBody.querySelector(`#edit-step-form-${btn.dataset.cancelStep}`);
          if (form) form.style.display = 'none';
        });
      });
      detailBody.querySelectorAll('[data-save-step]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const num = btn.dataset.saveStep;
          const subject = detailBody.querySelector(`#edit-step-subj-${num}`)?.value;
          const body = detailBody.querySelector(`#edit-step-body-${num}`)?.value;
          const nextSendAt = detailBody.querySelector(`#edit-step-time-${num}`)?.value;
          btn.disabled = true;
          btn.textContent = 'Saving...';
          await fetch(`/api/campaigns/${c.id}/steps/${num}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subject,
              body,
              nextSendAt: nextSendAt ? new Date(nextSendAt).toISOString() : null,
            }),
          });
          openDetails(c.id);
        });
      });
    }
    detailBackdrop?.classList.add('open');
    detailBackdrop?.setAttribute('aria-hidden', 'false');
  }

  async function openContacts(id) {
    const res = await fetch(`/api/campaigns/${id}`);
    const d = await res.json();
    const list = d.enrollments || [];
    if (detailTitle) detailTitle.textContent = `${d.campaign?.name || 'Campaign'} · Contacts (${list.length})`;
    if (detailBody) {
      detailBody.innerHTML = `
        <div style="display:grid; gap:6px; max-height:320px; overflow-y:auto;">
          ${list.length
          ? list.map((e) => {
            const emailStr = typeof e.email === 'object' && e.email !== null ? (e.email.email || '') : (e.email || '');
            return `
                  <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; border:1px solid var(--line); border-radius:8px; font-size:13px;">
                    <span>${esc(emailStr)}</span>
                    <span style="color:var(--mute);">Step ${e.current_step || 0} · ${esc(e.status || 'Active')}</span>
                  </div>
                `;
          }).join('')
          : '<div style="font-size:13px; color:var(--mute);">No contacts enrolled.</div>'}
        </div>
      `;

      detailBody.querySelectorAll('[data-edit-step]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const form = detailBody.querySelector(`#edit-step-form-${btn.dataset.editStep}`);
          if (form) form.style.display = form.style.display === 'none' ? 'block' : 'none';
        });
      });
      detailBody.querySelectorAll('[data-cancel-step]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const form = detailBody.querySelector(`#edit-step-form-${btn.dataset.cancelStep}`);
          if (form) form.style.display = 'none';
        });
      });
      detailBody.querySelectorAll('[data-save-step]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const num = btn.dataset.saveStep;
          const subject = detailBody.querySelector(`#edit-step-subj-${num}`)?.value;
          const body = detailBody.querySelector(`#edit-step-body-${num}`)?.value;
          const nextSendAt = detailBody.querySelector(`#edit-step-time-${num}`)?.value;
          btn.disabled = true;
          btn.textContent = 'Saving...';
          await fetch(`/api/campaigns/${c.id}/steps/${num}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subject,
              body,
              nextSendAt: nextSendAt ? new Date(nextSendAt).toISOString() : null,
            }),
          });
          openDetails(c.id);
        });
      });
    }
    detailBackdrop?.classList.add('open');
    detailBackdrop?.setAttribute('aria-hidden', 'false');
  }

  document.getElementById('camp-detail-close')?.addEventListener('click', () => {
    detailBackdrop?.classList.remove('open');
    detailBackdrop?.setAttribute('aria-hidden', 'true');
  });
  detailBackdrop?.addEventListener('click', (e) => {
    if (e.target === detailBackdrop) {
      detailBackdrop.classList.remove('open');
      detailBackdrop.setAttribute('aria-hidden', 'true');
    }
  });

  loadCampaigns();
})();
