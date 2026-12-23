document.addEventListener('DOMContentLoaded', async () => {
  // 1. Sync User Name
  const user = window.Auth ? window.Auth.getUser() : { name: 'Jigar Shah' };
  const greetingEl = document.getElementById('home-greeting-name');
  if (greetingEl && user && user.name) {
    greetingEl.textContent = user.name;
  }

  // 2. Load Email Stats
  try {
    const res = await fetch('/api/tracking/stats');
    if (res.ok) {
      const stats = await res.json();
      const totalSent = parseInt(stats.total_sent || 0, 10);
      const totalOpened = parseInt(stats.total_opened || 0, 10);
      const openRate = totalSent > 0 ? Math.round((totalOpened / totalSent) * 100) : 0;

      const sentEl = document.getElementById('stat-emails-sent');
      const rateEl = document.getElementById('stat-email-rate');
      if (sentEl) sentEl.textContent = totalSent;
      if (rateEl) rateEl.textContent = `${openRate}%`;
    }
  } catch {}

  // 3. Load LinkedIn Automation & Today Stats
  try {
    const res = await fetch('/api/linkedin/automation/status');
    if (res.ok) {
      const auto = await res.json();
      const liTodayEl = document.getElementById('stat-li-today');
      if (liTodayEl) {
        liTodayEl.textContent = `${auto.sentTodayCount || 0} / ${auto.dailyLimit || 15}`;
      }
    }
  } catch {}

  // 4. Load LinkedIn Accepted Invites
  try {
    const res = await fetch('/api/linkedin/history');
    if (res.ok) {
      const hist = await res.json();
      const accepted = (hist.records || []).filter(r => r.status === 'Accepted').length;
      const acceptedEl = document.getElementById('stat-li-accepted');
      if (acceptedEl) {
        acceptedEl.textContent = accepted;
      }
    }
  } catch {}
});
