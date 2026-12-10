'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import AlertCard from '../../../components/AlertCard';
import { toast } from '../../../components/CustomToast';

export default function VerifySignUpOtpPage() {
  const router = useRouter();
  const [draft, setDraft] = useState(null);
  const [otp, setOtp] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [inlineAlert, setInlineAlert] = useState(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('pending_signup_draft');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.email && parsed?.name && parsed?.password) {
          setDraft(parsed);
          return;
        }
      }
    } catch {
      // ignore
    }
    router.replace('/signup');
  }, [router]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  async function handleResend() {
    if (!draft?.email) return;
    setResending(true);
    setInlineAlert(null);
    try {
      const res = await fetch('/api/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: draft.email, purpose: 'signup' }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to resend OTP.');
        return;
      }
      setSecondsLeft(60);
      toast.success(`A fresh OTP has been sent to ${draft.email}`);
    } catch {
      toast.error('Network error while resending OTP.');
    } finally {
      setResending(false);
    }
  }

  async function handleVerifyAndActivate(event) {
    event.preventDefault();
    if (!draft) return;
    setInlineAlert(null);

    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      const msg = 'Please enter the 6-digit OTP sent to your email.';
      setInlineAlert({ variant: 'error', title: 'Invalid OTP', message: msg });
      toast.error(msg);
      return;
    }

    setVerifying(true);
    try {
      const verifyRes = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: draft.email,
          otp: cleanOtp,
          purpose: 'signup',
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        const msg = verifyData.error || 'OTP verification failed.';
        setInlineAlert({ variant: 'error', title: 'Verification Failed', message: msg });
        toast.error(msg);
        return;
      }

      const signupRes = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: draft.name,
          email: draft.email,
          password: draft.password,
          mode: 'activate_minimal',
        }),
      });
      const signupData = await signupRes.json();
      if (!signupRes.ok) {
        const msg = signupData.error || 'Account activation failed.';
        setInlineAlert({ variant: 'error', title: 'Activation Failed', message: msg });
        toast.error(msg);
        return;
      }

      sessionStorage.removeItem('pending_signup_draft');
      sessionStorage.setItem(
        'registered_onboarding_user',
        JSON.stringify({ name: draft.name, email: draft.email })
      );
      toast.success('Email verified and account registered!');
      router.push('/signup/onboarding');
    } catch {
      const msg = 'Network error while verifying OTP.';
      setInlineAlert({ variant: 'error', title: 'Network Error', message: msg });
      toast.error(msg);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <main className="auth-viewport">
      <div className="auth-shell">
        <header className="hero-banner hero-banner-compact">
          <div>
            <span className="hero-eyebrow">Email Verification</span>
            <h1>Verify OTP &amp; Activate</h1>
            <p className="hero-banner-subtitle">
              Step 2 of 3 — Enter the 6-digit verification code sent to your email.
            </p>
          </div>
        </header>

        <section className="card" aria-labelledby="verify-otp-heading">
          <div className="card-title-row">
            <div>
              <h2 id="verify-otp-heading">OTP Verification</h2>
              <p className="card-caption">
                Confirm ownership of your email address to register your account.
              </p>
            </div>
          </div>

          {draft?.email && (
            <AlertCard
              inline
              variant="info"
              title="OTP Sent"
              message={`A 6-digit verification OTP has been sent to ${draft.email}.`}
            />
          )}

          <form onSubmit={handleVerifyAndActivate} style={{ marginTop: '0.85rem' }}>
            <div className="field-group">
              <label htmlFor="verify-otp-input">
                Enter 6-Digit OTP <span className="required">*</span>
              </label>
              <input
                id="verify-otp-input"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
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
              <button type="submit" className="btn btn-primary btn-full" disabled={verifying}>
                {verifying ? 'Verifying & Activating...' : 'Verify OTP & Activate'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-full"
                onClick={handleResend}
                disabled={resending || secondsLeft > 0}
              >
                {resending
                  ? 'Resending...'
                  : secondsLeft > 0
                    ? `Resend OTP in 00:${String(secondsLeft).padStart(2, '0')}`
                    : 'Resend OTP'}
              </button>
              <Link href="/signup" className="btn btn-secondary btn-full">
                Change Email / Back
              </Link>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
