import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '../auth.api';
import { AuthSplitLayout } from '../components/AuthSplitLayout';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [alert, setAlert] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [invalidToken, setInvalidToken] = useState(!token);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAlert(null);

    if (password.length < 6) {
      setAlert({ type: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }
    if (password !== confirm) {
      setAlert({ type: 'error', text: 'Passwords do not match.' });
      return;
    }

    setSubmitting(true);
    try {
      await authApi.resetPassword({ token, newPassword: password });
      setAlert({ type: 'success', text: 'Password reset successfully! Redirecting to login...' });
      setDone(true);
      setTimeout(() => {
        navigate('/login', { replace: true });
      }, 2000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong.';
      if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('invalid')) {
        setInvalidToken(true);
      } else {
        setAlert({ type: 'error', text: msg });
        setSubmitting(false);
      }
    }
  };

  return (
    <AuthSplitLayout
      heroTitle="Set a new password"
      heroDescription="Choose a strong password for your Outreach Hub account. You'll be redirected to log in with your new password."
      chips={['Minimum 6 characters', 'Secure & encrypted']}
    >
      <h2 className="auth-form-title">New password</h2>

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

      {invalidToken ? (
        <div id="invalid-token">
          <p style={{ fontSize: '14px', color: '#b3261e', margin: '0 0 20px' }}>
            This reset link is invalid or has expired. Please request a new one.
          </p>
          <Link
            to="/forgot-password"
            className="auth-submit-btn"
            style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}
          >
            Request new link
          </Link>
        </div>
      ) : (
        !done && (
          <form id="reset-form" onSubmit={handleSubmit}>
            <div className="auth-form-group">
              <label htmlFor="password" className="auth-label">
                New password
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
                />
                <button
                  type="button"
                  className="eye-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="Toggle password visibility"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="auth-form-group">
              <label htmlFor="confirm" className="auth-label">
                Confirm password
              </label>
              <div className="auth-input-wrapper">
                <input
                  id="confirm"
                  type={showConfirm ? 'text' : 'password'}
                  className="auth-input"
                  placeholder="Repeat your new password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="eye-btn"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label="Toggle password visibility"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </button>
              </div>
            </div>

            <button id="submit-btn" type="submit" className="auth-submit-btn" disabled={submitting}>
              {submitting ? 'Saving...' : 'Set new password'}
            </button>
          </form>
        )
      )}
    </AuthSplitLayout>
  );
}
