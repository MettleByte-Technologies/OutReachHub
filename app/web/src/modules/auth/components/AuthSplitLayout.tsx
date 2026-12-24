import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface AuthSplitLayoutProps {
  children: ReactNode;
  heroTitle?: string;
  heroDescription?: string;
  chips?: string[];
}

const DEFAULT_CHIPS = ['Bulk email', 'Connection requests', 'Permanent history'];

export function AuthSplitLayout({
  children,
  heroTitle = 'Email and LinkedIn outreach, in one place.',
  heroDescription = 'Send bulk emails, queue connection requests and track every reply without switching tools.',
  chips = DEFAULT_CHIPS,
}: AuthSplitLayoutProps) {
  return (
    <div className="auth-split-layout">
      <div className="auth-brand-panel">
        <div className="auth-brand-header">
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', textDecoration: 'none' }}>
            <img
              src="/images/logo-icon.png"
              alt="Outreach Hub"
              style={{ height: '70px', objectFit: 'contain', borderRadius: '5px' }}
            />
          </Link>
        </div>

        <div className="auth-brand-hero">
          <h1 className="auth-hero-title">{heroTitle}</h1>
          <p className="auth-hero-desc">{heroDescription}</p>
        </div>

        <div className="auth-chips-row">
          {chips.map((chip) => (
            <span key={chip} className="auth-chip">
              {chip}
            </span>
          ))}
        </div>
      </div>

      <div className="auth-form-panel">
        <div className="auth-form-container">
          <Link
            to="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              color: 'var(--mute)',
              textDecoration: 'none',
              marginBottom: '24px',
              transition: 'color 0.15s',
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M19 12H5M12 5l-7 7 7 7" />
            </svg>
            Back to home
          </Link>
          {children}
        </div>
      </div>
    </div>
  );
}
