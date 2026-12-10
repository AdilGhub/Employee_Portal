'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import AlertCard from '../../../components/AlertCard';
import { toast } from '../../../components/CustomToast';

const GENDERS = ['Male', 'Female', 'Other', 'Prefer not to say'];
const MARITAL_STATUSES = ['Single', 'Married', 'Prefer not to say'];
const DESIGNATIONS = [
  'Software Engineer',
  'Senior Software Engineer',
  'QA Engineer',
  'Product Manager',
  'UI/UX Designer',
  'HR Executive',
  'Finance Analyst',
  'IT Specialist',
  'Operations Associate',
  'Team Lead',
  'Associate',
];
const EMPLOYMENT_TYPES = ['Full-Time', 'Part-Time', 'Contract', 'Intern'];
const WORK_LOCATIONS = ['Hyderabad', 'Bengaluru', 'Mumbai', 'Delhi NCR', 'Chennai', 'Pune', 'Remote'];

export default function EmployeeOnboardingDetailsPage() {
  const router = useRouter();
  const [departments, setDepartments] = useState([
    'Administration',
    'Customer Support',
    'Engineering',
    'Executive',
    'Finance',
    'Human Resources',
    'IT & Security',
    'Legal & Compliance',
    'Operations',
    'Product',
    'Quality Assurance',
    'Research & Development',
    'Sales & Marketing',
  ]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState('Male');
  const [maritalStatus, setMaritalStatus] = useState('Single');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [address, setAddress] = useState('');

  const [department, setDepartment] = useState('Engineering');
  const [customDepartment, setCustomDepartment] = useState('');
  const [designation, setDesignation] = useState('Software Engineer');
  const [customDesignation, setCustomDesignation] = useState('');
  const [employmentType, setEmploymentType] = useState('Full-Time');
  const [customEmploymentType, setCustomEmploymentType] = useState('');
  const [workLocation, setWorkLocation] = useState('Hyderabad');
  const [joiningDate, setJoiningDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [saving, setSaving] = useState(false);
  const [inlineAlert, setInlineAlert] = useState(null);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const stored = sessionStorage.getItem('registered_onboarding_user');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (active && parsed?.name) setFullName(parsed.name);
          if (active && parsed?.email) setEmail(parsed.email);
        }
      } catch {
        // ignore
      }

      try {
        const [meRes, deptRes] = await Promise.all([
          fetch('/api/auth/me', { cache: 'no-store' }),
          fetch('/api/auth/signup', { cache: 'no-store' }),
        ]);
        if (meRes.ok) {
          const meData = await meRes.json();
          if (active && meData?.user) {
            if (meData.user.name) setFullName(meData.user.name);
            if (meData.user.email) setEmail(meData.user.email);
          }
        } else if (meRes.status === 401) {
          router.replace('/');
          return;
        }
        if (deptRes.ok) {
          const deptData = await deptRes.json();
          if (active && Array.isArray(deptData?.departments) && deptData.departments.length > 0) {
            setDepartments(deptData.departments);
            setDepartment(deptData.departments[0]);
          }
        }
      } catch {
        // fallback defaults
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSaveAndContinue(event) {
    event.preventDefault();
    setInlineAlert(null);

    if (!/^\d{10}$/.test(phone.trim())) {
      const msg = 'Contact number must be exactly 10 digits.';
      setInlineAlert({ variant: 'error', title: 'Invalid Contact', message: msg });
      toast.error(msg);
      return;
    }

    if (!/^\d{10}$/.test(emergencyContact.trim())) {
      const msg = 'Emergency contact number must be exactly 10 digits.';
      setInlineAlert({ variant: 'error', title: 'Invalid Emergency Contact', message: msg });
      toast.error(msg);
      return;
    }

    const finalDepartment = department === 'Others' ? customDepartment.trim() : department;
    const finalDesignation = designation === 'Others' ? customDesignation.trim() : designation;
    const finalEmploymentType = employmentType === 'Others' ? customEmploymentType.trim() : employmentType;

    if (finalDepartment.length < 2) {
      const msg = 'Please enter your department name.';
      setInlineAlert({ variant: 'error', title: 'Invalid Department', message: msg });
      toast.error(msg);
      return;
    }
    if (finalDesignation.length < 2) {
      const msg = 'Please enter your designation.';
      setInlineAlert({ variant: 'error', title: 'Invalid Designation', message: msg });
      toast.error(msg);
      return;
    }
    if (finalEmploymentType.length < 2) {
      const msg = 'Please enter your employment type.';
      setInlineAlert({ variant: 'error', title: 'Invalid Employment Type', message: msg });
      toast.error(msg);
      return;
    }

    if (address.trim().length < 5) {
      const msg = 'Please enter your complete address.';
      setInlineAlert({ variant: 'error', title: 'Invalid Address', message: msg });
      toast.error(msg);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/auth/onboarding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phone.trim(),
          dateOfBirth: dateOfBirth || null,
          gender,
          maritalStatus,
          emergencyContact: emergencyContact.trim(),
          address: address.trim(),
          department: finalDepartment,
          designation: finalDesignation,
          employmentType: finalEmploymentType,
          workLocation,
          joiningDate: joiningDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Failed to save employee details.';
        setInlineAlert({ variant: 'error', title: 'Save Failed', message: msg });
        toast.error(msg);
        return;
      }

      sessionStorage.removeItem('registered_onboarding_user');
      toast.success('Profile completed! Welcome to the Employee Portal.');
      router.push('/employee/dashboard');
    } catch {
      const msg = 'Network error while saving profile.';
      setInlineAlert({ variant: 'error', title: 'Network Error', message: msg });
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="auth-viewport">
      <div className="auth-shell" style={{ maxWidth: '680px' }}>
        <header className="hero-banner hero-banner-compact">
          <div>
            <span className="hero-eyebrow">Step 3 of 3 — Employee Profile</span>
            <h1>Complete Your Profile</h1>
            <p className="hero-banner-subtitle">
              Fill in your personal and department details to access your dashboard.
            </p>
          </div>
          <div className="status-badge status-connected" role="status">
            <span className="status-dot" />
            Registered
          </div>
        </header>

        <section className="card" aria-labelledby="onboarding-heading">
          <AlertCard
            inline
            variant="success"
            title="Account Status: Registered"
            message="Your email is verified and your account is active. Complete the sections below to open your dashboard."
          />

          <form onSubmit={handleSaveAndContinue} style={{ marginTop: '1rem' }}>
            <h2 id="onboarding-heading" style={{ fontSize: '1.05rem', marginBottom: '0.75rem' }}>
              Section 1: Personal Details
            </h2>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '0.85rem',
              }}
            >
              <div className="field-group">
                <label htmlFor="onb-name">
                  Full Name <span className="required">*</span>
                </label>
                <input
                  id="onb-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>

              <div className="field-group">
                <label htmlFor="onb-email">
                  Email Address <span className="required">*</span>
                </label>
                <input id="onb-email" type="email" value={email} readOnly required />
              </div>

              <div className="field-group">
                <label htmlFor="onb-phone">
                  Contact Number (10 digits) <span className="required">*</span>
                </label>
                <input
                  id="onb-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="9876543210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  required
                />
              </div>

              <div className="field-group">
                <label htmlFor="onb-dob">
                  Date of Birth <span className="required">*</span>
                </label>
                <input
                  id="onb-dob"
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  required
                />
              </div>

              <div className="field-group">
                <label htmlFor="onb-gender">
                  Gender <span className="required">*</span>
                </label>
                <select id="onb-gender" value={gender} onChange={(e) => setGender(e.target.value)} required>
                  {GENDERS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="onb-marital">
                  Marital Status <span className="required">*</span>
                </label>
                <select
                  id="onb-marital"
                  value={maritalStatus}
                  onChange={(e) => setMaritalStatus(e.target.value)}
                  required
                >
                  {MARITAL_STATUSES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="onb-emergency">
                  Emergency Contact Number (10 digits) <span className="required">*</span>
                </label>
                <input
                  id="onb-emergency"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="9876501234"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  required
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="onb-address">
                Residential Address <span className="required">*</span>
              </label>
              <input
                id="onb-address"
                type="text"
                placeholder="Complete residential address, city, state"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
              />
            </div>

            <hr style={{ margin: '1.25rem 0', borderColor: '#e2e8f0' }} />

            <h2 style={{ fontSize: '1.05rem', marginBottom: '0.75rem' }}>
              Section 2: Department &amp; Employment Details
            </h2>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '0.85rem',
              }}
            >
              <div className="field-group">
                <label htmlFor="onb-dept">
                  Department <span className="required">*</span>
                </label>
                <select id="onb-dept" value={department} onChange={(e) => setDepartment(e.target.value)} required>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                  <option value="Others">Others</option>
                </select>
                {department === 'Others' && (
                  <input
                    type="text"
                    placeholder="Enter your department name"
                    value={customDepartment}
                    onChange={(e) => setCustomDepartment(e.target.value)}
                    required
                    style={{ marginTop: '0.5rem' }}
                  />
                )}
              </div>

              <div className="field-group">
                <label htmlFor="onb-desig">
                  Designation <span className="required">*</span>
                </label>
                <select id="onb-desig" value={designation} onChange={(e) => setDesignation(e.target.value)} required>
                  {DESIGNATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                  <option value="Others">Others</option>
                </select>
                {designation === 'Others' && (
                  <input
                    type="text"
                    placeholder="Enter your designation"
                    value={customDesignation}
                    onChange={(e) => setCustomDesignation(e.target.value)}
                    required
                    style={{ marginTop: '0.5rem' }}
                  />
                )}
              </div>

              <div className="field-group">
                <label htmlFor="onb-emp-type">
                  Employment Type <span className="required">*</span>
                </label>
                <select
                  id="onb-emp-type"
                  value={employmentType}
                  onChange={(e) => setEmploymentType(e.target.value)}
                  required
                >
                  {EMPLOYMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  <option value="Others">Others</option>
                </select>
                {employmentType === 'Others' && (
                  <input
                    type="text"
                    placeholder="Enter your employment type"
                    value={customEmploymentType}
                    onChange={(e) => setCustomEmploymentType(e.target.value)}
                    required
                    style={{ marginTop: '0.5rem' }}
                  />
                )}
              </div>

              <div className="field-group">
                <label htmlFor="onb-location">
                  Work Location <span className="required">*</span>
                </label>
                <select
                  id="onb-location"
                  value={workLocation}
                  onChange={(e) => setWorkLocation(e.target.value)}
                  required
                >
                  {WORK_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="onb-joining">
                  Joining Date <span className="required">*</span>
                </label>
                <input
                  id="onb-joining"
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  required
                />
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

            <div className="form-actions" style={{ marginTop: '1.1rem' }}>
              <button type="submit" className="btn btn-primary btn-full" disabled={saving}>
                {saving ? 'Saving & Opening Dashboard...' : 'Save & Continue'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
