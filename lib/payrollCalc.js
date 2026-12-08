export function inrToPaise(inrAmount) {
  const num = Number(inrAmount);
  if (!Number.isFinite(num)) return NaN;
  return Math.round(num * 100);
}

export function paiseToInr(paise) {
  return Math.round(Number(paise || 0)) / 100;
}

export function formatInrFromPaise(paise) {
  const inr = paiseToInr(paise);
  return `INR ${inr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function bpsOf(amountPaise, bps) {
  return Math.round((Number(amountPaise || 0) * Number(bps || 0)) / 10000);
}

export function parsePeriodKey(periodKey) {
  if (typeof periodKey !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodKey.trim())) {
    return { ok: false, error: 'periodKey must be in YYYY-MM format.' };
  }
  const [year, month] = periodKey.trim().split('-').map(Number);
  return { ok: true, periodKey: periodKey.trim(), year, month };
}

export function getDaysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getIndianFinancialYear(year, month) {
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

export function isValidFinancialYear(fy) {
  return typeof fy === 'string' && /^\d{4}-\d{2}$/.test(fy.trim());
}

export function maskPan(pan) {
  const clean = String(pan || '').trim().toUpperCase();
  if (!clean) return null;
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(clean)) return null;
  return `${clean.slice(0, 2)}***${clean.slice(5, 9)}*`;
}

export function maskBankAccount(accountNumber) {
  const clean = String(accountNumber || '').replace(/\s+/g, '');
  if (!clean) return null;
  if (!/^\d{6,20}$/.test(clean)) return null;
  return `****${clean.slice(-4)}`;
}

export function computeProfessionalTaxPaise(grossPaise, ptSlabs) {
  if (!Array.isArray(ptSlabs) || ptSlabs.length === 0) return 0;
  for (const slab of ptSlabs) {
    const min = Number(slab.minGrossPaise ?? 0);
    const max = slab.maxGrossPaise !== null && slab.maxGrossPaise !== undefined ? Number(slab.maxGrossPaise) : Infinity;
    if (grossPaise >= min && grossPaise <= max) {
      return Math.max(0, Math.round(Number(slab.taxPaise || 0)));
    }
  }
  return 0;
}

export function computeAnnualTaxFromSlabs(taxableAnnualPaise, slabs = [], cessRateBps = 400) {
  if (taxableAnnualPaise <= 0 || !Array.isArray(slabs) || slabs.length === 0) {
    return 0;
  }
  let baseTaxPaise = 0;
  for (const slab of slabs) {
    const min = Number(slab.minPaise ?? 0);
    const max = slab.maxPaise !== null && slab.maxPaise !== undefined ? Number(slab.maxPaise) : Infinity;
    const rateBps = Number(slab.rateBps ?? 0);
    if (taxableAnnualPaise > min) {
      const taxableInSlab = Math.min(taxableAnnualPaise, max) - min;
      if (taxableInSlab > 0) {
        baseTaxPaise += bpsOf(taxableInSlab, rateBps);
      }
    }
  }
  const cessPaise = bpsOf(baseTaxPaise, cessRateBps);
  return Math.max(0, baseTaxPaise + cessPaise);
}

export function computeMonthlyTdsPaise({ annualGrossPaise, declaration = null, taxConfig = null }) {
  if (!taxConfig || annualGrossPaise <= 0) return 0;
  const regime = declaration?.regime || 'NEW';
  const stdDed =
    regime === 'OLD'
      ? Number(taxConfig.standardDeductionOldPaise ?? 5000000)
      : Number(taxConfig.standardDeductionNewPaise ?? 7500000);

  let exemptions = stdDed;
  if (regime === 'OLD' && declaration && declaration.status === 'VERIFIED') {
    exemptions +=
      Math.min(15000000, Number(declaration.section80CPaise || 0)) +
      Number(declaration.section80DPaise || 0) +
      Number(declaration.hraExemptionPaise || 0) +
      Number(declaration.otherExemptionsPaise || 0);
  }

  const taxableAnnual = Math.max(0, annualGrossPaise - exemptions);
  const slabs = regime === 'OLD' ? taxConfig.oldRegimeSlabs : taxConfig.newRegimeSlabs;
  const annualTax = computeAnnualTaxFromSlabs(
    taxableAnnual,
    slabs,
    Number(taxConfig.cessRateBps ?? 400)
  );
  return Math.round(annualTax / 12);
}

export function calculateEmployeePayrollItem({
  structure,
  settings,
  calendarDays,
  unpaidLeaveDays = 0,
  attendanceAbsentDays = 0,
  monthlyTdsPaise = 0,
}) {
  const safeCalDays = Math.max(1, Number(calendarDays || 30));
  const rawLop = Math.max(0, Number(unpaidLeaveDays || 0)) + Math.max(0, Number(attendanceAbsentDays || 0));
  const lopDays = Math.min(safeCalDays, Math.round(rawLop * 2) / 2);
  const payableDays = Math.max(0, safeCalDays - lopDays);

  const prorate = (paise) => Math.round((Number(paise || 0) * payableDays) / safeCalDays);

  const fullBasic = Number(structure.basicPaise || 0);
  const fullHra = Number(structure.hraPaise || 0);
  const fullSpecial = Number(structure.specialAllowancePaise || 0);
  const fullOther = Number(structure.otherEarningsPaise || 0);
  const fullGross = fullBasic + fullHra + fullSpecial + fullOther;

  const basicPaise = prorate(fullBasic);
  const hraPaise = prorate(fullHra);
  const specialAllowancePaise = prorate(fullSpecial);
  const otherEarningsPaise = prorate(fullOther);
  const grossEarningsPaise = basicPaise + hraPaise + specialAllowancePaise + otherEarningsPaise;
  const lopDeductionPaise = Math.max(0, fullGross - grossEarningsPaise);

  let pfEmployeePaise = 0;
  let employerPfPaise = 0;
  if (settings?.pfEnabled && structure.pfEligible) {
    const pfWage = Math.min(basicPaise, Number(settings.pfWageCeilingPaise ?? 1500000));
    pfEmployeePaise = bpsOf(pfWage, Number(settings.pfEmployeeRateBps ?? 1200));
    employerPfPaise = bpsOf(pfWage, Number(settings.pfEmployerRateBps ?? 1200));
  }

  let esiEmployeePaise = 0;
  let employerEsiPaise = 0;
  if (
    settings?.esiEnabled &&
    structure.esiEligible &&
    grossEarningsPaise > 0 &&
    grossEarningsPaise <= Number(settings.esiGrossCeilingPaise ?? 2100000)
  ) {
    esiEmployeePaise = bpsOf(grossEarningsPaise, Number(settings.esiEmployeeRateBps ?? 75));
    employerEsiPaise = bpsOf(grossEarningsPaise, Number(settings.esiEmployerRateBps ?? 325));
  }

  let professionalTaxPaise = 0;
  if (settings?.ptEnabled && structure.ptEligible && grossEarningsPaise > 0) {
    professionalTaxPaise = computeProfessionalTaxPaise(grossEarningsPaise, settings.ptSlabs);
  }

  const tdsPaise = grossEarningsPaise > 0 ? Math.max(0, Math.round(Number(monthlyTdsPaise || 0))) : 0;

  let otherDeductionsPaise = 0;
  const customComponents = Array.isArray(structure.customComponents) ? structure.customComponents : [];
  for (const comp of customComponents) {
    if (comp?.type === 'DEDUCTION') {
      otherDeductionsPaise += Math.max(0, Math.round(Number(comp.amountPaise || 0)));
    }
  }

  const totalDeductionsPaise =
    pfEmployeePaise + esiEmployeePaise + professionalTaxPaise + tdsPaise + otherDeductionsPaise;
  const netPayPaise = Math.max(0, grossEarningsPaise - totalDeductionsPaise);

  return {
    calendarDays: safeCalDays,
    payableDays,
    unpaidLeaveDays: Number(unpaidLeaveDays || 0),
    attendanceAbsentDays: Number(attendanceAbsentDays || 0),
    lopDays,
    lopDeductionPaise,
    basicPaise,
    hraPaise,
    specialAllowancePaise,
    otherEarningsPaise,
    grossEarningsPaise,
    pfEmployeePaise,
    esiEmployeePaise,
    professionalTaxPaise,
    tdsPaise,
    otherDeductionsPaise,
    totalDeductionsPaise,
    netPayPaise,
    employerPfPaise,
    employerEsiPaise,
  };
}

export function escapeCsvCell(value) {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function generatePayslipPdfBuffer(payslip) {
  const sanitizePdfText = (s) =>
    String(s ?? '')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');

  const lines = [
    `PAYSLIP - ${payslip.periodKey} (FY ${payslip.financialYear})`,
    `Employee: ${payslip.employeeNameSnapshot} (${payslip.employeeCodeSnapshot})`,
    `Department: ${payslip.departmentSnapshot} | Designation: ${payslip.designationSnapshot || '-'}`,
    `PAN: ${payslip.panMaskedSnapshot || 'N/A'} | Bank A/C: ${payslip.bankAccountMaskedSnapshot || 'N/A'}`,
    `LOP Days: ${payslip.lopDays || 0}`,
    '------------------------------------------------------------',
    `Gross Earnings: ${formatInrFromPaise(payslip.grossEarningsPaise)}`,
    `Total Deductions: ${formatInrFromPaise(payslip.totalDeductionsPaise)}`,
    `Net Pay: ${formatInrFromPaise(payslip.netPayPaise)}`,
    '------------------------------------------------------------',
    'Generated by Employee Portal Payroll Management (INR)',
  ];

  const streamOps = ['BT', '/F1 11 Tf', '50 760 Td', '18 TL'];
  lines.forEach((line, idx) => {
    if (idx === 0) {
      streamOps.push(`(${sanitizePdfText(line)}) Tj`);
    } else {
      streamOps.push(`T* (${sanitizePdfText(line)}) Tj`);
    }
  });
  streamOps.push('ET');
  const streamContent = streamOps.join('\n');

  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${Buffer.byteLength(streamContent, 'utf8')} >> stream\n${streamContent}\nendstream endobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}
