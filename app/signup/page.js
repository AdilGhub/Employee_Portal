'use client';

import Link from 'next/link';
import AlertCard from '../../components/AlertCard';

export default function SignUpNoticePage() {
  return (
    <main className="auth-viewport">
      <div className="auth-shell">
        <header className="hero-banner hero-banner-compact">
          <div>
            <span className="hero-eyebrow">Controlled Onboarding</span>
            <h1>Invitation Required</h1>
            <p className="hero-banner-subtitle">
              Public self-registration is disabled for security.
            </p>
          </div>
        </header>

        <section className="card">
          <div className="card-title-row">
            <div>
              <h2>HR-Provisioned Onboarding</h2>
              <p className="card-caption">
                Employee accounts are created by HR Administrators or the Super Admin.
              </p>
            </div>
          </div>

          <AlertCard
            inline
            variant="info"
            title="Need Access?"
            message="Ask your HR Administrator to provision your employee profile and send an activation link to your official email."
          />

          <div className="form-actions">
            <Link href="/activate" className="btn btn-primary btn-full">
              Activate Using Invitation Link
            </Link>
            <Link href="/" className="btn btn-secondary btn-full">
              Back to Login
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
