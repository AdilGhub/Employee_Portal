export const EMPLOYEE_NAV_GROUPS = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      { label: 'Dashboard', href: '/employee/dashboard', icon: 'LayoutDashboard' },
      { label: 'My Profile', href: '/employee/profile', icon: 'User' },
    ],
  },
  {
    id: 'time',
    label: 'Time & Attendance',
    items: [
      { label: 'Leave Management', href: '/employee/leave', icon: 'CalendarDays' },
      { label: 'Attendance Management', href: '/employee/attendance', icon: 'Clock' },
    ],
  },
  {
    id: 'compensation',
    label: 'Compensation',
    items: [
      { label: 'Payroll Management', href: '/employee/payroll', icon: 'Wallet' },
      { label: 'Travel & Expenses', href: '/employee/travel-expenses', icon: 'Plane' },
    ],
  },
  {
    id: 'growth',
    label: 'Growth & Culture',
    items: [
      { label: 'Performance Management', href: '/employee/performance', icon: 'Target' },
      { label: 'Learning Management', href: '/employee/learning', icon: 'GraduationCap' },
      { label: 'Employee Engagement', href: '/employee/engagement', icon: 'Award' },
    ],
  },
  {
    id: 'people',
    label: 'Organization & Support',
    items: [
      { label: 'Organization Management', href: '/employee/organization', icon: 'Network' },
      { label: 'Service Desk', href: '/employee/service-desk', icon: 'LifeBuoy' },
    ],
  },
];

export const ADMIN_NAV_GROUPS = [
  {
    id: 'admin-overview',
    label: 'Administration',
    roles: ['HR_ADMIN', 'FINANCE_ADMIN', 'IT_ADMIN', 'SUPER_ADMIN'],
    items: [
      { label: 'Admin Dashboard', href: '/admin/dashboard', icon: 'ShieldCheck', roles: ['HR_ADMIN', 'FINANCE_ADMIN', 'IT_ADMIN', 'SUPER_ADMIN'] },
    ],
  },
  {
    id: 'admin-people',
    label: 'People & Access',
    roles: ['HR_ADMIN', 'SUPER_ADMIN'],
    items: [
      { label: 'Employee Management', href: '/admin/employees', icon: 'Users', roles: ['HR_ADMIN', 'SUPER_ADMIN'] },
      { label: 'Role & Access Control', href: '/admin/roles', icon: 'KeyRound', roles: ['HR_ADMIN', 'SUPER_ADMIN'] },
      { label: 'Organization & Hierarchy', href: '/admin/organization', icon: 'Network', roles: ['HR_ADMIN', 'SUPER_ADMIN'] },
    ],
  },
  {
    id: 'admin-hr-ops',
    label: 'HR Operations',
    roles: ['HR_ADMIN', 'SUPER_ADMIN'],
    items: [
      { label: 'Leave Administration', href: '/admin/leave', icon: 'CalendarDays', roles: ['HR_ADMIN', 'SUPER_ADMIN'] },
      { label: 'Attendance & Geo-Fence', href: '/admin/attendance', icon: 'MapPin', roles: ['HR_ADMIN', 'SUPER_ADMIN'] },
      { label: 'Performance Cycles', href: '/admin/performance', icon: 'Target', roles: ['HR_ADMIN', 'SUPER_ADMIN'] },
      { label: 'Learning Administration', href: '/admin/learning', icon: 'GraduationCap', roles: ['HR_ADMIN', 'SUPER_ADMIN'] },
      { label: 'Engagement & Surveys', href: '/admin/engagement', icon: 'Award', roles: ['HR_ADMIN', 'SUPER_ADMIN'] },
    ],
  },
  {
    id: 'admin-finance',
    label: 'Finance & Payroll',
    roles: ['FINANCE_ADMIN', 'SUPER_ADMIN'],
    items: [
      { label: 'Payroll & Tax Config', href: '/admin/payroll', icon: 'Wallet', roles: ['FINANCE_ADMIN', 'SUPER_ADMIN'] },
      { label: 'Travel & Expense Admin', href: '/admin/travel-expenses', icon: 'Receipt', roles: ['FINANCE_ADMIN', 'SUPER_ADMIN'] },
    ],
  },
  {
    id: 'admin-support',
    label: 'Support & Governance',
    roles: ['HR_ADMIN', 'FINANCE_ADMIN', 'IT_ADMIN', 'SUPER_ADMIN'],
    items: [
      { label: 'Ticket Administration', href: '/admin/tickets', icon: 'LifeBuoy', roles: ['HR_ADMIN', 'FINANCE_ADMIN', 'IT_ADMIN', 'SUPER_ADMIN'] },
      { label: 'Audit Logs', href: '/admin/audit-logs', icon: 'FileText', roles: ['HR_ADMIN', 'FINANCE_ADMIN', 'IT_ADMIN', 'SUPER_ADMIN'] },
    ],
  },
];

export function getNavGroupsForPortal(portalType, role) {
  if (portalType === 'admin') {
    return ADMIN_NAV_GROUPS.filter((group) => group.roles.includes(role))
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => item.roles.includes(role)),
      }))
      .filter((group) => group.items.length > 0);
  }

  return EMPLOYEE_NAV_GROUPS;
}
