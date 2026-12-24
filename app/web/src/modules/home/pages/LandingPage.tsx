import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { PublicNavbar } from '@/shared/components/PublicNavbar';

export function LandingPage() {
  const location = useLocation();

  useEffect(() => {
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [location.hash]);

  return (
    <div className="land-page">
      <PublicNavbar active="landing" />

      {/* Hero */}
      <section className="land-hero">
        <div className="land-hero-eyebrow">
          <span className="land-hero-eyebrow-dot" />
          Internal outreach platform by MettleByte Technologies
        </div>

        <h1 className="land-hero-title">
          Email campaigns &amp;<br />
          <span className="land-hero-title-accent">LinkedIn outreach</span><br />
          in one place.
        </h1>

        <p className="land-hero-desc">
          Send bulk emails, queue LinkedIn connection requests with safe daily limits, and track every open, click, and
          reply — without switching tools.
        </p>

        <div className="land-hero-actions">
          <Link to="/login" className="land-btn-primary">
            Log in to your workspace
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </Link>
        </div>

        <div className="land-hero-stats">
          <div className="land-stat">
            <div className="land-stat-num">10×</div>
            <div className="land-stat-label">Faster than manual outreach</div>
          </div>
          <div className="land-stat-divider" />
          <div className="land-stat">
            <div className="land-stat-num">15/day</div>
            <div className="land-stat-label">Safe LinkedIn request limit</div>
          </div>
          <div className="land-stat-divider" />
          <div className="land-stat">
            <div className="land-stat-num">100%</div>
            <div className="land-stat-label">Email delivery tracking</div>
          </div>
          <div className="land-stat-divider" />
          <div className="land-stat">
            <div className="land-stat-num">2-in-1</div>
            <div className="land-stat-label">Email + LinkedIn in one tool</div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section
        id="features"
        style={{
          backgroundColor: 'var(--surface)',
          borderTop: '1px solid var(--line)',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <div className="land-section">
          <div className="land-section-label">Features</div>
          <h2 className="land-section-title">
            Everything you need<br />for outreach at scale.
          </h2>
          <p className="land-section-desc">
            Purpose-built tools for modern sales and recruiting teams who need results, not complexity.
          </p>

          <div className="land-features-grid">
            <div className="land-feature-card">
              <div className="land-feature-icon fi-purple">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                  <polyline points="22,6 12,13 2,6" />
                </svg>
              </div>
              <div className="land-feature-title">Bulk Email Sending</div>
              <p className="land-feature-desc">
                Upload an Excel or CSV file and send personalized emails to hundreds of contacts in seconds using the Resend API.
              </p>
            </div>

            <div className="land-feature-card">
              <div className="land-feature-icon fi-teal">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
              </div>
              <div className="land-feature-title">Email Tracking</div>
              <p className="land-feature-desc">
                Track delivered, opened, clicked, and complained events in real time via Resend webhooks. Know exactly who engaged.
              </p>
            </div>

            <div className="land-feature-card">
              <div className="land-feature-icon fi-blue">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.32 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.79M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                </svg>
              </div>
              <div className="land-feature-title">LinkedIn Outreach</div>
              <p className="land-feature-desc">
                Queue personal and company connection requests with automated daily limits to keep your account safe.
              </p>
            </div>

            <div className="land-feature-card">
              <div className="land-feature-icon fi-green">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M3 9h18M9 21V9" />
                </svg>
              </div>
              <div className="land-feature-title">Excel / CSV Import</div>
              <p className="land-feature-desc">
                Drop in any spreadsheet or CSV. Outreach Hub automatically extracts email addresses and LinkedIn profile URLs.
              </p>
            </div>

            <div className="land-feature-card">
              <div className="land-feature-icon fi-warn">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </div>
              <div className="land-feature-title">Smart Daily Limits</div>
              <p className="land-feature-desc">
                Automated throttling ensures LinkedIn requests stay within safe limits each day, preventing account restrictions.
              </p>
            </div>

            <div className="land-feature-card">
              <div className="land-feature-icon fi-dark">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
              </div>
              <div className="land-feature-title">Secure &amp; Private</div>
              <p className="land-feature-desc">
                All data stored in a private PostgreSQL database. Passwords hashed, sessions encrypted, no third-party tracking.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Email feature split */}
      <section>
        <div className="land-section">
          <div className="land-split">
            <div>
              <div className="land-section-label">Email Campaigns</div>
              <h2 className="land-section-title">
                Send to hundreds.<br />Track every open.
              </h2>
              <p className="land-section-desc">
                Import your contact list, craft your message, and send in batches. Every delivery, open, and click event is recorded automatically.
              </p>
              <ul style={{ paddingLeft: '20px', margin: '0 0 32px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <li style={{ fontSize: '14px', color: 'var(--mute)', lineHeight: 1.6 }}>
                  <strong style={{ color: 'var(--ink)' }}>Batch sending</strong> — sends in groups of 10 with safe delays between batches
                </li>
                <li style={{ fontSize: '14px', color: 'var(--mute)', lineHeight: 1.6 }}>
                  <strong style={{ color: 'var(--ink)' }}>Webhook tracking</strong> — real-time delivery and engagement events via Resend
                </li>
                <li style={{ fontSize: '14px', color: 'var(--mute)', lineHeight: 1.6 }}>
                  <strong style={{ color: 'var(--ink)' }}>Full history</strong> — every send stored with recipient, subject, and timestamps
                </li>
              </ul>
              <Link to="/login" className="land-btn-primary" style={{ fontSize: '14px', padding: '11px 22px' }}>
                Open email sending
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </Link>
            </div>

            <div className="land-split-visual">
              <div className="mock-header">
                <span className="mock-title">Recent sends</span>
                <span className="mock-badge">✓ 6 delivered</span>
              </div>
              <div className="mock-row">
                <div className="mock-avatar" style={{ background: 'var(--mail-soft)', color: 'var(--mail)' }}>A</div>
                <div className="mock-info">
                  <div className="mock-name">alex@techcorp.com</div>
                  <div className="mock-email-addr">Partnership opportunity</div>
                </div>
                <span className="mock-pill" style={{ background: 'var(--ok-soft)', color: 'var(--ok)' }}>Opened</span>
              </div>
              <div className="mock-row">
                <div className="mock-avatar" style={{ background: 'var(--soft)', color: 'var(--brand)' }}>S</div>
                <div className="mock-info">
                  <div className="mock-name">sara@ventures.io</div>
                  <div className="mock-email-addr">Partnership opportunity</div>
                </div>
                <span className="mock-pill" style={{ background: 'var(--soft)', color: 'var(--brand)' }}>Clicked</span>
              </div>
              <div className="mock-row">
                <div className="mock-avatar" style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}>M</div>
                <div className="mock-info">
                  <div className="mock-name">mike@growth.co</div>
                  <div className="mock-email-addr">Partnership opportunity</div>
                </div>
                <span className="mock-pill" style={{ background: 'var(--line)', color: 'var(--mute)' }}>Delivered</span>
              </div>
              <div className="mock-row">
                <div className="mock-avatar" style={{ background: 'var(--li-soft)', color: 'var(--li)' }}>J</div>
                <div className="mock-info">
                  <div className="mock-name">jen@startup.dev</div>
                  <div className="mock-email-addr">Partnership opportunity</div>
                </div>
                <span className="mock-pill" style={{ background: 'var(--ok-soft)', color: 'var(--ok)' }}>Opened</span>
              </div>
              <div className="mock-row">
                <div className="mock-avatar" style={{ background: 'var(--mail-soft)', color: 'var(--mail)' }}>R</div>
                <div className="mock-info">
                  <div className="mock-name">rob@agency.com</div>
                  <div className="mock-email-addr">Partnership opportunity</div>
                </div>
                <span className="mock-pill" style={{ background: 'var(--line)', color: 'var(--mute)' }}>Delivered</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* LinkedIn feature split */}
      <section
        style={{
          backgroundColor: 'var(--surface)',
          borderTop: '1px solid var(--line)',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <div className="land-section">
          <div className="land-split reverse">
            <div>
              <div className="land-section-label">LinkedIn Outreach</div>
              <h2 className="land-section-title">
                Connect at scale.<br />Stay safe doing it.
              </h2>
              <p className="land-section-desc">
                Queue hundreds of LinkedIn connection requests. The automation engine sends them daily within safe limits so your account is never at risk.
              </p>
              <ul style={{ paddingLeft: '20px', margin: '0 0 32px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <li style={{ fontSize: '14px', color: 'var(--mute)', lineHeight: 1.6 }}>
                  <strong style={{ color: 'var(--ink)' }}>Personal &amp; company</strong> — send to individual profiles or via company pages
                </li>
                <li style={{ fontSize: '14px', color: 'var(--mute)', lineHeight: 1.6 }}>
                  <strong style={{ color: 'var(--ink)' }}>15 requests/day</strong> — configurable daily limit keeps accounts safe
                </li>
                <li style={{ fontSize: '14px', color: 'var(--mute)', lineHeight: 1.6 }}>
                  <strong style={{ color: 'var(--ink)' }}>Outreach history</strong> — track who accepted, who&apos;s pending, and when
                </li>
              </ul>
              <Link to="/login" className="land-btn-primary" style={{ background: 'var(--li)', fontSize: '14px', padding: '11px 22px' }}>
                Open LinkedIn outreach
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </Link>
            </div>

            <div className="land-split-visual">
              <div className="mock-header">
                <span className="mock-title">LinkedIn queue</span>
                <span className="mock-badge" style={{ background: 'var(--li-soft)', color: 'var(--li)' }}>8 / 15 today</span>
              </div>
              <div className="mock-li-card">
                <div className="mock-li-avatar">P</div>
                <div className="mock-li-info">
                  <div className="mock-li-name">Priya Sharma</div>
                  <div className="mock-li-role">Head of Growth · Acme Corp</div>
                </div>
                <span className="mock-pill" style={{ background: 'var(--ok-soft)', color: 'var(--ok)' }}>Accepted</span>
              </div>
              <div className="mock-li-card">
                <div className="mock-li-avatar">D</div>
                <div className="mock-li-info">
                  <div className="mock-li-name">David Kim</div>
                  <div className="mock-li-role">VP Engineering · Nexus AI</div>
                </div>
                <span className="mock-pill" style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}>Pending</span>
              </div>
              <div className="mock-li-card">
                <div className="mock-li-avatar">L</div>
                <div className="mock-li-info">
                  <div className="mock-li-name">Laura Chen</div>
                  <div className="mock-li-role">Founder · Stealth Startup</div>
                </div>
                <span className="mock-pill" style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}>Pending</span>
              </div>
              <div className="mock-li-card">
                <div className="mock-li-avatar">T</div>
                <div className="mock-li-info">
                  <div className="mock-li-name">Tom Wallace</div>
                  <div className="mock-li-role">CTO · Buildware Inc</div>
                </div>
                <span className="mock-pill" style={{ background: 'var(--ok-soft)', color: 'var(--ok)' }}>Accepted</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works">
        <div className="land-section" style={{ textAlign: 'center' }}>
          <div className="land-section-label">How it works</div>
          <h2 className="land-section-title" style={{ maxWidth: '500px', margin: '0 auto 16px' }}>
            Up and running<br />in minutes.
          </h2>
          <p className="land-section-desc" style={{ margin: '0 auto 60px' }}>
            No complex setup. Just log in, connect your tools, and start sending.
          </p>

          <div className="land-steps">
            <div className="land-step">
              <div className="land-step-num">1</div>
              <div className="land-step-title">Log in to your workspace</div>
              <p className="land-step-desc">Sign in with your team credentials to open your onboarding guide and workspace.</p>
            </div>
            <div className="land-step">
              <div className="land-step-num">2</div>
              <div className="land-step-title">Add your API keys</div>
              <p className="land-step-desc">Connect your Resend API key for email and Unipile for LinkedIn.</p>
            </div>
            <div className="land-step">
              <div className="land-step-num">3</div>
              <div className="land-step-title">Import your contacts</div>
              <p className="land-step-desc">Upload an Excel or CSV file, or paste LinkedIn profile URLs.</p>
            </div>
            <div className="land-step">
              <div className="land-step-num">4</div>
              <div className="land-step-title">Send &amp; track</div>
              <p className="land-step-desc">Launch your campaign and watch opens, clicks, and acceptances roll in.</p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Banner */}
      <section>
        <div className="land-section" style={{ paddingTop: 0 }}>
          <div className="land-cta-banner">
            <h2 className="land-cta-title">Ready to scale your outreach?</h2>
            <p className="land-cta-desc">Join your team on Outreach Hub and start sending smarter today.</p>
            <Link to="/login" className="land-cta-btn">
              Log in to Outreach Hub
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="land-footer">
        <div className="land-footer-inner">
          <div>
            <Link to="/" className="hub-brand" style={{ marginBottom: '6px', display: 'inline-flex' }}>
              <img src="/images/logo-text-dark.png" alt="Outreach Hub" style={{ height: '28px', objectFit: 'contain' }} />
            </Link>
            <div className="land-footer-copy" style={{ marginTop: '6px' }}>
              &copy; 2026 MettleByte Technologies. All rights reserved.
            </div>
          </div>
          <div className="land-footer-links">
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <Link to="/terms">Terms of Use</Link>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/login">Log in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
