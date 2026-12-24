import { Link } from 'react-router-dom';

export type PublicNavActive = 'landing' | 'faq' | 'terms' | 'privacy';

export function PublicNavbar({ active }: { active?: PublicNavActive }) {
  return (
    <nav className="land-nav">
      <div className="land-nav-inner">
        <Link to="/" className="hub-brand">
          <img
            src="/images/logo-full-dark.png"
            alt="Outreach Hub"
            style={{ height: '40px', objectFit: 'contain' }}
          />
          <img
            src="/images/logo-text-dark.png"
            alt="Outreach Hub"
            style={{ height: '30px', objectFit: 'contain' }}
          />
        </Link>

        <div className="land-nav-links">
          <Link to="/#features" className="land-nav-link">
            Features
          </Link>
          <Link to="/#how-it-works" className="land-nav-link">
            How it works
          </Link>
          <Link
            to="/faq"
            className={`land-nav-link ${active === 'faq' ? 'land-nav-link-active' : ''}`}
          >
            FAQ
          </Link>
          <Link
            to="/terms"
            className={`land-nav-link ${active === 'terms' ? 'land-nav-link-active' : ''}`}
          >
            Terms
          </Link>
          <Link
            to="/privacy"
            className={`land-nav-link ${active === 'privacy' ? 'land-nav-link-active' : ''}`}
          >
            Privacy
          </Link>
        </div>

        <Link to="/login" className="land-nav-cta">
          Log in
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
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        </Link>
      </div>
    </nav>
  );
}
