import { DataScope, PermissionAction, RoleCategory } from './enums';

export interface RbacModuleDef {
  code: string;
  name: string;
  group: string;
  isSensitive?: boolean;
  isOwnershipProtected?: boolean;
  supportedActions?: readonly PermissionAction[];
}

const A = PermissionAction;

export const RBAC_MODULES: RbacModuleDef[] = [
  { code: 'dashboard', name: 'Main Dashboard', group: 'Core', supportedActions: [A.VIEW] },
  { code: 'employees', name: 'Employee Management', group: 'HRM', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.APPROVE, A.EXPORT, A.ASSIGN, A.MANAGE] },
  { code: 'onboarding', name: 'Employee Registration & Onboarding', group: 'HRM', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.APPROVE, A.REJECT, A.MANAGE] },
  { code: 'users', name: 'User Management', group: 'Security', isSensitive: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.MANAGE] },
  { code: 'branches', name: 'Branch Management', group: 'Organization', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.MANAGE] },
  { code: 'departments', name: 'Department Management', group: 'Organization', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE] },
  { code: 'organization', name: 'Organization & Structure', group: 'Organization', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.MANAGE] },
  { code: 'crm', name: 'CRM', group: 'CRM & Sales', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.EXPORT, A.ASSIGN, A.MANAGE] },
  { code: 'travel_ops', name: 'Travel Operations & Service Files', group: 'CRM & Sales', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.APPROVE, A.PRINT, A.ASSIGN, A.MANAGE] },
  { code: 'leads', name: 'Leads', group: 'CRM & Sales', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.EXPORT, A.ASSIGN] },
  { code: 'customers', name: 'Customers', group: 'CRM & Sales', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.EXPORT, A.PRINT, A.ASSIGN, A.MANAGE] },
  { code: 'sales', name: 'Sales', group: 'CRM & Sales', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.APPROVE, A.EXPORT] },
  { code: 'support', name: 'Support Tickets', group: 'CRM & Sales', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.ASSIGN] },
  { code: 'marketing', name: 'Marketing', group: 'CRM & Sales', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.EXPORT] },
  { code: 'hr', name: 'HR', group: 'HRM', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.APPROVE, A.REJECT, A.EXPORT, A.MANAGE] },
  { code: 'attendance', name: 'Attendance', group: 'HRM', supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.APPROVE, A.EXPORT] },
  { code: 'leave_management', name: 'Leave Management', group: 'HRM', supportedActions: [A.VIEW, A.CREATE, A.APPROVE, A.REJECT, A.EXPORT] },
  { code: 'payroll', name: 'Payroll', group: 'Finance & Payroll', isSensitive: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.APPROVE, A.EXPORT, A.PRINT, A.MANAGE] },
  { code: 'salary', name: 'Salary', group: 'Finance & Payroll', isSensitive: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.APPROVE, A.PRINT, A.MANAGE] },
  { code: 'commission', name: 'Commission', group: 'Finance & Payroll', isSensitive: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.APPROVE, A.PRINT] },
  { code: 'commissions', name: 'Staff Commissions', group: 'Finance & Payroll', isSensitive: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.APPROVE, A.PRINT] },
  { code: 'invoices', name: 'Invoices & Billing', group: 'Finance & Payroll', isSensitive: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.APPROVE, A.EXPORT, A.PRINT] },
  { code: 'accounting', name: 'Accounting & Financial Statements', group: 'Finance & Payroll', isSensitive: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.APPROVE, A.EXPORT, A.PRINT] },
  { code: 'finance', name: 'Finance', group: 'Finance & Payroll', isSensitive: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.APPROVE, A.EXPORT, A.PRINT, A.MANAGE] },
  { code: 'accounts', name: 'Accounts', group: 'Finance & Payroll', isSensitive: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.APPROVE, A.EXPORT] },
  { code: 'income_expenses', name: 'Income & Expenses', group: 'Finance & Payroll', isSensitive: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.APPROVE, A.EXPORT] },
  { code: 'reports', name: 'Reports & Analytics', group: 'BI & Reporting', supportedActions: [A.VIEW, A.EXPORT, A.PRINT] },
  { code: 'documents', name: 'Document Management', group: 'Documents', isSensitive: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.DOWNLOAD, A.PRINT, A.MANAGE] },
  { code: 'notifications', name: 'Notifications', group: 'Core', supportedActions: [A.VIEW] },
  { code: 'workflows', name: 'Approval Workflows', group: 'Administration', supportedActions: [A.VIEW, A.CREATE, A.APPROVE, A.REJECT, A.MANAGE] },
  { code: 'settings', name: 'Settings', group: 'Administration', supportedActions: [A.VIEW, A.EDIT, A.MANAGE, A.CONFIGURE] },
  { code: 'roles_permissions', name: 'Roles & Permissions', group: 'Security', isSensitive: true, isOwnershipProtected: true, supportedActions: [A.VIEW, A.CREATE, A.EDIT, A.DELETE, A.APPROVE, A.REJECT, A.ASSIGN, A.MANAGE, A.CONFIGURE] },
  { code: 'ownership', name: 'Ownership & Protected Admin Controls', group: 'Security', isSensitive: true, isOwnershipProtected: true, supportedActions: [A.VIEW, A.EDIT, A.APPROVE, A.MANAGE, A.CONFIGURE] },
  { code: 'audit', name: 'Audit Logs', group: 'Security', isSensitive: true, supportedActions: [A.VIEW, A.EXPORT] },
  { code: 'system_config', name: 'System Configuration', group: 'Security', isSensitive: true, isOwnershipProtected: true, supportedActions: [A.VIEW, A.EDIT, A.MANAGE, A.CONFIGURE] },
];

export function getSupportedActionsForResource(resource: string): readonly PermissionAction[] {
  const mod = RBAC_MODULES.find((m) => m.code === resource);
  return mod?.supportedActions ?? ALL_PERMISSION_ACTIONS;
}

export interface DefaultRoleDef {
  code: string;
  name: string;
  category: RoleCategory;
  description: string;
  isSystem: boolean;
  isOwnership: boolean;
  defaultScope: DataScope;
}

export const DEFAULT_ROLES: DefaultRoleDef[] = [
  // Ownership
  { code: 'FOUNDER', name: 'Founder', category: RoleCategory.OWNERSHIP, description: 'Company founder with unrestricted ownership authority', isSystem: true, isOwnership: true, defaultScope: DataScope.GLOBAL },
  { code: 'OWNER', name: 'Owner', category: RoleCategory.OWNERSHIP, description: 'Company owner with unrestricted ownership authority', isSystem: true, isOwnership: true, defaultScope: DataScope.GLOBAL },
  { code: 'CO_FOUNDER', name: 'Co-Founder', category: RoleCategory.OWNERSHIP, description: 'Company co-founder with ownership privileges', isSystem: true, isOwnership: true, defaultScope: DataScope.GLOBAL },
  { code: 'SHAREHOLDER', name: 'Shareholder', category: RoleCategory.OWNERSHIP, description: 'Shareholder with ownership-level oversight', isSystem: true, isOwnership: true, defaultScope: DataScope.GLOBAL },

  // Executive Management
  { code: 'CEO', name: 'CEO', category: RoleCategory.EXECUTIVE_MANAGEMENT, description: 'Chief Executive Officer', isSystem: true, isOwnership: false, defaultScope: DataScope.GLOBAL },
  { code: 'MANAGING_DIRECTOR', name: 'Managing Director', category: RoleCategory.EXECUTIVE_MANAGEMENT, description: 'Managing Director', isSystem: true, isOwnership: false, defaultScope: DataScope.GLOBAL },
  { code: 'COO', name: 'COO', category: RoleCategory.EXECUTIVE_MANAGEMENT, description: 'Chief Operating Officer', isSystem: true, isOwnership: false, defaultScope: DataScope.GLOBAL },
  { code: 'CTO', name: 'CTO', category: RoleCategory.EXECUTIVE_MANAGEMENT, description: 'Chief Technology Officer', isSystem: true, isOwnership: false, defaultScope: DataScope.GLOBAL },
  { code: 'CFO', name: 'CFO', category: RoleCategory.EXECUTIVE_MANAGEMENT, description: 'Chief Financial Officer', isSystem: true, isOwnership: false, defaultScope: DataScope.GLOBAL },
  { code: 'CHRO', name: 'CHRO / HR Director', category: RoleCategory.EXECUTIVE_MANAGEMENT, description: 'Chief Human Resources Officer / HR Director', isSystem: true, isOwnership: false, defaultScope: DataScope.GLOBAL },
  { code: 'CMO', name: 'CMO', category: RoleCategory.EXECUTIVE_MANAGEMENT, description: 'Chief Marketing Officer', isSystem: true, isOwnership: false, defaultScope: DataScope.GLOBAL },

  // System Administration
  { code: 'SUPER_ADMIN', name: 'Super Admin', category: RoleCategory.SYSTEM_ADMINISTRATION, description: 'System Super Administrator (non-ownership protected)', isSystem: true, isOwnership: false, defaultScope: DataScope.GLOBAL },
  { code: 'SYSTEM_ADMIN', name: 'System Administrator', category: RoleCategory.SYSTEM_ADMINISTRATION, description: 'System Administrator', isSystem: true, isOwnership: false, defaultScope: DataScope.ALL_BRANCHES },
  { code: 'IT_ADMIN', name: 'IT Administrator', category: RoleCategory.SYSTEM_ADMINISTRATION, description: 'IT Infrastructure & Systems Administrator', isSystem: true, isOwnership: false, defaultScope: DataScope.ALL_BRANCHES },
  { code: 'SECURITY_ADMIN', name: 'Security Administrator', category: RoleCategory.SYSTEM_ADMINISTRATION, description: 'Security & Audit Administrator', isSystem: true, isOwnership: false, defaultScope: DataScope.ALL_BRANCHES },

  // Department Management
  { code: 'HR_MANAGER', name: 'HR Manager', category: RoleCategory.DEPARTMENT_MANAGEMENT, description: 'Human Resources Department Manager', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'FINANCE_MANAGER', name: 'Finance Manager', category: RoleCategory.DEPARTMENT_MANAGEMENT, description: 'Finance Department Manager', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'ACCOUNTS_MANAGER', name: 'Accounts Manager', category: RoleCategory.DEPARTMENT_MANAGEMENT, description: 'Accounts Department Manager', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'SALES_MANAGER', name: 'Sales Manager', category: RoleCategory.DEPARTMENT_MANAGEMENT, description: 'Sales Department Manager', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'MARKETING_MANAGER', name: 'Marketing Manager', category: RoleCategory.DEPARTMENT_MANAGEMENT, description: 'Marketing Department Manager', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'OPERATIONS_MANAGER', name: 'Operations Manager', category: RoleCategory.DEPARTMENT_MANAGEMENT, description: 'Operations Department Manager', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'BRANCH_MANAGER', name: 'Branch Manager', category: RoleCategory.DEPARTMENT_MANAGEMENT, description: 'Branch Operations Manager', isSystem: true, isOwnership: false, defaultScope: DataScope.BRANCH },
  { code: 'CUSTOMER_SUPPORT_MANAGER', name: 'Customer Support Manager', category: RoleCategory.DEPARTMENT_MANAGEMENT, description: 'Customer Support Manager', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'IT_MANAGER', name: 'IT Manager', category: RoleCategory.DEPARTMENT_MANAGEMENT, description: 'IT Department Manager', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'PROJECT_MANAGER', name: 'Project Manager', category: RoleCategory.DEPARTMENT_MANAGEMENT, description: 'Project Manager', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },

  // Team Leadership
  { code: 'SALES_TEAM_LEADER', name: 'Sales Team Leader', category: RoleCategory.TEAM_LEADERSHIP, description: 'Sales Team Leader', isSystem: true, isOwnership: false, defaultScope: DataScope.TEAM },
  { code: 'MARKETING_TEAM_LEADER', name: 'Marketing Team Leader', category: RoleCategory.TEAM_LEADERSHIP, description: 'Marketing Team Leader', isSystem: true, isOwnership: false, defaultScope: DataScope.TEAM },
  { code: 'HR_TEAM_LEADER', name: 'HR Team Leader', category: RoleCategory.TEAM_LEADERSHIP, description: 'HR Team Leader', isSystem: true, isOwnership: false, defaultScope: DataScope.TEAM },
  { code: 'ACCOUNTS_SUPERVISOR', name: 'Accounts Supervisor', category: RoleCategory.TEAM_LEADERSHIP, description: 'Accounts Supervisor', isSystem: true, isOwnership: false, defaultScope: DataScope.TEAM },
  { code: 'OPERATIONS_SUPERVISOR', name: 'Operations Supervisor', category: RoleCategory.TEAM_LEADERSHIP, description: 'Operations Supervisor', isSystem: true, isOwnership: false, defaultScope: DataScope.TEAM },
  { code: 'BRANCH_SUPERVISOR', name: 'Branch Supervisor', category: RoleCategory.TEAM_LEADERSHIP, description: 'Branch Supervisor', isSystem: true, isOwnership: false, defaultScope: DataScope.BRANCH },
  { code: 'SUPPORT_TEAM_LEADER', name: 'Support Team Leader', category: RoleCategory.TEAM_LEADERSHIP, description: 'Support Team Leader', isSystem: true, isOwnership: false, defaultScope: DataScope.TEAM },

  // Employees
  { code: 'SALES_EXECUTIVE', name: 'Sales Executive', category: RoleCategory.EMPLOYEES, description: 'Sales Executive', isSystem: true, isOwnership: false, defaultScope: DataScope.ASSIGNED },
  { code: 'SALES_REPRESENTATIVE', name: 'Sales Representative', category: RoleCategory.EMPLOYEES, description: 'Sales Representative', isSystem: true, isOwnership: false, defaultScope: DataScope.ASSIGNED },
  { code: 'MARKETING_EXECUTIVE', name: 'Marketing Executive', category: RoleCategory.EMPLOYEES, description: 'Marketing Executive', isSystem: true, isOwnership: false, defaultScope: DataScope.OWN },
  { code: 'DIGITAL_MARKETING_EXECUTIVE', name: 'Digital Marketing Executive', category: RoleCategory.EMPLOYEES, description: 'Digital Marketing Executive', isSystem: true, isOwnership: false, defaultScope: DataScope.OWN },
  { code: 'LEAD_GEN_SPECIALIST', name: 'Lead Generation Specialist', category: RoleCategory.EMPLOYEES, description: 'Lead Generation Specialist', isSystem: true, isOwnership: false, defaultScope: DataScope.ASSIGNED },
  { code: 'HR_EXECUTIVE', name: 'HR Executive', category: RoleCategory.EMPLOYEES, description: 'HR Executive', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'RECRUITMENT_EXECUTIVE', name: 'Recruitment Executive', category: RoleCategory.EMPLOYEES, description: 'Recruitment Executive', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'ACCOUNTANT', name: 'Accountant', category: RoleCategory.EMPLOYEES, description: 'Accountant', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'ACCOUNTS_EXECUTIVE', name: 'Accounts Executive', category: RoleCategory.EMPLOYEES, description: 'Accounts Executive', isSystem: true, isOwnership: false, defaultScope: DataScope.DEPARTMENT },
  { code: 'CUSTOMER_SUPPORT_EXECUTIVE', name: 'Customer Support Executive', category: RoleCategory.EMPLOYEES, description: 'Customer Support Executive', isSystem: true, isOwnership: false, defaultScope: DataScope.ASSIGNED },
  { code: 'DATA_ENTRY_OPERATOR', name: 'Data Entry Operator', category: RoleCategory.EMPLOYEES, description: 'Data Entry Operator', isSystem: true, isOwnership: false, defaultScope: DataScope.OWN },
  { code: 'IT_SUPPORT_EXECUTIVE', name: 'IT Support Executive', category: RoleCategory.EMPLOYEES, description: 'IT Support Executive', isSystem: true, isOwnership: false, defaultScope: DataScope.BRANCH },
  { code: 'SOFTWARE_DEVELOPER', name: 'Software Developer', category: RoleCategory.EMPLOYEES, description: 'Software Developer', isSystem: true, isOwnership: false, defaultScope: DataScope.TEAM },
  { code: 'UI_UX_DESIGNER', name: 'UI/UX Designer', category: RoleCategory.EMPLOYEES, description: 'UI/UX Designer', isSystem: true, isOwnership: false, defaultScope: DataScope.TEAM },
  { code: 'OFFICE_ASSISTANT', name: 'Office Assistant', category: RoleCategory.EMPLOYEES, description: 'Office Assistant', isSystem: true, isOwnership: false, defaultScope: DataScope.OWN },
  { code: 'RECEPTIONIST', name: 'Receptionist', category: RoleCategory.EMPLOYEES, description: 'Receptionist', isSystem: true, isOwnership: false, defaultScope: DataScope.BRANCH },
  { code: 'EMPLOYEE', name: 'General Employee', category: RoleCategory.EMPLOYEES, description: 'General Employee', isSystem: true, isOwnership: false, defaultScope: DataScope.OWN },
  { code: 'INTERN_TRAINEE', name: 'Intern / Trainee', category: RoleCategory.EMPLOYEES, description: 'Intern / Trainee', isSystem: true, isOwnership: false, defaultScope: DataScope.OWN },
];

export const ALL_PERMISSION_ACTIONS = Object.values(PermissionAction);
export const ALL_DATA_SCOPES = Object.values(DataScope);

/**
 * Canonical RBAC resource alias table shared between Backend (RbacGuard / resolveResourceScope)
 * and Frontend (usePermissions). Ensures seeded/legacy module keys (e.g. `finance`, `commission`,
 * `employees`, `crm`) interoperate cleanly with granular controller keys (`invoices`, `accounting`,
 * `commissions`, `travel_ops`, `onboarding`).
 *
 * Security invariant: Ownership-protected resources (`ownership`, `system_config`,
 * `roles_permissions`, `users`, `documents`, `reports`, `audit`) are NEVER aliased.
 */
export const RBAC_RESOURCE_ALIASES: Record<string, readonly string[]> = {
  invoices: ['invoices', 'finance', 'accounts'],
  accounting: ['accounting', 'finance', 'accounts'],
  income_expenses: ['income_expenses', 'finance', 'accounts', 'accounting'],
  commissions: ['commissions', 'commission', 'finance'],
  commission: ['commission', 'commissions', 'finance'],
  payroll: ['payroll', 'salary', 'finance'],
  salary: ['salary', 'payroll', 'finance'],
  travel_ops: ['travel_ops', 'crm', 'sales', 'customers'],
  crm: ['crm', 'customers', 'leads'],
  customers: ['customers', 'crm'],
  leads: ['leads', 'crm'],
  employees: ['employees', 'onboarding', 'hr'],
  onboarding: ['onboarding', 'employees', 'hr'],
  organization: ['organization', 'branches', 'departments'],
  branches: ['branches', 'organization'],
  departments: ['departments', 'organization'],
  support: ['support'],
  workflows: ['workflows'],
  settings: ['settings', 'system_config'],
};

export function expandResourceAliases(resource: string): readonly string[] {
  return RBAC_RESOURCE_ALIASES[resource] ?? [resource];
}
