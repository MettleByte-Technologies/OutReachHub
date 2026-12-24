import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { AuthSplitLayout } from '../components/AuthSplitLayout';

function getSafeRedirect(raw: string | null, fallback: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return fallback;
  }
  return raw;
}

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [alert, setAlert] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    const redirect = getSafeRedirect(searchParams.get('redirect'), '/home');
    return <Navigate to={redirect} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAlert(null);

    if (!email.trim() || !password) {
      setAlert({ type: 'error', text: 'Email and password are required.' });
      return;
    }

    setSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      setAlert({ type: 'success', text: 'Logged in successfully! Redirecting…' });
      const redirect = getSafeRedirect(searchParams.get('redirect'), '/onboarding');
      setTimeout(() => {
        navigate(redirect, { replace: true });
      }, 350);
    } catch (err) {
      setAlert({
        type: 'error',
        text: err instanceof Error ? err.message : 'Login failed. Please try again.',
      });
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout>
      <h2 className="auth-form-title">Welcome back</h2>

      {alert && (
        <div
          id="auth-alert"
          className={`auth-alert ${alert.type}`}
          role="alert"
          style={{ display: 'block' }}
        >
          {alert.text}
        </div>
      )}

      <form id="login-form" onSubmit={handleSubmit}>
        <div className="auth-form-group">
          <label htmlFor="email" className="auth-label">
            Email
          </label>
          <input
            id="email"
            type="email"
            className="auth-input"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </div>

        <div className="auth-form-group">
          <label htmlFor="password" className="auth-label">
            Password
          </label>
          <div className="auth-input-wrapper">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              className="auth-input"
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
            <button
              type="button"
              className="eye-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label="Toggle password visibility"
            >
              {showPassword ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>
          <div style={{ textAlign: 'right', marginTop: '6px' }}>
            <Link to="/forgot-password" className="auth-link" style={{ fontSize: '12px' }}>
              Forgot password?
            </Link>
          </div>
        </div>

        <button id="submit-btn" type="submit" className="auth-submit-btn" disabled={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <p className="auth-footer-text" style={{ marginTop: '16px', fontSize: '12px' }}>
        By logging in, you agree to our{' '}
        <Link to="/terms" className="auth-link">
          Terms of Use
        </Link>{' '}
        and{' '}
        <Link to="/privacy" className="auth-link">
          Privacy Policy
        </Link>
      </p>
    </AuthSplitLayout>
  );
}
