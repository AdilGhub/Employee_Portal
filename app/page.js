'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from '../components/CustomToast';
import AlertCard from '../components/AlertCard';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [dbStatus, setDbStatus] = useState('checking');
  const [loggingIn, setLoggingIn] = useState(false);

  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [sendingReset, setSendingReset] = useState(false);
  const [inlineAlert, setInlineAlert] = useState(null);

  useEffect(() => {
    let active = true;
    async function checkHealth() {
      try {
        const res = await fetch('/api/health');
        const data = await res.json();
        if (!active) return;
        setDbStatus(data.dbConnected ? 'connected' : 'disconnected');
      } catch {
        if (!active) return;
        setDbStatus('disconnected');
      }
    }
    checkHealth();
    return () => {
      active = false;
    };
  }, []);

  async function handleLogin(event) {
    event.preventDefault();
    setInlineAlert(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      const msg = 'Please enter both email ID and password.';
      setInlineAlert({ variant: 'error', title: 'Missing Credentials', message: msg });
      toast.error(msg);
      return;
    }

    setLoggingIn(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        const msg = data.error || 'Invalid email or password.';
        setInlineAlert({ variant: 'error', title: 'Login Failed', message: msg });
        toast.error(msg);
        return;
      }

      toast.success(`Welcome, ${data.user.name}!`);
      if (data.user.role === 'DEMO_VIEWER') {
        router.push('/demo');
      } else {
        const isAdmin = ['HR_ADMIN', 'FINANCE_ADMIN', 'IT_ADMIN', 'SUPER_ADMIN'].includes(data.user.role);
        router.push(isAdmin ? '/admin/dashboard' : '/employee/dashboard');
      }
    } catch {
      toast.error('Network error while logging in.');
    } finally {
      setLoggingIn(false);
    }
  }

  function openForgotModal() {
    setResetEmail('');
    setForgotOpen(true);
  }

  async function handleSendResetLink(event) {
    event.preventDefault();

    const targetEmail = resetEmail.trim().toLowerCase();
    const loginEmail = email.trim().toLowerCase();
    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      toast.error('Please enter a valid email address.');
      return;
    }

    if (loginEmail && targetEmail !== loginEmail) {
      toast.error('Invalid email.');
      return;
    }

    setSendingReset(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail }),
      });
      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error || 'Failed to send reset link.');
        return;
      }

      toast.success(data.message || 'Password reset link sent.');
      setInlineAlert({
        variant: 'info',
        title: 'Reset Request Processed',
        message: data.message,
      });
      setForgotOpen(false);
    } catch {
      toast.error('Network error while sending reset link.');
    } finally {
      setSendingReset(false);
    }
  }

  const badgeClass =
    dbStatus === 'connected'
      ? 'status-badge status-connected'
      : dbStatus === 'disconnected'
        ? 'status-badge status-disconnected'
        : 'status-badge status-checking';

  const badgeText =
    dbStatus === 'connected'
      ? 'Connected'
      : dbStatus === 'disconnected'
        ? 'Disconnected'
        : 'Checking...';

  return (
    <main className="auth-viewport">
      <div className="auth-shell">
        <header className="hero-banner hero-banner-compact">
          <div>
            <span className="hero-eyebrow">Employee Portal</span>
            <h1>Welcome Back</h1>
            <p className="hero-banner-subtitle">Sign in with your organization account.</p>
          </div>
          <div className={badgeClass} role="status">
            <span className="status-dot" />
            {badgeText}
          </div>
        </header>

        <section className="card" aria-labelledby="login-heading">
          <div className="card-title-row">
            <div>
              <h2 id="login-heading">Account Login</h2>
              <p className="card-caption">Authenticated via secure server-side HttpOnly session.</p>
            </div>
          </div>

          <form onSubmit={handleLogin}>
            <div className="field-group">
              <label htmlFor="email">
                Email ID <span className="required">*</span>
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="field-group">
              <label htmlFor="password">
                Password <span className="required">*</span>
              </label>
              <div className="password-wrapper">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            {inlineAlert && (
              <AlertCard
                inline
                variant={inlineAlert.variant}
                title={inlineAlert.title}
                message={inlineAlert.message}
                onDismiss={() => setInlineAlert(null)}
              />
            )}

            <button type="submit" className="btn btn-primary btn-full" disabled={loggingIn}>
              {loggingIn ? 'Signing in...' : 'Login'}
            </button>

            <div style={{ marginTop: '0.5rem', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={openForgotModal}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  fontSize: '0.82rem',
                  fontWeight: 500,
                  color: 'var(--primary, #4f46e5)',
                  cursor: 'pointer',
                  textDecoration: 'underline',
                }}
              >
                Forgot Password?
              </button>
            </div>
          </form>

          <div style={{ marginTop: '0.85rem' }}>
            <Link href="/signup" className="btn btn-secondary btn-full">
              Sign Up
            </Link>
          </div>

          <div className="auth-divider">Have an HR invitation?</div>

          <Link href="/activate" className="btn btn-secondary btn-full">
            Activate Invited Account
          </Link>
        </section>
      </div>

      {forgotOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-modal-title"
        >
          <div className="modal-card" style={{ textAlign: 'left' }}>
            <h3 id="forgot-modal-title">Reset Password</h3>
            <p className="modal-subtitle" style={{ marginTop: '0.35rem' }}>
              Enter your registered email ID and we will send a link to set a new password.
            </p>

            <form onSubmit={handleSendResetLink}>
              <div className="field-group">
                <label htmlFor="reset-email">
                  Email ID <span className="required">*</span>
                </label>
                <input
                  id="reset-email"
                  type="email"
                  placeholder="name@company.com"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  disabled={sendingReset}
                >
                  {sendingReset ? 'Sending Link...' : 'Send Reset Link'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setForgotOpen(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
