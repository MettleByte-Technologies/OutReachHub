import { useState, type FormEvent } from 'react';
import { apiClient } from '@/shared/api/client';

export function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      await apiClient.post('/api/auth/register', { name, email, password });
      setSuccess(`User ${email} created successfully.`);
      setName('');
      setEmail('');
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '480px', margin: '0 auto' }}>
      <div className="hub-page-header">
        <h1 className="hub-page-title">Create User</h1>
        <p className="hub-page-subtitle">Provision a new OutReachHub account.</p>
      </div>

      <section className="hub-card">
        <form onSubmit={handleSubmit}>
          <div className="hub-form-group">
            <label htmlFor="reg-name" className="hub-label">Full name</label>
            <input
              id="reg-name"
              type="text"
              className="hub-input"
              placeholder="Jane Doe"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="hub-form-group">
            <label htmlFor="reg-email" className="hub-label">Email address</label>
            <input
              id="reg-email"
              type="email"
              className="hub-input"
              placeholder="user@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="hub-form-group">
            <label htmlFor="reg-password" className="hub-label">Password</label>
            <input
              id="reg-password"
              type="password"
              className="hub-input"
              placeholder="Minimum 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {error && <div className="alert-error" style={{ marginBottom: '12px' }}>{error}</div>}
          {success && (
            <div style={{ background: '#e6f4f0', color: '#0f766e', padding: '10px 12px', borderRadius: '8px', fontSize: '13.5px', marginBottom: '12px' }}>
              {success}
            </div>
          )}

          <button type="submit" className="btn-primary" style={{ width: '100%' }} disabled={loading}>
            {loading ? 'Creating…' : 'Create User'}
          </button>
        </form>
      </section>
    </div>
  );
}
