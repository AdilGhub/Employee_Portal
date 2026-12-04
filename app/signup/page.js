'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from '../../components/CustomToast';
import AlertCard from '../../components/AlertCard';

const INITIAL_FORM = {
  employeeId: '',
  name: '',
  gender: '',
  phone: '',
  email: '',
  department: '',
  address: '',
  password: '',
};

export default function SignUpPage() {
  const router = useRouter();
  const [form, setForm] = useState(INITIAL_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [dbStatus, setDbStatus] = useState('checking');
  const [otp, setOtp] = useState('');
  const [otpVisible, setOtpVisible] = useState(false);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [registeredEmployee, setRegisteredEmployee] = useState(null);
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

  useEffect(() => {
    if (!registeredEmployee) return;
    const timer = setTimeout(() => {
      router.push('/');
    }, 2000);
    return () => clearTimeout(timer);
  }, [registeredEmployee, router]);

  useEffect(() => {
    if (!otpVisible || otpSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setOtpSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpVisible, otpSecondsLeft]);

  const normalizedEmail = form.email.trim().toLowerCase();
  const isEmailVerified = Boolean(verifiedEmail && verifiedEmail === normalizedEmail);

  function handleFieldChange(event) {
    const { name, value } = event.target;
    const nextValue = name === 'phone' ? value.replace(/\D/g, '').slice(0, 10) : value;
    setForm((prev) => ({ ...prev, [name]: nextValue }));
    if (name === 'email' && verifiedEmail && nextValue.trim().toLowerCase() !== verifiedEmail) {
      setVerifiedEmail('');
    }
    if (name === 'email') {
      setOtpVisible(false);
      setOtpSecondsLeft(0);
      setOtp('');
    }
  }

  async function handleSendOtp() {
    setInlineAlert(null);
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      const msg = 'Please enter a valid email address first.';
      setInlineAlert({ variant: 'error', title: 'Invalid Email', message: msg });
      toast.error(msg);
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch('/api/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      const data = await res.json();

      if (!res.ok) {
        const msg = data.error || 'Failed to send OTP.';
        setInlineAlert({ variant: 'error', title: 'OTP Error', message: msg });
        toast.error(msg);
        return;
      }

      setVerifiedEmail('');
      setOtp('');
      setOtpVisible(true);
      setOtpSecondsLeft(60);
      const msg = data.message || 'OTP sent to your email.';
      setInlineAlert({ variant: 'success', title: 'OTP Sent', message: msg });
      toast.success(msg, 'OTP Sent');
    } catch {
      const msg = 'Network error while sending OTP.';
      setInlineAlert({ variant: 'error', title: 'Network Error', message: msg });
      toast.error(msg);
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleVerifyOtp() {
    setInlineAlert(null);
    if (!/^\d{6}$/.test(otp.trim())) {
      const msg = 'Please enter the 6-digit OTP sent to your email.';
      setInlineAlert({ variant: 'error', title: 'Invalid OTP', message: msg });
      toast.error(msg);
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, otp: otp.trim() }),
      });
      const data = await res.json();

      if (!res.ok) {
        const msg = data.error || 'Invalid OTP.';
        setInlineAlert({ variant: 'error', title: 'Verification Failed', message: msg });
        toast.error(msg);
        return;
      }

      setVerifiedEmail(normalizedEmail);
      setOtpVisible(false);
      setOtpSecondsLeft(0);
      setInlineAlert({
        variant: 'success',
        title: 'Email Verified',
        message: 'Your email address has been verified.',
      });
      toast.success('Email verified successfully!', 'Email Verified');
    } catch {
      const msg = 'Network error while verifying OTP.';
      setInlineAlert({ variant: 'error', title: 'Network Error', message: msg });
      toast.error(msg);
    } finally {
      setVerifyingOtp(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setInlineAlert(null);

    if (!/^\d{10}$/.test(form.phone.trim())) {
      const msg = 'Mobile number must be exactly 10 digits.';
      setInlineAlert({ variant: 'error', title: 'Invalid Mobile Number', message: msg });
      toast.error(msg);
      return;
    }

    if (!isEmailVerified) {
      const msg = 'Please verify your email address using OTP before saving.';
      setInlineAlert({ variant: 'warning', title: 'Verification Required', message: msg });
      toast.warning(msg, 'Verification Required');
      return;
    }

    if (form.password.length < 6) {
      const msg = 'Password must be at least 6 characters.';
      setInlineAlert({ variant: 'error', title: 'Weak Password', message: msg });
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: form.employeeId.trim(),
          name: form.name.trim(),
          gender: form.gender,
          phone: form.phone.trim(),
          email: normalizedEmail,
          department: form.department,
          address: form.address.trim(),
          password: form.password,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        const msg = data.error || 'Failed to save employee.';
        setInlineAlert({ variant: 'error', title: 'Save Failed', message: msg });
        toast.error(msg);
        return;
      }

      toast.success(`Registered! ${data.employee.name} saved.`, 'Registered');
      setRegisteredEmployee(data.employee);
      setForm(INITIAL_FORM);
      setVerifiedEmail('');
      setOtp('');
      setOtpVisible(false);
      setOtpSecondsLeft(0);
    } catch {
      toast.error('Network error while saving employee.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleReset() {
    setForm(INITIAL_FORM);
    setVerifiedEmail('');
    setOtp('');
    setOtpVisible(false);
    setOtpSecondsLeft(0);
    setInlineAlert(null);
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
    <main className="form-viewport">
      <div className="form-shell">
        <header className="hero-banner">
          <div>
            <span className="hero-eyebrow">Employee Onboarding</span>
            <h1>Employee Registration Form</h1>
            <p className="hero-banner-subtitle">
              Create your employee account and verify your email via OTP.
            </p>
          </div>
          <div className={badgeClass} role="status">
            <span className="status-dot" />
            {badgeText}
          </div>
        </header>

        <section className="card" aria-labelledby="form-heading">
          <div className="card-title-row">
            <div>
              <h2 id="form-heading">New Employee Details</h2>
              <p className="card-caption">All fields marked with * are required.</p>
            </div>
            <Link href="/" className="btn btn-secondary btn-sm">
              Back to Login
            </Link>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="form-section-label">Personal Information</div>
            <div className="field-row">
              <div className="field-group">
                <label htmlFor="employeeId">
                  Employee ID <span className="required">*</span>
                </label>
                <input
                  id="employeeId"
                  name="employeeId"
                  type="text"
                  placeholder="e.g. EMP-1001"
                  maxLength={32}
                  value={form.employeeId}
                  onChange={handleFieldChange}
                  required
                />
              </div>

              <div className="field-group">
                <label htmlFor="name">
                  Full Name <span className="required">*</span>
                </label>
                <input
                  id="name"
                  name="name"
                  type="text"
                  placeholder="e.g. Priya Sharma"
                  maxLength={100}
                  value={form.name}
                  onChange={handleFieldChange}
                  required
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field-group">
                <label htmlFor="gender">
                  Gender <span className="required">*</span>
                </label>
                <select
                  id="gender"
                  name="gender"
                  value={form.gender}
                  onChange={handleFieldChange}
                  required
                >
                  <option value="">Select gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="phone">
                  Mobile No. <span className="required">*</span>
                </label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  pattern="\d{10}"
                  placeholder="10-digit mobile number"
                  maxLength={10}
                  value={form.phone}
                  onChange={handleFieldChange}
                  required
                />
              </div>
            </div>

            <div className="form-section-label">Email Verification</div>
            <div className="field-group">
              <label htmlFor="email">
                Email ID <span className="required">*</span>
                {isEmailVerified && <span className="verified-badge">Verified</span>}
              </label>
              <div className="inline-input-group">
                <input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="e.g. priya@company.com"
                  value={form.email}
                  onChange={handleFieldChange}
                  required
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleSendOtp}
                  disabled={sendingOtp || (otpVisible && otpSecondsLeft > 0)}
                >
                  {sendingOtp
                    ? 'Sending...'
                    : otpVisible && otpSecondsLeft > 0
                      ? `0:${String(otpSecondsLeft).padStart(2, '0')}`
                      : otpVisible
                        ? 'Resend OTP'
                        : 'Send OTP'}
                </button>
              </div>
            </div>

            {otpVisible && (
              <div className="field-group">
                <label htmlFor="otp">
                  Email Verification OTP <span className="required">*</span>
                </label>
                <div className="inline-input-group">
                  <input
                    id="otp"
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="Enter 6-digit OTP"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    disabled={otpSecondsLeft === 0}
                  />
                  {otpSecondsLeft > 0 ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleVerifyOtp}
                      disabled={verifyingOtp}
                    >
                      {verifyingOtp ? 'Verifying...' : 'Verify OTP'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleSendOtp}
                      disabled={sendingOtp}
                    >
                      {sendingOtp ? 'Sending...' : 'Resend OTP'}
                    </button>
                  )}
                </div>
                <div className="otp-timer-row">
                  {otpSecondsLeft > 0 ? (
                    <span className="otp-countdown">
                      OTP expires in 0:{String(otpSecondsLeft).padStart(2, '0')}
                    </span>
                  ) : (
                    <span className="otp-expired">
                      OTP expired. Click Resend OTP to get a new code.
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="form-section-label">Work &amp; Account Security</div>
            <div className="field-row">
              <div className="field-group">
                <label htmlFor="department">
                  Department <span className="required">*</span>
                </label>
                <select
                  id="department"
                  name="department"
                  value={form.department}
                  onChange={handleFieldChange}
                  required
                >
                  <option value="">Select a department</option>
                  <option value="Engineering">Engineering</option>
                  <option value="Human Resources">Human Resources</option>
                  <option value="Finance">Finance</option>
                  <option value="Operations">Operations</option>
                  <option value="Sales">Sales</option>
                  <option value="Marketing">Marketing</option>
                  <option value="Support">Support</option>
                </select>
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
                    autoComplete="new-password"
                    placeholder="Minimum 6 characters"
                    minLength={6}
                    maxLength={128}
                    value={form.password}
                    onChange={handleFieldChange}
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
            </div>

            <div className="field-group">
              <label htmlFor="address">
                Address <span className="required">*</span>
              </label>
              <textarea
                id="address"
                name="address"
                rows={3}
                placeholder="Street address, city, state, postal code"
                maxLength={300}
                value={form.address}
                onChange={handleFieldChange}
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
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Saving...' : 'Save Employee'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleReset}>
                Clear
              </button>
            </div>
          </form>
        </section>
      </div>

      {registeredEmployee && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reg-modal-title"
        >
          <div className="modal-card">
            <div className="modal-icon">✓</div>
            <h3 id="reg-modal-title">Registered</h3>
            <p className="modal-subtitle">
              Employee saved successfully. Redirecting to login page...
            </p>

            <div className="modal-summary">
              <div className="modal-row">
                <span>Employee ID</span>
                <strong>{registeredEmployee.employeeId}</strong>
              </div>
              <div className="modal-row">
                <span>Full Name</span>
                <strong>{registeredEmployee.name}</strong>
              </div>
              <div className="modal-row">
                <span>Email ID</span>
                <strong>{registeredEmployee.email}</strong>
              </div>
              <div className="modal-row">
                <span>Status</span>
                <span className="status-badge status-registered">
                  <span className="status-dot" />
                  Registered
                </span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={() => router.push('/')}
            >
              Go to Login
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
