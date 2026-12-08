import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  AccessRequestStatus,
  DataScope,
  PermissionAction,
  RoleCategory,
  UserCategory,
} from '@fly-foreign/shared';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RbacManagementService } from './rbac-management.service';

describe('RbacManagementService Security & Ownership Controls', () => {
  const txMock = {
    rolePermission: { deleteMany: jest.fn(), createMany: jest.fn() },
    role: { update: jest.fn() },
    userRoleAssignment: { create: jest.fn(), update: jest.fn() },
    roleAssignmentHistory: { create: jest.fn() },
    user: { update: jest.fn() },
    userSession: { updateMany: jest.fn() },
  };

  const mockPrisma = {
    role: {
      findFirst: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    user: {
      findFirst: jest.fn(),
    },
    userRoleAssignment: {
      findFirst: jest.fn(),
      count: jest.fn(),
    },
    accessRequest: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(async (arg: unknown) => {
      if (typeof arg === 'function') return arg(txMock);
      return Promise.all(arg as Promise<unknown>[]);
    }),
  } as unknown as PrismaService;

  const mockAudit = { log: jest.fn() } as unknown as AuditService;
  let service: RbacManagementService;

  const superAdminActor: AuthenticatedUser = {
    userId: 'sa-1',
    tenantId: 't1',
    username: 'superadmin',
    email: 'sa@flyforeign.local',
    category: UserCategory.SUPER_ADMIN,
    sessionId: 's1',
    isOwnership: false,
    permissions: [],
  };

  const ownerActor: AuthenticatedUser = {
    ...superAdminActor,
    userId: 'owner-1',
    isOwnership: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new RbacManagementService(mockPrisma, mockAudit);
  });

  it('prevents Super Admin from creating Ownership roles (privilege escalation prevention)', async () => {
    await expect(
      service.createRole('t1', superAdminActor, {
        code: 'SHADOW_OWNER',
        name: 'Shadow Owner',
        category: RoleCategory.OWNERSHIP,
        isOwnership: true,
        permissions: [],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows Owner to create custom role with granular permissions', async () => {
    (mockPrisma.role.findFirst as jest.Mock).mockResolvedValue(null);
    (mockPrisma.role.create as jest.Mock).mockResolvedValue({
      id: 'r-custom',
      code: 'VISA_AUDITOR',
      name: 'Visa Auditor',
      permissions: [{ resource: 'documents', action: PermissionAction.VIEW, scope: DataScope.BRANCH }],
    });

    const role = await service.createRole('t1', ownerActor, {
      code: 'VISA_AUDITOR',
      name: 'Visa Auditor',
      category: RoleCategory.CUSTOM,
      permissions: [{ resource: 'documents', action: PermissionAction.VIEW, scope: DataScope.BRANCH }],
    });
    expect(role.code).toBe('VISA_AUDITOR');
    expect(mockAudit.log).toHaveBeenCalled();
  });

  it('prevents deleting system-critical roles or roles currently in use', async () => {
    (mockPrisma.role.findFirst as jest.Mock).mockResolvedValue({
      id: 'r-sys',
      name: 'Super Admin',
      isSystem: true,
      isOwnership: false,
      isEmergencyRecovery: false,
      _count: { userAssignments: 0 },
    });
    await expect(service.deleteRole('t1', ownerActor, 'r-sys')).rejects.toThrow(BadRequestException);

    (mockPrisma.role.findFirst as jest.Mock).mockResolvedValue({
      id: 'r-used',
      name: 'Custom Used',
      isSystem: false,
      isOwnership: false,
      isEmergencyRecovery: false,
      _count: { userAssignments: 2 },
    });
    await expect(service.deleteRole('t1', ownerActor, 'r-used')).rejects.toThrow(BadRequestException);
  });

  it('prevents Super Admin from assigning Ownership role & rejects expired temporary access', async () => {
    (mockPrisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'u-target' });
    (mockPrisma.role.findFirst as jest.Mock).mockResolvedValue({
      id: 'r-owner',
      code: 'OWNER',
      isOwnership: true,
      isEmergencyRecovery: false,
    });

    await expect(
      service.assignRoleToUser('t1', superAdminActor, {
        userId: 'u-target',
        roleId: 'r-owner',
      }),
    ).rejects.toThrow(ForbiddenException);

    (mockPrisma.role.findFirst as jest.Mock).mockResolvedValue({
      id: 'r-emp',
      code: 'EMPLOYEE',
      isOwnership: false,
      isEmergencyRecovery: false,
    });
    await expect(
      service.assignRoleToUser('t1', ownerActor, {
        userId: 'u-target',
        roleId: 'r-emp',
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents revoking the last active Owner assignment', async () => {
    (mockPrisma.userRoleAssignment.findFirst as jest.Mock).mockResolvedValue({
      id: 'assign-1',
      userId: 'owner-1',
      roleId: 'r-owner',
      role: { code: 'OWNER', isOwnership: true, isEmergencyRecovery: false },
      user: { tenantId: 't1' },
    });
    (mockPrisma.userRoleAssignment.count as jest.Mock).mockResolvedValue(0);

    await expect(
      service.revokeRoleAssignment('t1', ownerActor, 'assign-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('requires Ownership approval for high-risk access requests', async () => {
    (mockPrisma.accessRequest.findFirst as jest.Mock).mockResolvedValue({
      id: 'req-1',
      tenantId: 't1',
      status: AccessRequestStatus.PENDING,
      requiresOwnershipApproval: true,
    });

    await expect(
      service.reviewAccessRequest('t1', superAdminActor, 'req-1', AccessRequestStatus.APPROVED),
    ).rejects.toThrow(ForbiddenException);
  });
});
