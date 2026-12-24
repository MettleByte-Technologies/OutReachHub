import { PublicNavbar } from '@/shared/components/PublicNavbar';
import { InfoFooter } from '@/shared/components/PublicFooter';

export function TermsPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PublicNavbar active="terms" />

      <main className="hub-page-container" style={{ flex: 1 }}>
        <div className="terms-body">
          <div className="hub-page-header">
            <h1 className="hub-page-title">Terms of Use</h1>
            <p className="hub-page-subtitle">Please read these terms carefully before using Outreach Hub.</p>
          </div>

          <div className="terms-meta">
            <span className="terms-badge">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              Internal Tool
            </span>
            <span className="terms-updated">Last updated: November 2026</span>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">1</span>
              Acceptance of Terms
            </h2>
            <p>By accessing or using Outreach Hub, you agree to be bound by these Terms of Use. If you do not agree, do not use this application.</p>
            <p>These terms apply to all users who have been granted access to the platform, including employees and authorized contractors of MettleByte Technologies.</p>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">2</span>
              Permitted Use
            </h2>
            <p>Outreach Hub is an internal tool provided exclusively for authorized business outreach. You may use it to:</p>
            <ul>
              <li>Send bulk emails to prospects and contacts for legitimate business purposes</li>
              <li>Queue and manage LinkedIn connection requests within safe daily limits</li>
              <li>Track email delivery, open, and click events</li>
              <li>Import and manage contact lists via Excel or CSV files</li>
            </ul>
            <div className="terms-highlight">
              ⚠️ This tool must only be used for professional, opt-in outreach. Sending unsolicited spam or using this tool for personal use is strictly prohibited.
            </div>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">3</span>
              Prohibited Activities
            </h2>
            <p>You must not use Outreach Hub to:</p>
            <ul>
              <li>Send unsolicited, deceptive, or misleading emails</li>
              <li>Violate LinkedIn&apos;s Terms of Service or any applicable platform policies</li>
              <li>Harvest or scrape email addresses or personal data without consent</li>
              <li>Send content that is abusive, discriminatory, or illegal</li>
              <li>Attempt to bypass daily LinkedIn request limits or rate limits</li>
              <li>Share your login credentials with unauthorized individuals</li>
              <li>Reverse-engineer, copy, or redistribute any part of this application</li>
            </ul>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">4</span>
              Data &amp; Privacy
            </h2>
            <p>All email send history, tracking events, and LinkedIn outreach records are stored in a private database and are only accessible to the account holder and authorized administrators.</p>
            <p>Contact lists uploaded via Excel or CSV files are processed in memory and are not permanently stored on the server unless explicitly saved as part of the LinkedIn queue.</p>
            <p>You are responsible for ensuring that any personal data you upload or process through this tool complies with applicable data protection laws, including GDPR and CAN-SPAM.</p>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">5</span>
              Third-Party Services
            </h2>
            <p>Outreach Hub integrates with the following third-party services, each governed by their own terms:</p>
            <ul>
              <li>
                <strong>Resend</strong> — used for email delivery. Subject to{' '}
                <a href="https://resend.com/terms" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand)', textDecoration: 'underline' }}>
                  Resend&apos;s Terms of Service
                </a>.
              </li>
              <li>
                <strong>Unipile</strong> — used for LinkedIn automation. Subject to{' '}
                <a href="https://www.unipile.com/terms" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand)', textDecoration: 'underline' }}>
                  Unipile&apos;s Terms of Service
                </a>.
              </li>
              <li>
                <strong>LinkedIn</strong> — connection requests are sent via your linked account. You remain responsible for complying with{' '}
                <a href="https://www.linkedin.com/legal/user-agreement" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand)', textDecoration: 'underline' }}>
                  LinkedIn&apos;s User Agreement
                </a>.
              </li>
            </ul>
            <p>MettleByte Technologies is not liable for any actions taken by these third-party services, including email delivery failures or account restrictions.</p>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">6</span>
              Account Responsibility
            </h2>
            <p>You are responsible for all activity that occurs under your account. Keep your credentials secure and do not share your login with others.</p>
            <p>Report any unauthorized access or suspicious activity to your administrator immediately.</p>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">7</span>
              Limitation of Liability
            </h2>
            <p>Outreach Hub is provided &ldquo;as is&rdquo; without warranties of any kind. MettleByte Technologies is not liable for:</p>
            <ul>
              <li>Emails that are not delivered, bounced, or marked as spam</li>
              <li>LinkedIn account restrictions resulting from automated activity</li>
              <li>Loss of data due to database or infrastructure failures</li>
              <li>Any indirect or consequential damages arising from use of this tool</li>
            </ul>
          </div>

          <div className="terms-section">
            <h2 className="terms-section-heading">
              <span className="terms-section-num">8</span>
              Changes to These Terms
            </h2>
            <p>These terms may be updated from time to time. Continued use of Outreach Hub after changes are posted constitutes acceptance of the updated terms.</p>
            <p>Users will be notified of significant changes via the application or by email.</p>
          </div>

          <div className="terms-contact-box">
            <div className="terms-contact-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                <polyline points="22,6 12,13 2,6" />
              </svg>
            </div>
            <div>
              <p className="terms-contact-title">Questions about these terms?</p>
              <p className="terms-contact-text">
                Contact the administrator at <a href="mailto:contact@mettlebyte.com">contact@mettlebyte.com</a> for any questions or concerns regarding these Terms of Use.
              </p>
            </div>
          </div>
        </div>
      </main>

      <InfoFooter />
    </div>
  );
}
