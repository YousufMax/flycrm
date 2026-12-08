import { DataScope, PermissionAction, UserCategory } from '@fly-foreign/shared';

export interface EffectivePermission {
  resource: string;
  action: PermissionAction;
  scope: DataScope;
  companyId?: string | null;
  branchId?: string | null;
  departmentId?: string | null;
}

export interface AuthenticatedUser {
  userId: string;
  tenantId: string;
  username: string;
  email: string;
  category: UserCategory;
  sessionId: string;
  isOwnership?: boolean;
  sensitiveFieldsVisible?: boolean;
  roleCodes?: string[];
  permissions: EffectivePermission[];
}
