'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import AlertCard from '../../components/AlertCard';
import { toast } from '../../components/CustomToast';

function evaluatePasswordStrength(pwd) {
  if (!pwd) return { label: '', color: '#e2e8f0', width: '0%', score: 0 };
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (pwd.length >= 12) score += 1;
  if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score += 1;
  if (/\d/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

  if (pwd.length < 8 || score <= 2) {
    return { label: 'Weak', color: '#dc2626', width: '33%', score };
  }
  if (score <= 3) {
    return { label: 'Moderate', color: '#d97706', width: '66%', score };
  }
  return { label: 'Strong', color: '#16a34a', width: '100%', score };
}

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inlineAlert, setInlineAlert] = useState(null);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  async function handleSignUp(event) {
    event.preventDefault();
    setInlineAlert(null);

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      const msg = 'Please enter your full name (at least 2 characters).';
      setInlineAlert({ variant: 'error', title: 'Invalid Name', message: msg });
      toast.error(msg);
      return;
    }

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      const msg = 'Please enter a valid email address.';
      setInlineAlert({ variant: 'error', title: 'Invalid Email', message: msg });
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
      setInlineAlert({ variant: 'error', title: 'Password Mismatch', message: msg });
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, purpose: 'signup' }),
      });
      const data = await res.json();

      if (!res.ok) {
        const msg = data.error || 'Failed to send verification OTP.';
        setInlineAlert({ variant: 'error', title: 'Sign Up Error', message: msg });
        toast.error(msg);
        return;
      }

      sessionStorage.setItem(
        'pending_signup_draft',
        JSON.stringify({ name: cleanName, email: cleanEmail, password })
      );
      toast.success(`Verification OTP sent to ${cleanEmail}`);
      router.push('/signup/verify');
    } catch {
      const msg = 'Network error while sending verification OTP.';
      setInlineAlert({ variant: 'error', title: 'Network Error', message: msg });
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-viewport">
      <div className="auth-shell">
        <header className="hero-banner hero-banner-compact">
          <div>
            <span className="hero-eyebrow">Employee Portal</span>
            <h1>Create Account</h1>
            <p className="hero-banner-subtitle">
              Step 1 of 3 — Enter your details and verify your email via OTP.
            </p>
          </div>
        </header>

        <section className="card" aria-labelledby="signup-heading">
          <div className="card-title-row">
            <div>
              <h2 id="signup-heading">Sign Up</h2>
              <p className="card-caption">
                Register as a new employee with email OTP verification.
              </p>
            </div>
          </div>

          <form onSubmit={handleSignUp}>
            <div className="field-group">
              <label htmlFor="signup-name">
                Full Name <span className="required">*</span>
              </label>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                placeholder="Enter your full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="field-group">
              <label htmlFor="signup-email">
                Email Address <span className="required">*</span>
              </label>
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="field-group">
              <label htmlFor="signup-password">
                Create Password <span className="required">*</span>
              </label>
              <div className="password-wrapper">
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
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
              {password && (
                <div style={{ marginTop: '0.45rem' }}>
                  <div
                    style={{
                      height: '6px',
                      width: '100%',
                      backgroundColor: '#e2e8f0',
                      borderRadius: '999px',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: strength.width,
                        backgroundColor: strength.color,
                        transition: 'width 0.2s ease, background-color 0.2s ease',
                      }}
                    />
                  </div>
                  <div
                    style={{
                      marginTop: '0.25rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.78rem',
                      color: strength.color,
                      fontWeight: 600,
                    }}
                  >
                    <span>Password Strength: {strength.label}</span>
                    <span style={{ color: '#64748b', fontWeight: 400 }}>
                      Use upper, lower, number &amp; symbol
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="field-group">
              <label htmlFor="signup-confirm">
                Confirm Password <span className="required">*</span>
              </label>
              <input
                id="signup-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter your password"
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
              <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
                {submitting ? 'Sending OTP...' : 'Sign Up'}
              </button>
              <Link href="/" className="btn btn-secondary btn-full">
                Back to Login
              </Link>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
