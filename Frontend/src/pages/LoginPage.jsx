import { useState } from 'react';
import { apiRequest } from '../api/client';

export default function LoginPage({ onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password })
      });
      onLoginSuccess(data.user, data.settings);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(u, p) {
    setUsername(u);
    setPassword(p);
    setError('');
  }

  return (
    <section className="login-shell">
      <div className="login-card">
        <div className="brand-lockup">
          <div className="brand-badge">VC</div>
          <div>
            <h1>Vastra Cloth House</h1>
            <p className="muted">Cloth Shop POS, Stock, Loyalty &amp; Barcode System</p>
          </div>
        </div>

        <form className="stack-md" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="login-username">Username</label>
            <input
              id="login-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              placeholder="Enter username"
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              placeholder="Enter password"
            />
          </div>

          {error && <p className="form-error">{error}</p>}

          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            {loading ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div className="demo-box">
          <div className="demo-title">Staff Accounts (Click to Fill)</div>
          <div className="demo-grid">
            <button type="button" className="demo-chip" onClick={() => fillDemo('admin', 'Admin@123')}>
              <strong>admin</strong>
              <span>Owner Dashboard</span>
            </button>
            <button type="button" className="demo-chip" onClick={() => fillDemo('manager', 'Manager@123')}>
              <strong>manager</strong>
              <span>Manager</span>
            </button>
            <button type="button" className="demo-chip" onClick={() => fillDemo('rahul', 'Emp@1234')}>
              <strong>rahul</strong>
              <span>Emp (Billing)</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
