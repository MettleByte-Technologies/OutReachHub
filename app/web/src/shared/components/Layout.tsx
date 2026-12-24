import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '@/modules/auth/AuthContext';
import { authApi } from '@/modules/auth/auth.api';
import { getOnboardingStatus, type OnboardingStatusResponse } from '@/modules/onboarding/onboarding.api';

function getInitials(name?: string | null, email?: string): string {
  const source = (name || email || 'OH').trim();
  return source.charAt(0).toUpperCase();
}

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [onboardingNav, setOnboardingNav] = useState<OnboardingStatusResponse['nav'] | null>(null);
  const [cpOpen, setCpOpen] = useState(false);
  const [cpCurrent, setCpCurrent] = useState('');
  const [cpNew, setCpNew] = useState('');
  const [cpConfirm, setCpConfirm] = useState('');
  const [cpShowCurrent, setCpShowCurrent] = useState(false);
  const [cpShowNew, setCpShowNew] = useState(false);
  const [cpShowConfirm, setCpShowConfirm] = useState(false);
  const [cpAlert, setCpAlert] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [cpSaving, setCpSaving] = useState(false);
  const [cpDone, setCpDone] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    getOnboardingStatus()
      .then((res) => {
        if (active && res.nav) {
          setOnboardingNav(res.nav);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleLogout = async () => {
    setProfileMenuOpen(false);
    await logout();
    navigate('/', { replace: true });
  };

  const openChangePassword = () => {
    setProfileMenuOpen(false);
    setCpCurrent('');
    setCpNew('');
    setCpConfirm('');
    setCpShowCurrent(false);
    setCpShowNew(false);
    setCpShowConfirm(false);
    setCpAlert(null);
    setCpSaving(false);
    setCpDone(false);
    setCpOpen(true);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setCpAlert(null);
    if (cpNew !== cpConfirm) {
      setCpAlert({ type: 'error', text: 'New passwords do not match.' });
      return;
    }
    if (cpNew.length < 6) {
      setCpAlert({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    setCpSaving(true);
    try {
      await authApi.changePassword({ currentPassword: cpCurrent, newPassword: cpNew });
      setCpAlert({ type: 'success', text: 'Password changed successfully!' });
      setCpDone(true);
      setTimeout(() => setCpOpen(false), 1500);
    } catch (err) {
      setCpAlert({
        type: 'error',
        text: err instanceof Error ? err.message : 'Something went wrong.',
      });
      setCpSaving(false);
    }
  };

  const remainingSteps = onboardingNav
    ? Math.max(0, onboardingNav.totalCount - onboardingNav.completedCount)
    : 0;
  const progressPct =
    onboardingNav && onboardingNav.totalCount > 0
      ? Math.round((onboardingNav.completedCount / onboardingNav.totalCount) * 100)
      : 0;

  return (
    <div className="hub-with-sidebar min-h-screen">
      {/* Sidebar / Top Bar (exact UI-Ref .hub-header) */}
      <header className="hub-header">
        <div className="hub-nav-inner">
          <Link to="/home" className="hub-brand">
            <img
              src="/images/logo-full.png"
              alt="Outreach Hub"
              style={{ height: '40px', objectFit: 'contain' }}
              className="dark:hidden"
            />
            <img
              src="/images/logo-text.png"
              alt="Outreach Hub"
              style={{ height: '28px', objectFit: 'contain' }}
              className="dark:hidden"
            />
            <img
              src="/images/logo-full-dark.png"
              alt="Outreach Hub"
              style={{ height: '40px', objectFit: 'contain' }}
              className="hidden dark:block"
            />
            <img
              src="/images/logo-text-dark.png"
              alt="Outreach Hub"
              style={{ height: '28px', objectFit: 'contain' }}
              className="hidden dark:block"
            />
          </Link>

          <div className="hub-nav-right">
            <nav className="hub-nav-links" aria-label="Main navigation">
              <NavLink
                to="/home"
                className={({ isActive }) => `hub-nav-item ${isActive ? 'active-home' : ''}`}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  <polyline points="9 22 9 12 15 12 15 22" />
                </svg>
                <span>Home</span>
              </NavLink>

              <NavLink
                to="/lead-finder"
                className={({ isActive }) => `hub-nav-item ${isActive ? 'active-find' : ''}`}
              >
                <svg className="nav-search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-4-4" />
                </svg>
                <span>Lead Finder</span>
              </NavLink>

              <NavLink
                to="/email"
                className={({ isActive }) => `hub-nav-item ${isActive ? 'active-email' : ''}`}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                  <polyline points="22,6 12,13 2,6" />
                </svg>
                <span>Send email</span>
              </NavLink>

              <NavLink
                to="/linkedin"
                className={({ isActive }) => `hub-nav-item ${isActive ? 'active-li' : ''}`}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                  <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
                </svg>
                <span>LinkedIn</span>
              </NavLink>

              <NavLink
                to="/leads"
                className={({ isActive }) => `hub-nav-item ${isActive ? 'active-home' : ''}`}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="18" y1="20" x2="18" y2="10" />
                  <line x1="12" y1="20" x2="12" y2="4" />
                  <line x1="6" y1="20" x2="6" y2="14" />
                </svg>
                <span>Lead Tracker</span>
              </NavLink>
            </nav>

            {/* Bottom Onboarding Progress + Profile Dropdown */}
            <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {onboardingNav && onboardingNav.showChip && !onboardingNav.isComplete && (
                <Link
                  to="/onboarding"
                  style={{
                    display: 'block',
                    padding: '12px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--soft)',
                    border: '1px solid rgba(15, 118, 110, 0.15)',
                    textDecoration: 'none',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--ink)' }}>
                    Setup {onboardingNav.completedCount}/{onboardingNav.totalCount}
                  </div>
                  <div
                    style={{
                      height: '4px',
                      background: 'rgba(15, 118, 110, 0.16)',
                      borderRadius: '999px',
                      overflow: 'hidden',
                      margin: '8px 0',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${progressPct}%`,
                        background: 'var(--brand)',
                        borderRadius: '999px',
                      }}
                    />
                  </div>
                  <div
                    style={{
                      fontSize: '12px',
                      fontWeight: 600,
                      color: 'var(--brand)',
                      textDecoration: 'underline',
                    }}
                  >
                    {remainingSteps} {remainingSteps === 1 ? 'step' : 'steps'} left &middot; Resume
                  </div>
                </Link>
              )}

              <div
                ref={profileRef}
                className={`hub-profile-dropdown ${profileMenuOpen ? 'open' : ''}`}
              >
                <button
                  type="button"
                  className="hub-user-pill"
                  aria-haspopup="true"
                  aria-expanded={profileMenuOpen}
                  onClick={() => setProfileMenuOpen((open) => !open)}
                >
                  <span className="hub-avatar">{getInitials(user?.name, user?.email)}</span>
                  <span className="truncate">{user?.name || user?.email || 'Workspace User'}</span>
                  <svg className="hub-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path
                      d="M2.5 4.5L6 8L9.5 4.5"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                <div className="hub-profile-menu" role="menu">
                  <div className="hub-profile-menu-header">
                    <div className="hub-menu-name">{user?.name || 'Workspace User'}</div>
                    <div className="hub-menu-email">{user?.email}</div>
                  </div>
                  <div className="hub-profile-menu-divider" />
                  <Link
                    to="/onboarding"
                    className="hub-profile-menu-item neutral"
                    onClick={() => setProfileMenuOpen(false)}
                  >
                    <span>Onboarding Guide</span>
                  </Link>
                  <button
                    type="button"
                    className="hub-profile-menu-item neutral"
                    onClick={openChangePassword}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="11" width="18" height="11" rx="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    <span>Change password</span>
                  </button>
                  <button
                    type="button"
                    className="hub-profile-menu-item"
                    onClick={handleLogout}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                      <polyline points="16 17 21 12 16 7" />
                      <line x1="21" y1="12" x2="9" y2="12" />
                    </svg>
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="hub-page-container">
        <Outlet />
      </main>

      {cpOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(14,21,19,0.45)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            zIndex: 9999,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setCpOpen(false);
          }}
        >
          <div
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              borderRadius: '16px',
              boxShadow: '0 16px 40px rgba(0,0,0,0.12)',
              width: '100%',
              maxWidth: '420px',
              padding: '28px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  background: 'var(--soft)',
                  color: 'var(--brand)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </div>
              <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 700, color: 'var(--ink)', margin: 0 }}>
                Change password
              </h3>
              <button
                type="button"
                onClick={() => setCpOpen(false)}
                style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--mute)', padding: '4px' }}
                aria-label="Close"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {cpAlert && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  marginBottom: '14px',
                  background: cpAlert.type === 'success' ? '#ddf3e5' : '#fbe4e2',
                  color: cpAlert.type === 'success' ? '#157a43' : '#b3261e',
                }}
              >
                {cpAlert.text}
              </div>
            )}

            {!cpDone && (
              <form onSubmit={handleChangePassword}>
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--ink)', marginBottom: '6px' }}>
                    Current password
                  </label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <input
                      type={cpShowCurrent ? 'text' : 'password'}
                      value={cpCurrent}
                      onChange={(e) => setCpCurrent(e.target.value)}
                      placeholder="Enter current password"
                      style={{
                        width: '100%',
                        padding: '10px 40px 10px 12px',
                        border: '1px solid var(--line)',
                        borderRadius: '8px',
                        fontSize: '14px',
                        fontFamily: 'inherit',
                        color: 'var(--ink)',
                        background: 'var(--surface)',
                        boxSizing: 'border-box',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setCpShowCurrent((v) => !v)}
                      style={{ position: 'absolute', right: '10px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--mute)', padding: '2px' }}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    </button>
                  </div>
                </div>

                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--ink)', marginBottom: '6px' }}>
                    New password
                  </label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <input
                      type={cpShowNew ? 'text' : 'password'}
                      value={cpNew}
                      onChange={(e) => setCpNew(e.target.value)}
                      placeholder="At least 6 characters"
                      style={{
                        width: '100%',
                        padding: '10px 40px 10px 12px',
                        border: '1px solid var(--line)',
                        borderRadius: '8px',
                        fontSize: '14px',
                        fontFamily: 'inherit',
                        color: 'var(--ink)',
                        background: 'var(--surface)',
                        boxSizing: 'border-box',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setCpShowNew((v) => !v)}
                      style={{ position: 'absolute', right: '10px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--mute)', padding: '2px' }}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    </button>
                  </div>
                </div>

                <div style={{ marginBottom: '20px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--ink)', marginBottom: '6px' }}>
                    Confirm new password
                  </label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <input
                      type={cpShowConfirm ? 'text' : 'password'}
                      value={cpConfirm}
                      onChange={(e) => setCpConfirm(e.target.value)}
                      placeholder="Repeat new password"
                      style={{
                        width: '100%',
                        padding: '10px 40px 10px 12px',
                        border: '1px solid var(--line)',
                        borderRadius: '8px',
                        fontSize: '14px',
                        fontFamily: 'inherit',
                        color: 'var(--ink)',
                        background: 'var(--surface)',
                        boxSizing: 'border-box',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setCpShowConfirm((v) => !v)}
                      style={{ position: 'absolute', right: '10px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--mute)', padding: '2px' }}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={() => setCpOpen(false)}
                    style={{
                      padding: '9px 18px',
                      border: '1px solid var(--line)',
                      borderRadius: '8px',
                      background: 'transparent',
                      fontSize: '14px',
                      fontWeight: 500,
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                      color: 'var(--ink)',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={cpSaving}
                    style={{
                      padding: '9px 18px',
                      border: 'none',
                      borderRadius: '8px',
                      background: 'var(--brand)',
                      color: '#fff',
                      fontSize: '14px',
                      fontWeight: 600,
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    {cpSaving ? 'Saving...' : 'Save password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
