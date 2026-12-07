import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';

export default function UnauthorizedPage() {
  return (
    <main className="auth-viewport">
      <div className="auth-shell">
        <section className="card" style={{ textAlign: 'center' }}>
          <div
            className="ds-empty-icon"
            style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}
          >
            <ShieldAlert size={22} />
          </div>
          <h1 style={{ fontSize: '1.35rem', margin: '0 0 0.4rem' }}>Access Denied (403)</h1>
          <p className="subtitle" style={{ marginBottom: '1.25rem' }}>
            Your account role does not have permission to view this portal section.
          </p>
          <div className="form-actions" style={{ justifyContent: 'center' }}>
            <Link href="/employee/dashboard" className="btn btn-primary">
              Go to Employee Dashboard
            </Link>
            <Link href="/" className="btn btn-secondary">
              Back to Login
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
