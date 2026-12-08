export const DEMO_ROLE = 'DEMO_VIEWER';

export const ROLES = [
  'EMPLOYEE',
  'MANAGER',
  'HR_ADMIN',
  'FINANCE_ADMIN',
  'IT_ADMIN',
  'SUPER_ADMIN',
];

export const ADMIN_PORTAL_ROLES = [
  'HR_ADMIN',
  'FINANCE_ADMIN',
  'IT_ADMIN',
  'SUPER_ADMIN',
];

export const ACCOUNT_STATUSES = ['Invited', 'Active', 'Inactive', 'Suspended'];

export function isAdminRole(role) {
  return ADMIN_PORTAL_ROLES.includes(role);
}

export function canAssignRole(actorRole, targetCurrentRole, targetNewRole, isSelf) {
  if (isSelf) return false;
  if (!ROLES.includes(targetNewRole)) return false;

  if (actorRole === 'SUPER_ADMIN') {
    return true;
  }

  if (actorRole === 'HR_ADMIN') {
    if (ADMIN_PORTAL_ROLES.includes(targetCurrentRole)) {
      return false;
    }
    return targetNewRole === 'EMPLOYEE' || targetNewRole === 'MANAGER';
  }

  return false;
}

export function canUpdateEmployeeStatus(actorRole, targetCurrentRole, isSelf) {
  if (isSelf) return false;
  if (actorRole === 'SUPER_ADMIN') return true;
  if (actorRole === 'HR_ADMIN') {
    return !ADMIN_PORTAL_ROLES.includes(targetCurrentRole);
  }
  return false;
}

export function canViewHrEmployeeDetails(actor, targetEmployee) {
  if (!actor || !targetEmployee) return false;
  if (actor.id === targetEmployee.id) return true;
  if (actor.role === 'SUPER_ADMIN' || actor.role === 'HR_ADMIN') return true;
  if (actor.role === 'MANAGER' && targetEmployee.managerId === actor.id) return true;
  return false;
}

export function isDemoRole(role) {
  return role === DEMO_ROLE;
}

export function getPortalCapabilities(role) {
  if (role === DEMO_ROLE) {
    return {
      canAccessEmployeePortal: false,
      canAccessAdminPortal: false,
      canAccessDemoPortal: true,
      isManager: false,
      canManageEmployees: false,
      canManageRoles: false,
      canManageAllRoles: false,
      canManageDepartments: false,
      canAccessPayrollAdmin: false,
      canManageHrTickets: false,
      canManageFinanceTickets: false,
      canManageItTickets: false,
      canViewAuditLogs: false,
    };
  }

  return {
    canAccessEmployeePortal: ROLES.includes(role),
    canAccessAdminPortal: isAdminRole(role),
    canAccessDemoPortal: false,
    isManager: role === 'MANAGER',
    canManageEmployees: role === 'HR_ADMIN' || role === 'SUPER_ADMIN',
    canManageRoles: role === 'HR_ADMIN' || role === 'SUPER_ADMIN',
    canManageAllRoles: role === 'SUPER_ADMIN',
    canManageDepartments: role === 'HR_ADMIN' || role === 'SUPER_ADMIN',
    canAccessPayrollAdmin: role === 'FINANCE_ADMIN' || role === 'SUPER_ADMIN',
    canManageHrTickets: role === 'HR_ADMIN' || role === 'SUPER_ADMIN',
    canManageFinanceTickets: role === 'FINANCE_ADMIN' || role === 'SUPER_ADMIN',
    canManageItTickets: role === 'IT_ADMIN' || role === 'SUPER_ADMIN',
    canViewAuditLogs: isAdminRole(role),
  };
}
