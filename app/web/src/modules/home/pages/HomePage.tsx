import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/modules/auth/AuthContext';
import { apiClient } from '@/shared/api/client';

interface TrackingStatsResponse {
  total_sent?: number | string;
  total_opened?: number | string;
}

interface LinkedInAutomationResponse {
  sentTodayCount?: number;
  dailyLimit?: number;
}

interface LinkedInHistoryResponse {
  records?: Array<{ status?: string }>;
}

interface DashboardStats {
  emailsSent: number;
  openRate: number;
  sentToday: number;
  dailyLimit: number;
  linkedinAccepted: number;
}

export function HomePage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats>({
    emailsSent: 0,
    openRate: 0,
    sentToday: 0,
    dailyLimit: 15,
    linkedinAccepted: 0,
  });

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      const [trackingRes, autoRes, historyRes] = await Promise.allSettled([
        apiClient.get<TrackingStatsResponse>('/api/tracking/stats'),
        apiClient.get<LinkedInAutomationResponse>('/api/linkedin/automation/status'),
        apiClient.get<LinkedInHistoryResponse>('/api/linkedin/history'),
      ]);

      if (!active) return;

      let emailsSent = 0;
      let openRate = 0;
      if (trackingRes.status === 'fulfilled') {
        const sent = Number(trackingRes.value.total_sent || 0);
        const opened = Number(trackingRes.value.total_opened || 0);
        emailsSent = Number.isFinite(sent) ? sent : 0;
        openRate = emailsSent > 0 ? Math.round((opened / emailsSent) * 100) : 0;
      }

      let sentToday = 0;
      let dailyLimit = 15;
      if (autoRes.status === 'fulfilled') {
        sentToday = autoRes.value.sentTodayCount ?? 0;
        dailyLimit = autoRes.value.dailyLimit ?? 15;
      }

      let linkedinAccepted = 0;
      if (historyRes.status === 'fulfilled') {
        linkedinAccepted = (historyRes.value.records || []).filter((r) => {
          const s = (r.status || '').toLowerCase();
          return s.includes('accept') && !s.includes('pending');
        }).length;
      }

      setStats({
        emailsSent,
        openRate,
        sentToday,
        dailyLimit,
        linkedinAccepted,
      });
    }

    void loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const quotaPct =
    stats.dailyLimit > 0
      ? Math.min(100, Math.max(6, Math.round((stats.sentToday / stats.dailyLimit) * 100)))
      : 6;

  return (
    <>
      <div
        className="home-hero-greeting"
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h1 className="hub-page-title">
            Hello, <span id="home-greeting-name">{user?.name || 'Jigar Shah'}</span>
          </h1>
          <p className="hub-page-subtitle">Pick a channel to start sending.</p>
        </div>
        <Link
          to="/onboarding"
          id="home-onboarding-btn"
          className="btn-secondary"
          style={{ textDecoration: 'none', fontSize: '13px', padding: '8px 14px' }}
        >
          View Onboarding Guide
        </Link>
      </div>

      {/* 4 Stat Cards Row */}
      <section className="hub-stats-grid">
        <div className="hub-stat-card">
          <div className="hub-stat-top">
            <span className="hub-stat-label">Emails sent this month</span>
            <span className="home-stat-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
            </span>
          </div>
          <span id="stat-emails-sent" className="hub-stat-num">
            {stats.emailsSent}
          </span>
        </div>

        <div className="hub-stat-card">
          <div className="hub-stat-top">
            <span className="hub-stat-label">Email open rate</span>
            <span className="home-stat-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </span>
          </div>
          <span id="stat-email-rate" className="hub-stat-num">
            {stats.openRate}%
          </span>
        </div>

        <div className="hub-stat-card">
          <div className="hub-stat-top">
            <span className="hub-stat-label">LinkedIn requests today</span>
            <span className="home-stat-badge">Daily limit {stats.dailyLimit}</span>
          </div>
          <span id="stat-li-today" className="hub-stat-num">
            {stats.sentToday} / {stats.dailyLimit}
          </span>
          <div className="home-stat-bar">
            <div className="home-stat-bar-fill" style={{ width: `${quotaPct}%` }} />
          </div>
        </div>

        <div className="hub-stat-card">
          <div className="hub-stat-top">
            <span className="hub-stat-label">Accepted invites</span>
            <span className="home-stat-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </span>
          </div>
          <span id="stat-li-accepted" className="hub-stat-num">
            {stats.linkedinAccepted}
          </span>
        </div>
      </section>

      {/* Two Large Action Tiles */}
      <section className="home-tiles-grid">
        <Link to="/email" className="home-tile home-tile-email">
          <div>
            <div className="home-tile-icon icon-email">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
            </div>
            <h2 className="home-tile-title">Send email</h2>
            <p className="home-tile-desc">
              Upload a spreadsheet or add addresses, write your message and send in bulk. Track opens and clicks.
            </p>
          </div>
          <div className="home-tile-link link-email">Open email sender</div>
        </Link>

        <Link to="/linkedin" className="home-tile home-tile-li">
          <div>
            <div className="home-tile-icon icon-li">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="7" width="20" height="14" rx="2" />
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
              </svg>
            </div>
            <h2 className="home-tile-title">LinkedIn outreach</h2>
            <p className="home-tile-desc">
              Import profiles, queue connection requests with safe daily limits and see who accepted.
            </p>
          </div>
          <div className="home-tile-link link-li">Open LinkedIn hub</div>
        </Link>
      </section>
    </>
  );
}
