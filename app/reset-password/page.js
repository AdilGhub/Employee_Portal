'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { toast } from '../../components/CustomToast';
import AlertCard from '../../components/AlertCard';

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inlineAlert, setInlineAlert] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setInlineAlert(null);

    if (!token) {
      const msg = 'Invalid or missing reset token.';
      setInlineAlert({ variant: 'error', title: 'Invalid Link', message: msg });
      toast.error(msg);
      return;
    }

    if (password.length < 8) {
      const msg = 'Password must be at least 8 characters.';
      setInlineAlert({ variant: 'error', title: 'Weak Password', message: msg });
      toast.error(msg);
      return;
    }

    if (password !== confirmPassword) {
      const msg = 'Passwords do not match.';
      setInlineAlert({ variant: 'error', title: 'Mismatch', message: msg });
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        const msg = data.error || 'Failed to reset password.';
        setInlineAlert({ variant: 'error', title: 'Reset Failed', message: msg });
        toast.error(msg);
        return;
      }

      toast.success('Password reset successfully! Please sign in.', 'Password Updated');
      router.push('/');
    } catch {
      const msg = 'Network error while resetting password.';
      setInlineAlert({ variant: 'error', title: 'Network Error', message: msg });
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="reset-heading">
      <div className="card-title-row">
        <div>
          <h2 id="reset-heading">Set New Password</h2>
          <p className="card-caption">Choose a new password for your employee account.</p>
        </div>
      </div>

      {!token ? (
        <div>
          <p className="subtitle" style={{ marginBottom: '1.25rem' }}>
            This reset link is missing a token. Please request a new password reset link from the
            login page.
          </p>
          <Link href="/" className="btn btn-primary btn-full">
            Back to Login
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="field-group">
            <label htmlFor="new-password">
              New Password <span className="required">*</span>
            </label>
            <div className="password-wrapper">
              <input
                id="new-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                minLength={8}
                maxLength={128}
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

          <div className="field-group">
            <label htmlFor="confirm-password">
              Confirm Password <span className="required">*</span>
            </label>
            <input
              id="confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Re-enter your new password"
              minLength={8}
              maxLength={128}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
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

          <div className="form-actions">
            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={submitting}
            >
              {submitting ? 'Updating Password...' : 'Set New Password'}
            </button>
            <Link href="/" className="btn btn-secondary btn-full">
              Back to Login
            </Link>
          </div>
        </form>
      )}
    </section>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="auth-viewport">
      <div className="auth-shell">
        <header className="hero-banner hero-banner-compact">
          <div>
            <span className="hero-eyebrow">Account Recovery</span>
            <h1>Reset Password</h1>
            <p className="hero-banner-subtitle">Create a new password to regain access.</p>
          </div>
        </header>

        <Suspense
          fallback={
            <section className="card">
              <p className="subtitle">Loading reset form...</p>
            </section>
          }
        >
          <ResetPasswordForm />
        </Suspense>
      </div>
    </main>
  );
}
