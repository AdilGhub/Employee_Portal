'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from '../../components/CustomToast';

export default function WelcomePage() {
  const router = useRouter();
  const [session, setSession] = useState(null);

  useEffect(() => {
    const raw = sessionStorage.getItem('authSession');
    if (!raw) {
      router.replace('/');
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      if (!parsed?.token || !parsed?.employee) {
        router.replace('/');
        return;
      }
      setSession(parsed);
    } catch {
      router.replace('/');
    }
  }, [router]);

  function handleCopyToken() {
    if (!session?.token) return;
    navigator.clipboard.writeText(session.token);
    toast.success('JWT token copied to clipboard!');
  }

  function handleLogout() {
    sessionStorage.removeItem('authSession');
    toast.success('Logged out successfully.');
    router.push('/');
  }

  if (!session) {
    return null;
  }

  const { employee, token } = session;
  const initials = String(employee.name || 'E')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

  return (
    <main className="dashboard-shell">
      <nav className="dashboard-topbar" aria-label="Dashboard navigation">
        <div className="topbar-brand">
          <span className="topbar-logo">{initials}</span>
          <span>Employee Portal Dashboard</span>
        </div>
        <div className="topbar-actions">
          <span className="status-badge status-connected" role="status">
            <span className="status-dot" />
            Status: {employee.status}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </nav>

      <section className="dashboard-hero">
        <div>
          <div className="hero-eyebrow">Welcome Dashboard</div>
          <h1>Welcome, {employee.name}</h1>
          <p className="hero-subtitle">
            Authenticated session active for {employee.department} ({employee.employeeId}).
          </p>
        </div>
      </section>

      <section className="kpi-grid" aria-label="Account overview">
        <div className="kpi-card">
          <div className="kpi-label">Account Status</div>
          <div className="kpi-value">{employee.status}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Employee ID</div>
          <div className="kpi-value">{employee.employeeId}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Department</div>
          <div className="kpi-value">{employee.department}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Email Verification</div>
          <div className="kpi-value">Verified</div>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="card" aria-labelledby="profile-heading">
          <div className="card-title-row">
            <h2 id="profile-heading">Employee Information</h2>
          </div>
          <div className="detail-list">
            <div className="detail-row">
              <span>Full Name</span>
              <span>{employee.name}</span>
            </div>
            <div className="detail-row">
              <span>Employee ID</span>
              <span>{employee.employeeId}</span>
            </div>
            <div className="detail-row">
              <span>Gender</span>
              <span>{employee.gender}</span>
            </div>
            <div className="detail-row">
              <span>Mobile No.</span>
              <span>{employee.phone}</span>
            </div>
            <div className="detail-row">
              <span>Email ID</span>
              <span>{employee.email}</span>
            </div>
            <div className="detail-row">
              <span>Department</span>
              <span>{employee.department}</span>
            </div>
            <div className="detail-row">
              <span>Address</span>
              <span>{employee.address}</span>
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="token-heading">
          <div className="card-title-row">
            <h2 id="token-heading">Session &amp; JWT Token</h2>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyToken}>
              Copy Token
            </button>
          </div>
          <p className="subtitle" style={{ marginBottom: '1rem' }}>
            Signed JSON Web Token issued for your authenticated session (expires in 24 hours).
          </p>
          <div className="jwt-box">{token}</div>
        </section>
      </div>
    </main>
  );
}
