import { prisma } from './prisma.js';
import { getCompanyCurrentYear, isValidDateKey } from './leaveDates.js';
import { buildCsvDocument } from './leaveReportService.js';

export const TE_REPORT_TYPES = [
  'TRAVEL_BY_STATUS',
  'EXPENSES_BY_EMPLOYEE',
  'EXPENSES_BY_DEPARTMENT',
  'CATEGORY_BREAKDOWN',
  'PENDING_APPROVALS',
  'PENDING_REIMBURSEMENTS',
  'PAID_REIMBURSEMENTS',
  'POLICY_VIOLATIONS',
  'POLICY_EXCEPTIONS',
  'MONTHLY_SUMMARY',
  'ANNUAL_SUMMARY',
];

function formatPaiseAsCurrency(paise) {
  return (Number(paise || 0) / 100).toFixed(2);
}

function paginateRows(rows, pageInput, pageSizeInput) {
  const page = Math.max(1, Number.parseInt(pageInput || '1', 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(pageSizeInput || '50', 10) || 50));
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    rows: rows.slice(start, start + pageSize),
    pagination: { page: safePage, pageSize, total, totalPages },
  };
}

export async function generateTravelExpenseReport(
  {
    actorRole,
    reportType = 'TRAVEL_BY_STATUS',
    year: rawYear,
    startDateKey: rawStart,
    endDateKey: rawEnd,
    department: rawDept,
    page = 1,
    pageSize = 50,
    forExport = false,
  },
  db = prisma
) {
  if (!['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(actorRole)) {
    return { error: 'Only Finance Admin or Super Admin can access Travel & Expense financial reports.', status: 403 };
  }

  const type = String(reportType || 'TRAVEL_BY_STATUS').trim().toUpperCase();
  if (!TE_REPORT_TYPES.includes(type)) {
    return { error: `reportType must be one of: ${TE_REPORT_TYPES.join(', ')}.`, status: 400 };
  }

  const year = rawYear ? Number(rawYear) : getCompanyCurrentYear();
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return { error: 'Invalid year parameter.', status: 400 };
  }

  const startDateKey = rawStart && isValidDateKey(rawStart) ? rawStart : `${year}-01-01`;
  const endDateKey = rawEnd && isValidDateKey(rawEnd) ? rawEnd : `${year}-12-31`;
  if (startDateKey > endDateKey) {
    return { error: 'startDateKey must be on or before endDateKey.', status: 400 };
  }

  const department = rawDept ? String(rawDept).trim() : null;
  const empFilter = department ? { employee: { department } } : {};

  let columns = [];
  let allRows = [];

  if (type === 'TRAVEL_BY_STATUS') {
    columns = [
      { key: 'status', label: 'Status' },
      { key: 'count', label: 'Requisitions' },
      { key: 'estimatedAmount', label: 'Total Estimated Amount' },
    ];
    const reqs = await db.travelRequisition.findMany({
      where: { startDateKey: { lte: endDateKey }, endDateKey: { gte: startDateKey }, ...empFilter },
      select: { status: true, estimatedAmountPaise: true },
    });
    const map = new Map();
    for (const r of reqs) {
      if (!map.has(r.status)) map.set(r.status, { id: r.status, status: r.status, count: 0, paise: 0 });
      const row = map.get(r.status);
      row.count += 1;
      row.paise += r.estimatedAmountPaise;
    }
    allRows = Array.from(map.values()).map((r) => ({
      id: r.id,
      status: r.status,
      count: r.count,
      estimatedAmount: formatPaiseAsCurrency(r.paise),
    }));
  } else if (type === 'EXPENSES_BY_EMPLOYEE') {
    columns = [
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee Name' },
      { key: 'department', label: 'Department' },
      { key: 'claimsCount', label: 'Claims' },
      { key: 'totalClaimed', label: 'Total Claimed' },
      { key: 'totalPayable', label: 'Net Payable' },
    ];
    const claims = await db.expenseClaim.findMany({
      where: { status: { notIn: ['DRAFT', 'CANCELLED'] }, ...empFilter },
      include: { employee: { select: { id: true, employeeId: true, name: true, department: true } } },
    });
    const map = new Map();
    for (const c of claims) {
      const k = c.employeeId;
      if (!map.has(k)) {
        map.set(k, {
          id: k,
          employeeCode: c.employee?.employeeId || '',
          employeeName: c.employee?.name || '',
          department: c.employee?.department || '',
          claimsCount: 0,
          claimedPaise: 0,
          payablePaise: 0,
        });
      }
      const row = map.get(k);
      row.claimsCount += 1;
      row.claimedPaise += c.totalBaseAmountPaise;
      row.payablePaise += c.netPayablePaise;
    }
    allRows = Array.from(map.values()).map((r) => ({
      id: r.id,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      department: r.department,
      claimsCount: r.claimsCount,
      totalClaimed: formatPaiseAsCurrency(r.claimedPaise),
      totalPayable: formatPaiseAsCurrency(r.payablePaise),
    }));
  } else if (type === 'EXPENSES_BY_DEPARTMENT') {
    columns = [
      { key: 'department', label: 'Department' },
      { key: 'claimsCount', label: 'Claims' },
      { key: 'totalClaimed', label: 'Total Claimed' },
      { key: 'totalPayable', label: 'Net Payable' },
    ];
    const claims = await db.expenseClaim.findMany({
      where: { status: { notIn: ['DRAFT', 'CANCELLED'] }, ...empFilter },
      include: { employee: { select: { department: true } } },
    });
    const map = new Map();
    for (const c of claims) {
      const dept = c.employee?.department || 'Unassigned';
      if (!map.has(dept)) {
        map.set(dept, { id: dept, department: dept, claimsCount: 0, claimedPaise: 0, payablePaise: 0 });
      }
      const row = map.get(dept);
      row.claimsCount += 1;
      row.claimedPaise += c.totalBaseAmountPaise;
      row.payablePaise += c.netPayablePaise;
    }
    allRows = Array.from(map.values()).map((r) => ({
      id: r.id,
      department: r.department,
      claimsCount: r.claimsCount,
      totalClaimed: formatPaiseAsCurrency(r.claimedPaise),
      totalPayable: formatPaiseAsCurrency(r.payablePaise),
    }));
  } else if (type === 'CATEGORY_BREAKDOWN') {
    columns = [
      { key: 'categoryCode', label: 'Category Code' },
      { key: 'categoryName', label: 'Category Name' },
      { key: 'itemsCount', label: 'Entries' },
      { key: 'totalAmount', label: 'Total Amount' },
    ];
    const items = await db.expenseItem.findMany({
      where: {
        expenseDateKey: { gte: startDateKey, lte: endDateKey },
        claim: { status: { notIn: ['DRAFT', 'CANCELLED'] }, ...empFilter },
      },
      include: { category: { select: { code: true, name: true } } },
    });
    const map = new Map();
    for (const it of items) {
      const code = it.category?.code || 'OTHER';
      if (!map.has(code)) {
        map.set(code, { id: code, categoryCode: code, categoryName: it.category?.name || code, itemsCount: 0, paise: 0 });
      }
      const row = map.get(code);
      row.itemsCount += 1;
      row.paise += it.baseAmountPaise;
    }
    allRows = Array.from(map.values()).map((r) => ({
      id: r.id,
      categoryCode: r.categoryCode,
      categoryName: r.categoryName,
      itemsCount: r.itemsCount,
      totalAmount: formatPaiseAsCurrency(r.paise),
    }));
  } else if (type === 'PENDING_APPROVALS') {
    columns = [
      { key: 'kind', label: 'Type' },
      { key: 'refNumber', label: 'Reference #' },
      { key: 'employeeName', label: 'Employee' },
      { key: 'status', label: 'Status' },
      { key: 'amount', label: 'Amount' },
    ];
    const [travels, claims] = await Promise.all([
      db.travelRequisition.findMany({
        where: { status: { in: ['SUBMITTED', 'MANAGER_APPROVED', 'FINANCE_REVIEW'] }, ...empFilter },
        include: { employee: { select: { name: true } } },
      }),
      db.expenseClaim.findMany({
        where: { status: { in: ['SUBMITTED', 'MANAGER_APPROVED', 'FINANCE_REVIEW'] }, ...empFilter },
        include: { employee: { select: { name: true } } },
      }),
    ]);
    allRows = [
      ...travels.map((t) => ({
        id: `TR-${t.id}`,
        kind: 'TRAVEL',
        refNumber: t.requisitionNumber,
        employeeName: t.employee?.name || '',
        status: t.status,
        amount: formatPaiseAsCurrency(t.estimatedAmountPaise),
      })),
      ...claims.map((c) => ({
        id: `EC-${c.id}`,
        kind: 'EXPENSE',
        refNumber: c.claimNumber,
        employeeName: c.employee?.name || '',
        status: c.status,
        amount: formatPaiseAsCurrency(c.totalBaseAmountPaise),
      })),
    ];
  } else if (type === 'PENDING_REIMBURSEMENTS') {
    columns = [
      { key: 'claimNumber', label: 'Claim #' },
      { key: 'employeeName', label: 'Employee' },
      { key: 'department', label: 'Department' },
      { key: 'status', label: 'Status' },
      { key: 'netPayable', label: 'Payable Amount' },
    ];
    const claims = await db.expenseClaim.findMany({
      where: { status: { in: ['APPROVED', 'PROCESSING'] }, ...empFilter },
      include: { employee: { select: { name: true, department: true } } },
    });
    allRows = claims.map((c) => ({
      id: c.id,
      claimNumber: c.claimNumber,
      employeeName: c.employee?.name || '',
      department: c.employee?.department || '',
      status: c.status,
      netPayable: formatPaiseAsCurrency(c.netPayablePaise),
    }));
  } else if (type === 'PAID_REIMBURSEMENTS') {
    columns = [
      { key: 'claimNumber', label: 'Claim #' },
      { key: 'employeeName', label: 'Employee' },
      { key: 'paymentReference', label: 'Payment Ref' },
      { key: 'paymentDateKey', label: 'Payment Date' },
      { key: 'paymentMethod', label: 'Method' },
      { key: 'finalPayable', label: 'Paid Amount' },
    ];
    const records = await db.reimbursementRecord.findMany({
      where: { isImmutable: true, ...empFilter },
      orderBy: [{ paidAt: 'desc' }],
      include: {
        employee: { select: { name: true } },
        claim: { select: { claimNumber: true } },
      },
    });
    allRows = records.map((r) => ({
      id: r.id,
      claimNumber: r.claim?.claimNumber || '',
      employeeName: r.employee?.name || '',
      paymentReference: r.paymentReference || '',
      paymentDateKey: r.paymentDateKey || '',
      paymentMethod: r.paymentMethod || '',
      finalPayable: formatPaiseAsCurrency(r.finalPayablePaise),
    }));
  } else if (type === 'POLICY_VIOLATIONS' || type === 'POLICY_EXCEPTIONS') {
    columns = [
      { key: 'claimNumber', label: 'Claim #' },
      { key: 'employeeName', label: 'Employee' },
      { key: 'status', label: 'Status' },
      { key: 'totalAmount', label: 'Amount' },
      { key: 'reasons', label: 'Violations / Exceptions' },
    ];
    const claims = await db.expenseClaim.findMany({
      where: { hasPolicyException: true, ...empFilter },
      include: { employee: { select: { name: true } } },
    });
    allRows = claims.map((c) => ({
      id: c.id,
      claimNumber: c.claimNumber,
      employeeName: c.employee?.name || '',
      status: c.status,
      totalAmount: formatPaiseAsCurrency(c.totalBaseAmountPaise),
      reasons: (c.exceptionReasons || []).join(' | '),
    }));
  } else if (type === 'MONTHLY_SUMMARY' || type === 'ANNUAL_SUMMARY') {
    const isAnnual = type === 'ANNUAL_SUMMARY';
    columns = [
      { key: 'period', label: isAnnual ? 'Year' : 'Month (YYYY-MM)' },
      { key: 'itemsCount', label: 'Expense Entries' },
      { key: 'totalAmount', label: 'Total Base Amount' },
    ];
    const items = await db.expenseItem.findMany({
      where: {
        expenseDateKey: { gte: startDateKey, lte: endDateKey },
        claim: { status: { notIn: ['DRAFT', 'CANCELLED', 'REJECTED'] }, ...empFilter },
      },
      select: { expenseDateKey: true, baseAmountPaise: true },
    });
    const map = new Map();
    for (const it of items) {
      const period = isAnnual ? it.expenseDateKey.slice(0, 4) : it.expenseDateKey.slice(0, 7);
      if (!map.has(period)) map.set(period, { id: period, period, itemsCount: 0, paise: 0 });
      const row = map.get(period);
      row.itemsCount += 1;
      row.paise += it.baseAmountPaise;
    }
    allRows = Array.from(map.values())
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((r) => ({
        id: r.id,
        period: r.period,
        itemsCount: r.itemsCount,
        totalAmount: formatPaiseAsCurrency(r.paise),
      }));
  }

  if (forExport) {
    return {
      status: 200,
      reportType: type,
      columns,
      rows: allRows,
      csv: buildCsvDocument(columns, allRows),
    };
  }

  const paged = paginateRows(allRows, page, pageSize);
  return {
    status: 200,
    reportType: type,
    columns,
    rows: paged.rows,
    pagination: paged.pagination,
  };
}
