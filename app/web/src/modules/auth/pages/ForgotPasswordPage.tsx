import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../auth.api';
import { AuthSplitLayout } from '../components/AuthSplitLayout';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [alert, setAlert] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAlert(null);

    if (!email.trim()) {
      setAlert({ type: 'error', text: 'Please enter your email address.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await authApi.forgotPassword({ email: email.trim() });
      setAlert({
        type: 'success',
        text: res.message || 'If that email exists, a reset link has been sent.',
      });
      setSent(true);
    } catch (err) {
      setAlert({
        type: 'error',
        text: err instanceof Error ? err.message : 'Something went wrong.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout
      heroTitle="Forgot your password?"
      heroDescription="No worries. Enter your email and we'll send you a link to reset it."
      chips={['Secure reset link', 'Expires in 1 hour', 'No spam']}
    >
      <h2 className="auth-form-title">Reset password</h2>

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

      {!sent && (
        <form id="forgot-form" onSubmit={handleSubmit}>
          <div className="auth-form-group">
            <label htmlFor="email" className="auth-label">
              Email address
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
          <button id="submit-btn" type="submit" className="auth-submit-btn" disabled={submitting}>
            {submitting ? 'Sending...' : 'Send reset link'}
          </button>
        </form>
      )}

      <p className="auth-footer-text">
        Remembered it?{' '}
        <Link to="/login" className="auth-link">
          Log in
        </Link>
      </p>
    </AuthSplitLayout>
  );
}
