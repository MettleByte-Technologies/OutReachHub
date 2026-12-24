import { PublicNavbar } from '@/shared/components/PublicNavbar';
import { InfoFooter } from '@/shared/components/PublicFooter';

export function PrivacyPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PublicNavbar active="privacy" />

      <main className="hub-page-container" style={{ flex: 1 }}>
        <div className="terms-body">
          <div className="hub-page-header">
            <h1 className="hub-page-title">Privacy Policy</h1>
            <p className="hub-page-subtitle">How Outreach Hub collects, uses, and protects your data.</p>
          </div>

          <div className="terms-meta">
            <span className="terms-badge">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              MettleByte Technologies
            </span>
            <span className="terms-updated">Last updated: November 2026</span>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">1</span>
              Overview
            </h2>
            <p>
              MettleByte Technologies (&ldquo;we&rdquo;, &ldquo;our&rdquo;, &ldquo;us&rdquo;) operates Outreach Hub, an internal tool for bulk email sending and LinkedIn outreach management. This Privacy Policy explains what data we collect, why we collect it, and how it is stored and protected.
            </p>
            <p>By using Outreach Hub, you agree to the practices described in this policy.</p>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">2</span>
              Data We Collect
            </h2>
            <p>We collect only the data necessary to operate the platform:</p>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Data Type</th>
                  <th>What We Collect</th>
                  <th>Why</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Account data</strong></td>
                  <td>Name, email address, hashed password</td>
                  <td>Authentication and user identification</td>
                </tr>
                <tr>
                  <td><strong>Session data</strong></td>
                  <td>Session tokens, IP address, user agent</td>
                  <td>Secure login session management</td>
                </tr>
                <tr>
                  <td><strong>Email send records</strong></td>
                  <td>Recipient address, subject, sender, timestamp</td>
                  <td>Tracking and history of sent emails</td>
                </tr>
                <tr>
                  <td><strong>Email events</strong></td>
                  <td>Delivery, open, click, complaint events</td>
                  <td>Email engagement tracking via Resend webhooks</td>
                </tr>
                <tr>
                  <td><strong>LinkedIn outreach</strong></td>
                  <td>Profile URL, display name, outreach type, status</td>
                  <td>Managing and tracking LinkedIn connection requests</td>
                </tr>
                <tr>
                  <td><strong>Uploaded files</strong></td>
                  <td>Excel/CSV contact lists</td>
                  <td>Parsing email addresses for bulk sending (processed in memory, not stored permanently)</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">3</span>
              How We Use Your Data
            </h2>
            <p>Data collected is used solely for:</p>
            <ul>
              <li>Authenticating users and maintaining secure sessions</li>
              <li>Sending emails on your behalf via the Resend API</li>
              <li>Tracking email delivery and engagement events</li>
              <li>Managing and scheduling LinkedIn outreach requests via Unipile</li>
              <li>Displaying your outreach history and statistics on the dashboard</li>
            </ul>
            <div className="terms-highlight">
              🔒 We do not sell, rent, or share your data with any third parties for marketing or advertising purposes.
            </div>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">4</span>
              Data Storage &amp; Security
            </h2>
            <p>All data is stored in a PostgreSQL database. The following security measures are in place:</p>
            <ul>
              <li>Passwords are stored as one-way cryptographic hashes — never in plain text</li>
              <li>Session tokens are unique, randomly generated, and expire after 7 days</li>
              <li>Database access is restricted to the application server only</li>
              <li>All communication between your browser and the server is encrypted via HTTPS</li>
            </ul>
            <p>While we take reasonable precautions, no system is completely secure. You are responsible for keeping your login credentials confidential.</p>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">5</span>
              Third-Party Services
            </h2>
            <p>Outreach Hub uses the following third-party services that may process your data:</p>
            <ul>
              <li>
                <strong>Resend</strong> — processes email sends and delivers webhook events for tracking. See{' '}
                <a href="https://resend.com/privacy" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand)' }}>
                  Resend&apos;s Privacy Policy
                </a>.
              </li>
              <li>
                <strong>Unipile</strong> — processes LinkedIn connection requests on your behalf. See{' '}
                <a href="https://www.unipile.com/privacy" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand)' }}>
                  Unipile&apos;s Privacy Policy
                </a>.
              </li>
            </ul>
            <p>We share only the minimum data required for these services to function. We do not share your account credentials or personal information beyond what is necessary.</p>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">6</span>
              Cookies &amp; Local Storage
            </h2>
            <p>Outreach Hub uses the following browser storage mechanisms:</p>
            <ul>
              <li><strong>HttpOnly Cookie</strong> — stores your session token securely. Cannot be accessed by JavaScript. Expires after 7 days.</li>
              <li><strong>localStorage</strong> — stores your name and email for display purposes in the navigation bar. Cleared on logout.</li>
            </ul>
            <p>We do not use tracking cookies, advertising cookies, or any third-party analytics cookies.</p>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">7</span>
              Data Retention
            </h2>
            <p>We retain data for as long as your account is active or as needed to operate the platform:</p>
            <ul>
              <li><strong>Session data</strong> — automatically expires after 7 days of inactivity</li>
              <li><strong>Email send history</strong> — retained indefinitely unless manually deleted by an administrator</li>
              <li><strong>LinkedIn outreach history</strong> — retained indefinitely unless manually deleted</li>
              <li><strong>Uploaded contact files</strong> — processed in memory only, not stored after the request completes</li>
            </ul>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">8</span>
              Your Rights
            </h2>
            <p>As a user of Outreach Hub, you have the right to:</p>
            <ul>
              <li>Access the personal data we hold about you</li>
              <li>Request correction of inaccurate data</li>
              <li>Request deletion of your account and associated data</li>
              <li>Request a copy of your outreach history</li>
            </ul>
            <p>To exercise any of these rights, contact the administrator at the email address below.</p>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">9</span>
              Changes to This Policy
            </h2>
            <p>
              This Privacy Policy may be updated from time to time. We will notify users of significant changes via the application or by email. Continued use of Outreach Hub after updates are posted constitutes acceptance of the revised policy.
            </p>
          </div>

          <div className="terms-contact-box">
            <div className="terms-contact-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                <polyline points="22,6 12,13 2,6" />
              </svg>
            </div>
            <div>
              <p className="terms-contact-title">Privacy questions or requests?</p>
              <p className="terms-contact-text">
                Contact the data administrator at <a href="mailto:contact@mettlebyte.com">contact@mettlebyte.com</a> for any privacy-related questions, data access requests, or deletion requests.
              </p>
            </div>
          </div>
        </div>
      </main>

      <InfoFooter />
    </div>
  );
}
