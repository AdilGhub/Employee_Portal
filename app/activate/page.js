'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import AlertCard from '../../components/AlertCard';
import { toast } from '../../components/CustomToast';

function ActivateAccountForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token') || '';

  const [token, setToken] = useState(initialToken);
  const [invitation, setInvitation] = useState(null);
  const [loadingInvite, setLoadingInvite] = useState(Boolean(initialToken));
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inlineAlert, setInlineAlert] = useState(null);

  useEffect(() => {
    if (!initialToken) return;
    let active = true;

    async function loadInvite() {
      setLoadingInvite(true);
      try {
        const res = await fetch(`/api/auth/activate?token=${encodeURIComponent(initialToken)}`);
        const data = await res.json();
        if (!active) return;

        if (!res.ok) {
          setInlineAlert({
            variant: 'error',
            title: 'Invalid Invitation',
            message: data.error || 'Invitation link is invalid or expired.',
          });
          return;
        }

        setInvitation(data.invitation);
      } catch {
        if (!active) return;
        setInlineAlert({
          variant: 'error',
          title: 'Network Error',
          message: 'Could not verify invitation token.',
        });
      } finally {
        if (active) setLoadingInvite(false);
      }
    }

    loadInvite();
    return () => {
      active = false;
    };
  }, [initialToken]);

  async function handleSubmit(event) {
    event.preventDefault();
    setInlineAlert(null);

    if (!token.trim()) {
      const msg = 'Invitation token is required.';
      setInlineAlert({ variant: 'error', title: 'Missing Token', message: msg });
      toast.error(msg);
      return;
    }

    if (!/^\d{10}$/.test(phone.trim())) {
      const msg = 'Mobile number must be exactly 10 digits.';
      setInlineAlert({ variant: 'error', title: 'Invalid Mobile', message: msg });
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
      const res = await fetch('/api/auth/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: token.trim(),
          password,
          phone: phone.trim(),
          address: address.trim(),
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        const msg = data.error || 'Activation failed.';
        setInlineAlert({ variant: 'error', title: 'Activation Failed', message: msg });
        toast.error(msg);
        return;
      }

      toast.success('Account activated! Please sign in.', 'Account Active');
      router.push('/');
    } catch {
      const msg = 'Network error while activating account.';
      setInlineAlert({ variant: 'error', title: 'Network Error', message: msg });
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="activate-heading">
      <div className="card-title-row">
        <div>
          <h2 id="activate-heading">Activate Employee Account</h2>
          <p className="card-caption">
            Complete your HR-provisioned onboarding by setting a password.
          </p>
        </div>
        <Link href="/" className="btn btn-secondary btn-sm">
          Back to Login
        </Link>
      </div>

      {loadingInvite ? (
        <p className="subtitle">Verifying your invitation link...</p>
      ) : (
        <form onSubmit={handleSubmit}>
          {invitation ? (
            <div className="modal-summary" style={{ marginBottom: '1.25rem' }}>
              <div className="modal-row">
                <span>Employee ID</span>
                <strong>{invitation.employeeId}</strong>
              </div>
              <div className="modal-row">
                <span>Full Name</span>
                <strong>{invitation.name}</strong>
              </div>
              <div className="modal-row">
                <span>Email ID</span>
                <strong>{invitation.email}</strong>
              </div>
              <div className="modal-row">
                <span>Department</span>
                <strong>{invitation.department}</strong>
              </div>
            </div>
          ) : (
            <div className="field-group">
              <label htmlFor="invite-token">
                Invitation Token <span className="required">*</span>
              </label>
              <input
                id="invite-token"
                type="text"
                placeholder="Paste invitation token from your email"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
              />
            </div>
          )}

          <div className="field-group">
            <label htmlFor="activate-phone">
              Mobile No. (10 digits) <span className="required">*</span>
            </label>
            <input
              id="activate-phone"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              placeholder="10-digit mobile number"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="activate-address">
              Address <span className="required">*</span>
            </label>
            <textarea
              id="activate-address"
              rows={2}
              maxLength={300}
              placeholder="Current residential address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="activate-password">
              Set Password <span className="required">*</span>
            </label>
            <div className="password-wrapper">
              <input
                id="activate-password"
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
            <label htmlFor="activate-confirm">
              Confirm Password <span className="required">*</span>
            </label>
            <input
              id="activate-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Re-enter password"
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

          <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
            {submitting ? 'Activating Account...' : 'Activate Account'}
          </button>
        </form>
      )}
    </section>
  );
}

export default function ActivatePage() {
  return (
    <main className="auth-viewport">
      <div className="auth-shell">
        <header className="hero-banner hero-banner-compact">
          <div>
            <span className="hero-eyebrow">Controlled Onboarding</span>
            <h1>Account Activation</h1>
            <p className="hero-banner-subtitle">
              Activate your employee account using your HR invitation.
            </p>
          </div>
        </header>

        <Suspense
          fallback={
            <section className="card">
              <p className="subtitle">Loading activation form...</p>
            </section>
          }
        >
          <ActivateAccountForm />
        </Suspense>
      </div>
    </main>
  );
}
