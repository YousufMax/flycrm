import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ALL_DATA_SCOPES,
  ALL_PERMISSION_ACTIONS,
  DataScope,
  DEFAULT_ROLES,
  PermissionAction,
  RBAC_MODULES,
  RoleCategory,
  UserCategory,
} from '@fly-foreign/shared';
import { RbacGuard } from './rbac.guard';

function createMockContext(
  user: unknown,
  params: Record<string, string> = {},
  query: Record<string, string> = {},
  body: Record<string, unknown> = {},
): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user, params, query, body }),
    }),
  } as unknown as ExecutionContext;
}

describe('Enterprise RbacGuard Security Suite', () => {
  let reflector: Reflector;
  let guard: RbacGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RbacGuard(reflector);
  });

  it('includes all 6 default role categories, 48+ roles, 12 actions, 8 scopes, and 26+ modules', () => {
    expect(DEFAULT_ROLES.length).toBeGreaterThanOrEqual(48);
    expect(ALL_PERMISSION_ACTIONS).toHaveLength(12);
    expect(ALL_DATA_SCOPES).toHaveLength(8);
    expect(RBAC_MODULES.length).toBeGreaterThanOrEqual(26);
    expect(new Set(DEFAULT_ROLES.map((r) => r.category)).size).toBe(6);
    expect(DEFAULT_ROLES.some((r) => r.category === RoleCategory.OWNERSHIP)).toBe(true);
  });

  it('allows access when no permission metadata is set', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    expect(guard.canActivate(createMockContext(undefined))).toBe(true);
  });

  it('denies unauthenticated requests when permission metadata is set (deny-by-default)', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue({
      resource: 'crm',
      action: PermissionAction.VIEW,
    });
    expect(() => guard.canActivate(createMockContext(undefined))).toThrow(ForbiddenException);
  });

  it('enforces granular actions independently: VIEW does not grant EXPORT, DOWNLOAD, EDIT, or DELETE', () => {
    const user = {
      userId: 'u-viewer',
      tenantId: 't1',
      category: UserCategory.EMPLOYEE,
      permissions: [
        { resource: 'reports', action: PermissionAction.VIEW, scope: DataScope.GLOBAL },
      ],
    };

    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue({
      resource: 'reports',
      action: PermissionAction.VIEW,
    });
    expect(guard.canActivate(createMockContext(user))).toBe(true);

    for (const blocked of [
      PermissionAction.EXPORT,
      PermissionAction.DOWNLOAD,
      PermissionAction.EDIT,
      PermissionAction.DELETE,
      PermissionAction.PRINT,
      PermissionAction.CONFIGURE,
    ]) {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue({
        resource: 'reports',
        action: blocked,
      });
      expect(() => guard.canActivate(createMockContext(user))).toThrow(ForbiddenException);
    }
  });

  it.each(ALL_PERMISSION_ACTIONS)('evaluates granular PermissionAction %s independently', (action) => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue({
      resource: 'documents',
      action,
    });
    const allowedUser = {
      userId: 'u1',
      tenantId: 't1',
      category: UserCategory.EMPLOYEE,
      permissions: [{ resource: 'documents', action, scope: DataScope.GLOBAL }],
    };
    const deniedUser = {
      userId: 'u1',
      tenantId: 't1',
      category: UserCategory.EMPLOYEE,
      permissions: [],
    };
    expect(guard.canActivate(createMockContext(allowedUser))).toBe(true);
    expect(() => guard.canActivate(createMockContext(deniedUser))).toThrow(ForbiddenException);
  });

  it('resolves canonical resource aliases (finance->invoices, commission->commissions, crm->travel_ops) without aliasing ownership resources', () => {
    const accountant = {
      userId: 'u-acc',
      tenantId: 't1',
      category: UserCategory.EMPLOYEE,
      permissions: [
        { resource: 'finance', action: PermissionAction.VIEW, scope: DataScope.GLOBAL },
        { resource: 'commission', action: PermissionAction.VIEW, scope: DataScope.GLOBAL },
        { resource: 'crm', action: PermissionAction.VIEW, scope: DataScope.GLOBAL },
      ],
    };

    for (const resource of ['invoices', 'accounting', 'commissions', 'travel_ops']) {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue({
        resource,
        action: PermissionAction.VIEW,
      });
      expect(guard.canActivate(createMockContext(accountant))).toBe(true);
    }

    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue({
      resource: 'system_config',
      action: PermissionAction.VIEW,
    });
    expect(() => guard.canActivate(createMockContext(accountant))).toThrow(ForbiddenException);
  });

  it('blocks cross-branch access when scope is BRANCH', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue({
      resource: 'onboarding',
      action: PermissionAction.VIEW,
    });

    const ctx = createMockContext(
      {
        userId: 'u2',
        tenantId: 't1',
        category: UserCategory.BRANCH_MANAGER,
        permissions: [
          {
            resource: 'onboarding',
            action: PermissionAction.VIEW,
            scope: DataScope.BRANCH,
            companyId: 'c1',
            branchId: 'b1',
          },
        ],
      },
      { branchId: 'b2' },
    );

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('blocks cross-department access when scope is DEPARTMENT', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue({
      resource: 'employees',
      action: PermissionAction.VIEW,
    });

    const user = {
      userId: 'u-dept',
      tenantId: 't1',
      category: UserCategory.HR_ADMIN,
      permissions: [
        {
          resource: 'employees',
          action: PermissionAction.VIEW,
          scope: DataScope.DEPARTMENT,
          companyId: 'c1',
          branchId: 'b1',
          departmentId: 'dept-hr',
        },
      ],
    };

    expect(
      guard.canActivate(createMockContext(user, { departmentId: 'dept-hr' })),
    ).toBe(true);
    expect(() =>
      guard.canActivate(createMockContext(user, { departmentId: 'dept-fin' })),
    ).toThrow(ForbiddenException);
  });

  it('enforces OWN/ASSIGNED/TEAM scope against target userId', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue({
      resource: 'salary',
      action: PermissionAction.VIEW,
    });
    for (const scope of [DataScope.OWN, DataScope.ASSIGNED, DataScope.TEAM]) {
      const user = {
        userId: 'u-own',
        tenantId: 't1',
        category: UserCategory.EMPLOYEE,
        permissions: [{ resource: 'salary', action: PermissionAction.VIEW, scope }],
      };
      expect(guard.canActivate(createMockContext(user, { userId: 'u-own' }))).toBe(true);
      expect(() =>
        guard.canActivate(createMockContext(user, { userId: 'u-other' })),
      ).toThrow(ForbiddenException);
    }
  });

  it('resolves multiple-role permissions (union of active grants)', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue({
      resource: 'leads',
      action: PermissionAction.EXPORT,
    });
    const multiRoleUser = {
      userId: 'u-multi',
      tenantId: 't1',
      category: UserCategory.EMPLOYEE,
      permissions: [
        { resource: 'leads', action: PermissionAction.VIEW, scope: DataScope.OWN },
        { resource: 'leads', action: PermissionAction.EXPORT, scope: DataScope.ALL_BRANCHES },
      ],
    };
    expect(guard.canActivate(createMockContext(multiRoleUser, { branchId: 'any-branch' }))).toBe(true);
  });

  it('prevents Super Admin from bypassing ownership-protected resources without Ownership authority', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue({
      resource: 'ownership',
      action: PermissionAction.CONFIGURE,
    });

    const superAdmin = {
      userId: 'sa-1',
      tenantId: 't1',
      category: UserCategory.SUPER_ADMIN,
      isOwnership: false,
      permissions: [],
    };
    const owner = {
      userId: 'owner-1',
      tenantId: 't1',
      category: UserCategory.SUPER_ADMIN,
      isOwnership: true,
      permissions: [],
    };

    expect(() => guard.canActivate(createMockContext(superAdmin))).toThrow(ForbiddenException);
    expect(guard.canActivate(createMockContext(owner))).toBe(true);
  });
});
