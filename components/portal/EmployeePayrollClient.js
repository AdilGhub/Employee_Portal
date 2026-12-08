'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileText,
  IndianRupee,
  RefreshCw,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  FormInput,
  FormSelect,
  LoadingSkeleton,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
  Tabs,
} from '../ui';

function fmtInr(paise) {
  const inr = Math.round(Number(paise || 0)) / 100;
  return `₹${inr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function EmployeePayrollClient() {
  const [tab, setTab] = useState('payslips');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [payslips, setPayslips] = useState([]);
  const [currentStructure, setCurrentStructure] = useState(null);
  const [financialProfile, setFinancialProfile] = useState(null);
  const [declarations, setDeclarations] = useState([]);
  const [selectedPayslip, setSelectedPayslip] = useState(null);

  const now = new Date();
  const defaultFyStart = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
  const defaultFy = `${defaultFyStart}-${String((defaultFyStart + 1) % 100).padStart(2, '0')}`;

  const [taxForm, setTaxForm] = useState({
    financialYear: defaultFy,
    regime: 'NEW',
    section80CInr: '0',
    section80DInr: '0',
    hraExemptionInr: '0',
    otherExemptionsInr: '0',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [payRes, taxRes] = await Promise.all([
        fetch('/api/payroll/payslips', { cache: 'no-store' }),
        fetch('/api/payroll/tax', { cache: 'no-store' }),
      ]);
      const payJson = await payRes.json();
      if (!payRes.ok) throw new Error(payJson.error || 'Failed to load payroll data.');
      setPayslips(payJson.payslips || []);
      setCurrentStructure(payJson.currentStructure || null);
      setFinancialProfile(payJson.financialProfile || null);

      if (taxRes.ok) {
        const taxJson = await taxRes.json();
        setDeclarations(taxJson.declarations || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const annualTotals = useMemo(() => {
    return payslips.reduce(
      (acc, p) => {
        acc.gross += Number(p.grossEarningsPaise || 0);
        acc.deductions += Number(p.totalDeductionsPaise || 0);
        acc.net += Number(p.netPayPaise || 0);
        return acc;
      },
      { gross: 0, deductions: 0, net: 0 }
    );
  }, [payslips]);

  async function handleSubmitTax(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/payroll/tax', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          financialYear: taxForm.financialYear,
          regime: taxForm.regime,
          section80CInr: Number(taxForm.section80CInr || 0),
          section80DInr: Number(taxForm.section80DInr || 0),
          hraExemptionInr: Number(taxForm.hraExemptionInr || 0),
          otherExemptionsInr: Number(taxForm.otherExemptionsInr || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit declaration.');
      toast.success('Tax declaration submitted.');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div>
        <PageHeader title="Payroll & Personal Payslips" breadcrumbs={[{ label: 'Employee Portal', href: '/employee/dashboard' }, { label: 'Payroll' }]} />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader title="Payroll & Personal Payslips" breadcrumbs={[{ label: 'Employee Portal', href: '/employee/dashboard' }, { label: 'Payroll' }]} />
        <ErrorState message={error} onRetry={loadAll} />
      </div>
    );
  }

  const tabs = [
    { id: 'payslips', label: `My Payslips (${payslips.length})` },
    { id: 'salary', label: 'Salary & Annual Statement' },
    { id: 'tax', label: 'Tax Declarations' },
  ];

  return (
    <div>
      <PageHeader
        title="Payroll & Personal Payslips"
        subtitle="View your finalized payslips, permitted salary structure, and financial-year tax declarations."
        breadcrumbs={[
          { label: 'Employee Portal', href: '/employee/dashboard' },
          { label: 'Payroll & Payslips' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={loadAll}>
            <RefreshCw size={15} /> Refresh
          </Button>
        }
      />

      <div className="ds-stat-grid">
        <StatCard label="Latest Net Pay" value={payslips[0] ? fmtInr(payslips[0].netPayPaise) : '—'} meta={payslips[0]?.periodKey || 'No finalized payslips'} icon={IndianRupee} accent="teal" />
        <StatCard label="Monthly Gross" value={currentStructure ? fmtInr(currentStructure.monthlyGrossPaise) : '—'} meta={currentStructure ? `Effective ${currentStructure.effectiveFromDateKey}` : 'Not configured'} icon={Wallet} />
        <StatCard label="Annual CTC" value={currentStructure ? fmtInr(currentStructure.annualCtcPaise) : '—'} meta="Includes employer contributions" icon={ShieldCheck} />
        <StatCard label="YTD Net Paid" value={fmtInr(annualTotals.net)} meta={`${payslips.length} finalized periods`} icon={FileText} accent="teal" />
      </div>

      <Tabs tabs={tabs} activeTab={tab} onChange={setTab} />

      <div style={{ marginTop: '1rem', display: 'grid', gap: '1.25rem' }}>
        {tab === 'payslips' && (
          <Card title="My Payslips">
            {payslips.length === 0 ? (
              <EmptyState icon={FileText} title="No payslips available" description="Finalized monthly payslips will appear here." />
            ) : (
              <DataTable
                rows={payslips}
                rowKey="id"
                columns={[
                  { key: 'periodKey', label: 'Period' },
                  { key: 'financialYear', label: 'FY' },
                  { key: 'grossEarningsPaise', label: 'Gross', render: (p) => fmtInr(p.grossEarningsPaise) },
                  { key: 'totalDeductionsPaise', label: 'Deductions', render: (p) => fmtInr(p.totalDeductionsPaise) },
                  { key: 'netPayPaise', label: 'Net Pay', render: (p) => fmtInr(p.netPayPaise) },
                  { key: 'lopDays', label: 'LOP Days' },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (p) => (
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <Button variant="secondary" size="sm" onClick={() => setSelectedPayslip(p)}>View</Button>
                        <a href={`/api/payroll/payslips/${p.id}?format=pdf`}>
                          <Button variant="primary" size="sm"><Download size={14} /> PDF</Button>
                        </a>
                      </div>
                    ),
                  },
                ]}
              />
            )}
          </Card>
        )}

        {tab === 'salary' && (
          <>
            <Card title="Current Salary Structure">
              {!currentStructure ? (
                <EmptyState icon={Wallet} title="No active salary structure" description="Finance Admin has not configured your salary structure yet." />
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', fontSize: '0.9rem' }}>
                  <div><strong>Basic:</strong> {fmtInr(currentStructure.basicPaise)}</div>
                  <div><strong>HRA:</strong> {fmtInr(currentStructure.hraPaise)}</div>
                  <div><strong>Special Allowance:</strong> {fmtInr(currentStructure.specialAllowancePaise)}</div>
                  <div><strong>Other Earnings:</strong> {fmtInr(currentStructure.otherEarningsPaise)}</div>
                  <div><strong>Monthly Gross:</strong> {fmtInr(currentStructure.monthlyGrossPaise)}</div>
                  <div><strong>Annual CTC:</strong> {fmtInr(currentStructure.annualCtcPaise)}</div>
                  <div><strong>PAN:</strong> {financialProfile?.panMasked || 'Not on file'}</div>
                  <div><strong>Bank A/C:</strong> {financialProfile?.bankAccountMasked || 'Not on file'}</div>
                </div>
              )}
            </Card>

            <Card title="Annual Compensation Statement">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', fontSize: '0.9rem' }}>
                <div><strong>Total Gross Paid:</strong> {fmtInr(annualTotals.gross)}</div>
                <div><strong>Total Deductions:</strong> {fmtInr(annualTotals.deductions)}</div>
                <div><strong>Total Net Paid:</strong> {fmtInr(annualTotals.net)}</div>
                <div><strong>Payslips Count:</strong> {payslips.length}</div>
              </div>
            </Card>
          </>
        )}

        {tab === 'tax' && (
          <>
            <Card title="Submit / Update Tax Declaration">
              <form onSubmit={handleSubmitTax} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}>
                <FormInput label="Financial Year" required value={taxForm.financialYear} onChange={(e) => setTaxForm({ ...taxForm, financialYear: e.target.value })} placeholder="2026-27" />
                <FormSelect label="Tax Regime" value={taxForm.regime} onChange={(e) => setTaxForm({ ...taxForm, regime: e.target.value })} options={[{ value: 'NEW', label: 'New Regime' }, { value: 'OLD', label: 'Old Regime' }]} />
                <FormInput label="Section 80C (INR)" type="number" value={taxForm.section80CInr} onChange={(e) => setTaxForm({ ...taxForm, section80CInr: e.target.value })} />
                <FormInput label="Section 80D (INR)" type="number" value={taxForm.section80DInr} onChange={(e) => setTaxForm({ ...taxForm, section80DInr: e.target.value })} />
                <FormInput label="HRA Exemption (INR)" type="number" value={taxForm.hraExemptionInr} onChange={(e) => setTaxForm({ ...taxForm, hraExemptionInr: e.target.value })} />
                <FormInput label="Other Exemptions (INR)" type="number" value={taxForm.otherExemptionsInr} onChange={(e) => setTaxForm({ ...taxForm, otherExemptionsInr: e.target.value })} />
                <Button type="submit" variant="primary" loading={submitting}><Send size={15} /> Submit Declaration</Button>
              </form>
            </Card>

            <Card title="My Tax Declarations">
              <DataTable
                rows={declarations}
                rowKey="id"
                columns={[
                  { key: 'financialYear', label: 'FY' },
                  { key: 'regime', label: 'Regime' },
                  { key: 'section80CPaise', label: '80C', render: (d) => fmtInr(d.section80CPaise) },
                  { key: 'section80DPaise', label: '80D', render: (d) => fmtInr(d.section80DPaise) },
                  { key: 'hraExemptionPaise', label: 'HRA', render: (d) => fmtInr(d.hraExemptionPaise) },
                  {
                    key: 'status',
                    label: 'Status',
                    render: (d) => (
                      <StatusBadge variant={d.status === 'VERIFIED' ? 'success' : d.status === 'REJECTED' ? 'danger' : 'warning'}>
                        {d.status}
                      </StatusBadge>
                    ),
                  },
                ]}
              />
            </Card>
          </>
        )}
      </div>

      <Modal open={Boolean(selectedPayslip)} onClose={() => setSelectedPayslip(null)} title={`Payslip Breakdown — ${selectedPayslip?.periodKey || ''}`}>
        {selectedPayslip && (
          <div style={{ display: 'grid', gap: '0.6rem', fontSize: '0.9rem' }}>
            <div><strong>Employee:</strong> {selectedPayslip.employeeNameSnapshot} ({selectedPayslip.employeeCodeSnapshot})</div>
            <div><strong>Department:</strong> {selectedPayslip.departmentSnapshot}</div>
            <div><strong>PAN / Bank:</strong> {selectedPayslip.panMaskedSnapshot || '—'} / {selectedPayslip.bankAccountMaskedSnapshot || '—'}</div>
            <div><strong>Basic:</strong> {fmtInr(selectedPayslip.earningsBreakdown?.basicPaise)}</div>
            <div><strong>HRA:</strong> {fmtInr(selectedPayslip.earningsBreakdown?.hraPaise)}</div>
            <div><strong>Special Allowance:</strong> {fmtInr(selectedPayslip.earningsBreakdown?.specialAllowancePaise)}</div>
            <div><strong>PF Employee:</strong> {fmtInr(selectedPayslip.deductionsBreakdown?.pfEmployeePaise)}</div>
            <div><strong>ESI Employee:</strong> {fmtInr(selectedPayslip.deductionsBreakdown?.esiEmployeePaise)}</div>
            <div><strong>Professional Tax:</strong> {fmtInr(selectedPayslip.deductionsBreakdown?.professionalTaxPaise)}</div>
            <div><strong>TDS:</strong> {fmtInr(selectedPayslip.deductionsBreakdown?.tdsPaise)}</div>
            <div><strong>Gross:</strong> {fmtInr(selectedPayslip.grossEarningsPaise)} • <strong>Deductions:</strong> {fmtInr(selectedPayslip.totalDeductionsPaise)}</div>
            <div><strong>Net Pay:</strong> {fmtInr(selectedPayslip.netPayPaise)}</div>
          </div>
        )}
      </Modal>
    </div>
  );
}
