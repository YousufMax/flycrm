import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccessRequestStatus,
  ALL_DATA_SCOPES,
  ALL_PERMISSION_ACTIONS,
  DataScope,
  getSupportedActionsForResource,
  PermissionAction,
  RBAC_MODULES,
  RoleCategory,
} from '@fly-foreign/shared';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { removeUnpaidPayrollItemsForEmployee } from '../finance/payroll.util';
import {
  addContractMonths,
  isContractExpiredNow,
} from '../employees/contract-expiry.util';
import { PrismaService } from '../prisma/prisma.service';

const OWNERSHIP_PROTECTED_RESOURCES = new Set(['ownership', 'system_config']);

export const RESTRICTED_PUBLIC_ROLE_CODES = new Set([
  'OWNER',
  'FOUNDER',
  'CO_FOUNDER',
  'SHAREHOLDER',
  'SUPER_ADMIN',
  'CEO',
  'CFO',
  'CHRO',
  'CMO',
  'COO',
  'CTO',
  'MANAGING_DIRECTOR',
  'EMERGENCY_RECOVERY_ADMIN',
  'SECURITY_ADMIN',
  'SYSTEM_ADMIN',
]);

const PRIVILEGED_ADMIN_CATEGORIES = new Set<string>([
  RoleCategory.OWNERSHIP,
  RoleCategory.EXECUTIVE_MANAGEMENT,
  RoleCategory.SYSTEM_ADMINISTRATION,
]);

@Injectable()
export class RbacManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private isSuperAdminOrOwner(actor: AuthenticatedUser): boolean {
    return (
      Boolean(actor.isOwnership) ||
      actor.category === 'SUPER_ADMIN' ||
      Boolean(actor.roleCodes?.includes('SUPER_ADMIN'))
    );
  }

  private filterSupportedPermissions<
    T extends { resource: string; action: PermissionAction },
  >(perms: T[]): T[] {
    return perms.filter((p) => {
      const supported = getSupportedActionsForResource(p.resource);
      return supported.includes(p.action);
    });
  }

  getCatalog() {
    return {
      modules: RBAC_MODULES,
      actions: ALL_PERMISSION_ACTIONS,
      scopes: ALL_DATA_SCOPES,
      categories: Object.values(RoleCategory),
    };
  }

  async getMyPermissions(user: AuthenticatedUser) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { tenantId: user.tenantId, userId: user.userId },
      select: { id: true, fullName: true },
    });
    const photo = emp
      ? await this.prisma.documentRecord.findFirst({
          where: {
            tenantId: user.tenantId,
            ownerType: 'EMPLOYEE',
            ownerId: emp.id,
            documentType: { in: ['PERSONAL_PHOTO', 'PROFILE_PHOTO', 'PHOTO'] },
            isTrashed: false,
          },
          orderBy: { createdAt: 'desc' },
          select: { id: true },
        })
      : null;

    return {
      userId: user.userId,
      username: user.username,
      fullName: emp?.fullName ?? null,
      avatarDocId: photo?.id ?? null,
      email: user.email,
      category: user.category,
      isOwnership: Boolean(user.isOwnership),
      sensitiveFieldsVisible: Boolean(user.sensitiveFieldsVisible || user.isOwnership),
      roleCodes: user.roleCodes ?? [],
      permissions: user.permissions ?? [],
    };
  }

  async listPublicRoles() {
    const firstTenant = await this.prisma.tenant.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!firstTenant) return [];

    return this.prisma.role.findMany({
      where: {
        tenantId: firstTenant.id,
        isActive: true,
        isOwnership: false,
        isEmergencyRecovery: false,
        code: { notIn: Array.from(RESTRICTED_PUBLIC_ROLE_CODES) },
        category: {
          notIn: [
            RoleCategory.OWNERSHIP,
            RoleCategory.EXECUTIVE_MANAGEMENT,
            RoleCategory.SYSTEM_ADMINISTRATION,
          ],
        },
      },
      select: {
        id: true,
        code: true,
        name: true,
        category: true,
      },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
  }

  async listRoles(tenantId: string, search?: string, category?: string) {
    return this.prisma.role.findMany({
      where: {
        tenantId,
        ...(category ? { category } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { code: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        permissions: { orderBy: [{ resource: 'asc' }, { action: 'asc' }] },
        _count: {
          select: {
            userAssignments: { where: { isActive: true } },
          },
        },
      },
      orderBy: [{ isOwnership: 'desc' }, { isSystem: 'desc' }, { name: 'asc' }],
    });
  }

  async createRole(
    tenantId: string,
    actor: AuthenticatedUser,
    data: {
      code: string;
      name: string;
      category: RoleCategory;
      description?: string;
      isOwnership?: boolean;
      sensitiveFieldsVisible?: boolean;
      permissions: Array<{
        resource: string;
        action: PermissionAction;
        scope: DataScope;
        isEnabled?: boolean;
      }>;
    },
  ) {
    const requestsWildcard = data.permissions.some(
      (p) => String(p.resource || '').trim() === '*',
    );
    const requestsOwnership =
      Boolean(data.isOwnership) ||
      data.category === RoleCategory.OWNERSHIP ||
      requestsWildcard ||
      data.permissions.some((p) => OWNERSHIP_PROTECTED_RESOURCES.has(p.resource));

    if (requestsOwnership && !actor.isOwnership) {
      throw new ForbiddenException(
        'Only authorized Ownership-level users can create ownership roles or grant protected administrative privileges.',
      );
    }

    const requestsPrivilegedTier =
      PRIVILEGED_ADMIN_CATEGORIES.has(data.category) ||
      data.permissions.some((p) => p.resource === 'roles_permissions');
    if (requestsPrivilegedTier && !this.isSuperAdminOrOwner(actor)) {
      throw new ForbiddenException(
        'Only Ownership or Super Admin can create Executive, System Administration, or RBAC-privileged roles.',
      );
    }

    const sanitizedPermissions = this.filterSupportedPermissions(data.permissions);

    const code = data.code.trim().toUpperCase().replace(/\s+/g, '_');
    const existing = await this.prisma.role.findFirst({
      where: { tenantId, code },
    });
    if (existing) {
      throw new ConflictException(`Role with code "${code}" already exists.`);
    }

    const role = await this.prisma.role.create({
      data: {
        tenantId,
        code,
        name: data.name.trim(),
        category: data.category,
        description: data.description,
        isSystem: false,
        isActive: true,
        isOwnership: Boolean(data.isOwnership),
        sensitiveFieldsVisible: Boolean(data.sensitiveFieldsVisible),
        permissions: {
          create: sanitizedPermissions.map((p) => ({
            resource: p.resource,
            action: p.action,
            scope: p.scope,
            isEnabled: p.isEnabled ?? true,
          })),
        },
      },
      include: { permissions: true, _count: { select: { userAssignments: true } } },
    });

    await this.auditService.log({
      tenantId,
      actorId: actor.userId,
      action: 'ROLE_CREATED',
      entityType: 'Role',
      entityId: role.id,
      afterJson: { code: role.code, name: role.name, permissionsCount: role.permissions.length },
    });
    return role;
  }

  async updateRole(
    tenantId: string,
    actor: AuthenticatedUser,
    roleId: string,
    data: {
      name?: string;
      category?: RoleCategory;
      description?: string;
      isActive?: boolean;
      sensitiveFieldsVisible?: boolean;
      permissions?: Array<{
        resource: string;
        action: PermissionAction;
        scope: DataScope;
        isEnabled?: boolean;
      }>;
    },
  ) {
    const role = await this.prisma.role.findFirst({
      where: { id: roleId, tenantId },
      include: { permissions: true },
    });
    if (!role) throw new NotFoundException('Role not found');

    const touchesOwnership =
      role.isOwnership ||
      role.isEmergencyRecovery ||
      data.category === RoleCategory.OWNERSHIP ||
      Boolean(
        data.permissions?.some(
          (p) =>
            OWNERSHIP_PROTECTED_RESOURCES.has(p.resource) ||
            String(p.resource || '').trim() === '*',
        ),
      );

    if (touchesOwnership && !actor.isOwnership) {
      throw new ForbiddenException(
        'Only Ownership-level users can modify ownership or emergency recovery roles.',
      );
    }

    const touchesPrivilegedTier =
      role.code === 'SUPER_ADMIN' ||
      PRIVILEGED_ADMIN_CATEGORIES.has(role.category) ||
      (data.category !== undefined && PRIVILEGED_ADMIN_CATEGORIES.has(data.category)) ||
      Boolean(data.permissions?.some((p) => p.resource === 'roles_permissions'));

    if (touchesPrivilegedTier && !this.isSuperAdminOrOwner(actor)) {
      throw new ForbiddenException(
        'Privilege escalation blocked: only Ownership or Super Admin can modify Super Admin, Executive, System Administration, or RBAC-privileged roles.',
      );
    }
    if (
      !actor.isOwnership &&
      !this.isSuperAdminOrOwner(actor) &&
      actor.roleCodes?.includes(role.code)
    ) {
      throw new ForbiddenException(
        'Privilege escalation blocked: you cannot modify permissions of your own assigned role.',
      );
    }

    if (data.isActive === false && (role.isOwnership || role.isEmergencyRecovery || role.code === 'SUPER_ADMIN')) {
      throw new BadRequestException(
        'System-critical Ownership, Super Admin, and Emergency Recovery roles cannot be deactivated.',
      );
    }

    const sanitizedPermissions = data.permissions
      ? this.filterSupportedPermissions(data.permissions)
      : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      if (sanitizedPermissions) {
        await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
        if (sanitizedPermissions.length > 0) {
          await tx.rolePermission.createMany({
            data: sanitizedPermissions.map((p) => ({
              roleId: role.id,
              resource: p.resource,
              action: p.action,
              scope: p.scope,
              isEnabled: p.isEnabled ?? true,
            })),
          });
        }
      }
      return tx.role.update({
        where: { id: role.id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.category !== undefined ? { category: data.category } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          ...(data.sensitiveFieldsVisible !== undefined
            ? { sensitiveFieldsVisible: data.sensitiveFieldsVisible }
            : {}),
        },
        include: { permissions: true, _count: { select: { userAssignments: true } } },
      });
    });

    await this.auditService.log({
      tenantId,
      actorId: actor.userId,
      action: 'ROLE_UPDATED',
      entityType: 'Role',
      entityId: role.id,
      beforeJson: { name: role.name, isActive: role.isActive, perms: role.permissions.length },
      afterJson: { name: updated.name, isActive: updated.isActive, perms: updated.permissions.length },
    });
    return updated;
  }

  async cloneRole(
    tenantId: string,
    actor: AuthenticatedUser,
    sourceRoleId: string,
    newName: string,
    newCode: string,
  ) {
    const source = await this.prisma.role.findFirst({
      where: { id: sourceRoleId, tenantId },
      include: { permissions: true },
    });
    if (!source) throw new NotFoundException('Source role not found');
    if ((source.isOwnership || source.isEmergencyRecovery) && !actor.isOwnership) {
      throw new ForbiddenException(
        'Only Ownership-level users can clone ownership or emergency recovery roles.',
      );
    }

    return this.createRole(tenantId, actor, {
      code: newCode,
      name: newName,
      category: RoleCategory.CUSTOM,
      description: `Cloned from ${source.name}`,
      isOwnership: false,
      sensitiveFieldsVisible: source.sensitiveFieldsVisible,
      permissions: source.permissions
        .filter((p) => !OWNERSHIP_PROTECTED_RESOURCES.has(p.resource) || actor.isOwnership)
        .map((p) => ({
          resource: p.resource,
          action: p.action as PermissionAction,
          scope: p.scope as DataScope,
          isEnabled: p.isEnabled,
        })),
    });
  }

  async deleteRole(tenantId: string, actor: AuthenticatedUser, roleId: string) {
    const role = await this.prisma.role.findFirst({
      where: { id: roleId, tenantId },
      include: { _count: { select: { userAssignments: { where: { isActive: true } } } } },
    });
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem || role.isOwnership || role.isEmergencyRecovery) {
      throw new BadRequestException('System-critical roles cannot be deleted.');
    }
    if (role._count.userAssignments > 0) {
      throw new BadRequestException(
        `Cannot delete role "${role.name}" while it is assigned to ${role._count.userAssignments} active user(s).`,
      );
    }

    await this.prisma.role.delete({ where: { id: role.id } });
    await this.auditService.log({
      tenantId,
      actorId: actor.userId,
      action: 'ROLE_DELETED',
      entityType: 'Role',
      entityId: role.id,
      beforeJson: { code: role.code, name: role.name },
    });
    return { deleted: true };
  }

  async listCustomPermissions(tenantId: string) {
    return this.prisma.customPermission.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createCustomPermission(
    tenantId: string,
    actor: AuthenticatedUser,
    data: {
      code: string;
      resource: string;
      action: PermissionAction;
      description?: string;
      isSensitive?: boolean;
    },
  ) {
    if (OWNERSHIP_PROTECTED_RESOURCES.has(data.resource) && !actor.isOwnership) {
      throw new ForbiddenException(
        'Only Ownership-level users can create protected administrative permissions.',
      );
    }

    const code = data.code.trim().toUpperCase().replace(/\s+/g, '_');
    const created = await this.prisma.customPermission.create({
      data: {
        tenantId,
        code,
        resource: data.resource.trim().toLowerCase(),
        action: data.action,
        description: data.description,
        isSensitive: Boolean(data.isSensitive),
        createdById: actor.userId,
      },
    });
    await this.auditService.log({
      tenantId,
      actorId: actor.userId,
      action: 'CUSTOM_PERMISSION_CREATED',
      entityType: 'CustomPermission',
      entityId: created.id,
      afterJson: created,
    });
    return created;
  }

  async listUsersWithRoles(tenantId: string) {
    const now = new Date();
    return this.prisma.user.findMany({
      where: { tenantId, deletedAt: null },
      select: {
        id: true,
        username: true,
        email: true,
        category: true,
        isActive: true,
        lastLoginAt: true,
        roleAssignments: {
          where: {
            isActive: true,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          include: { role: { select: { id: true, code: true, name: true, isOwnership: true } } },
        },
        sessions: {
          where: { revokedAt: null, expiresAt: { gt: now } },
          select: { id: true, deviceName: true, ipAddress: true, lastActiveAt: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async assignRoleToUser(
    tenantId: string,
    actor: AuthenticatedUser,
    data: {
      userId: string;
      roleId: string;
      companyId?: string | null;
      branchId?: string | null;
      departmentId?: string | null;
      expiresAt?: string | null;
      reason?: string;
    },
  ) {
    const [targetUser, role] = await Promise.all([
      this.prisma.user.findFirst({ where: { id: data.userId, tenantId, deletedAt: null } }),
      this.prisma.role.findFirst({ where: { id: data.roleId, tenantId, isActive: true } }),
    ]);
    if (!targetUser) throw new NotFoundException('Target user not found');
    if (!role) throw new NotFoundException('Active role not found');

    if ((role.isOwnership || role.isEmergencyRecovery) && !actor.isOwnership) {
      throw new ForbiddenException(
        'Privilege escalation blocked: only Ownership-level users can assign Ownership or Emergency Recovery roles.',
      );
    }
    if (targetUser.id === actor.userId && !actor.isOwnership) {
      throw new ForbiddenException(
        'Privilege escalation blocked: you cannot assign roles to your own account.',
      );
    }
    if (
      (role.code === 'SUPER_ADMIN' || PRIVILEGED_ADMIN_CATEGORIES.has(role.category)) &&
      !this.isSuperAdminOrOwner(actor)
    ) {
      throw new ForbiddenException(
        'Privilege escalation blocked: only Ownership or Super Admin can assign Executive or System Administration roles.',
      );
    }
    if (
      role.code === 'SUPER_ADMIN' &&
      !actor.isOwnership &&
      (targetUser.id === actor.userId || actor.category !== 'SUPER_ADMIN')
    ) {
      throw new ForbiddenException(
        'Privilege escalation blocked: cannot self-assign or escalate to Super Admin.',
      );
    }

    // Bind default branch from target user's EmployeeProfile when omitted so branch-scoped roles stay strictly bounded
    let resolvedBranchId = data.branchId ?? null;
    let resolvedCompanyId = data.companyId ?? null;
    if (!resolvedBranchId && this.prisma.employeeProfile?.findFirst) {
      const targetEmp = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: targetUser.id },
        select: { branchId: true, companyId: true },
      });
      if (targetEmp) {
        resolvedBranchId = targetEmp.branchId;
        resolvedCompanyId = resolvedCompanyId ?? targetEmp.companyId;
      }
    }

    const expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
    if (expiresAt && expiresAt <= new Date()) {
      throw new BadRequestException('Temporary access expiration must be in the future.');
    }

    const existingActive = await this.prisma.userRoleAssignment.findFirst({
      where: {
        userId: targetUser.id,
        roleId: role.id,
        companyId: resolvedCompanyId,
        branchId: resolvedBranchId,
        isActive: true,
      },
    });
    if (existingActive) {
      throw new ConflictException(
        `Role "${role.name}" is already actively assigned to this user for the selected scope.`,
      );
    }

    const assignment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.userRoleAssignment.create({
        data: {
          userId: targetUser.id,
          roleId: role.id,
          companyId: resolvedCompanyId,
          branchId: resolvedBranchId,
          departmentId: data.departmentId ?? null,
          isActive: true,
          expiresAt,
          assignedById: actor.userId,
          reason: data.reason,
        },
        include: { role: true },
      });
      await tx.roleAssignmentHistory.create({
        data: {
          tenantId,
          userId: targetUser.id,
          roleId: role.id,
          action: 'ASSIGNED',
          companyId: resolvedCompanyId,
          branchId: resolvedBranchId,
          departmentId: data.departmentId ?? null,
          expiresAt,
          performedById: actor.userId,
          reason: data.reason,
        },
      });
      return created;
    });

    await this.auditService.log({
      tenantId,
      actorId: actor.userId,
      action: 'ROLE_ASSIGNED',
      entityType: 'UserRoleAssignment',
      entityId: assignment.id,
      afterJson: {
        targetUserId: targetUser.id,
        roleCode: role.code,
        expiresAt,
        reason: data.reason,
      },
    });
    return assignment;
  }

  async revokeRoleAssignment(
    tenantId: string,
    actor: AuthenticatedUser,
    assignmentId: string,
    reason?: string,
  ) {
    const existing = await this.prisma.userRoleAssignment.findFirst({
      where: { id: assignmentId, isActive: true },
      include: { role: true, user: true },
    });
    if (!existing || existing.user.tenantId !== tenantId) {
      throw new NotFoundException('Active role assignment not found');
    }

    if ((existing.role.isOwnership || existing.role.isEmergencyRecovery) && !actor.isOwnership) {
      throw new ForbiddenException(
        'Only Ownership-level users can revoke Ownership or Emergency Recovery roles.',
      );
    }
    if (
      (existing.role.code === 'SUPER_ADMIN' || PRIVILEGED_ADMIN_CATEGORIES.has(existing.role.category)) &&
      !this.isSuperAdminOrOwner(actor)
    ) {
      throw new ForbiddenException(
        'Only Ownership or Super Admin can revoke Super Admin, Executive, or System Administration roles.',
      );
    }

    if (existing.role.isOwnership) {
      const remainingOwners = await this.prisma.userRoleAssignment.count({
        where: {
          isActive: true,
          id: { not: existing.id },
          role: { tenantId, isOwnership: true, isActive: true },
          user: { isActive: true, deletedAt: null },
        },
      });
      if (remainingOwners === 0) {
        throw new BadRequestException(
          'Cannot revoke the last active Owner assignment in the organization.',
        );
      }
    }

    await this.prisma.$transaction([
      this.prisma.userRoleAssignment.update({
        where: { id: existing.id },
        data: { isActive: false },
      }),
      this.prisma.roleAssignmentHistory.create({
        data: {
          tenantId,
          userId: existing.userId,
          roleId: existing.roleId,
          action: 'REVOKED',
          companyId: existing.companyId,
          branchId: existing.branchId,
          departmentId: existing.departmentId,
          performedById: actor.userId,
          reason,
        },
      }),
    ]);

    await this.auditService.log({
      tenantId,
      actorId: actor.userId,
      action: 'ROLE_REVOKED',
      entityType: 'UserRoleAssignment',
      entityId: existing.id,
      beforeJson: { userId: existing.userId, roleCode: existing.role.code },
      afterJson: { reason },
    });
    return { revoked: true };
  }

  async listAssignmentHistory(tenantId: string) {
    return this.prisma.roleAssignmentHistory.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async setUserActiveStatus(
    tenantId: string,
    actor: AuthenticatedUser,
    targetUserId: string,
    isActive: boolean,
  ) {
    const target = await this.prisma.user.findFirst({
      where: { id: targetUserId, tenantId, deletedAt: null },
      include: {
        roleAssignments: {
          where: { isActive: true },
          include: { role: true },
        },
      },
    });
    if (!target) throw new NotFoundException('User not found');

    const targetIsOwner = target.roleAssignments.some((a) => a.role.isOwnership);
    const targetIsSuperAdmin =
      target.category === 'SUPER_ADMIN' ||
      target.roleAssignments.some((a) => a.role.code === 'SUPER_ADMIN');
    if (!isActive && target.id === actor.userId) {
      throw new ForbiddenException('You cannot suspend your own account.');
    }
    if (targetIsSuperAdmin && !this.isSuperAdminOrOwner(actor)) {
      throw new ForbiddenException(
        'Only Ownership or Super Admin can suspend or reactivate a Super Admin account.',
      );
    }
    if (!isActive && targetIsOwner) {
      if (!actor.isOwnership) {
        throw new ForbiddenException('Only Ownership-level users can suspend an Owner account.');
      }
      const otherActiveOwners = await this.prisma.userRoleAssignment.count({
        where: {
          isActive: true,
          userId: { not: target.id },
          role: { tenantId, isOwnership: true, isActive: true },
          user: { isActive: true, deletedAt: null },
        },
      });
      if (otherActiveOwners === 0) {
        throw new BadRequestException('Cannot suspend the last active Owner account.');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: target.id },
        data: {
          isActive,
          isSuspended: !isActive,
          ...(isActive ? { suspensionReason: null } : {}),
        },
      });
      const emp = await tx.employeeProfile.findFirst({
        where: { tenantId, userId: target.id },
        select: {
          id: true,
          category: true,
          employmentType: true,
          employmentLevel: true,
          contractTypeId: true,
          contractMonths: true,
          contractEndDate: true,
          contractStatus: true,
          claimCycleDays: true,
        },
      });
      if (emp) {
        const now = new Date();
        const isExpired =
          emp.contractStatus === 'EXPIRED' ||
          isContractExpiredNow(emp, target.category, targetIsOwner, now);
        if (isActive && isExpired) {
          const months = emp.contractMonths && emp.contractMonths > 0 ? emp.contractMonths : 3;
          const endDate = addContractMonths(now, months);
          await tx.employeeProfile.update({
            where: { id: emp.id },
            data: {
              isActive: true,
              resignedAt: null,
              contractStatus: 'ACTIVE',
              contractStartDate: now,
              contractEndDate: endDate,
            },
          });
          await tx.employeeContractHistory.updateMany({
            where: { employeeId: emp.id, status: { in: ['ACTIVE', 'EXPIRED'] } },
            data: { status: 'COMPLETED' },
          });
          await tx.employeeContractHistory.create({
            data: {
              tenantId,
              employeeId: emp.id,
              level: emp.employmentLevel,
              contractTypeId: emp.contractTypeId,
              contractMonths: months,
              claimCycleDays: emp.claimCycleDays ?? 30,
              startDate: now,
              endDate,
              status: 'ACTIVE',
              approvedById: actor.userId,
              notes: `Auto-renewed for ${months} month(s) upon user reactivation.`,
            },
          });
        } else {
          await tx.employeeProfile.update({
            where: { id: emp.id },
            data: { isActive, ...(isActive ? { resignedAt: null } : {}) },
          });
        }
      }
      if (!isActive) {
        await tx.userSession.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        if (emp) {
          await removeUnpaidPayrollItemsForEmployee(tx, tenantId, emp.id);
        }
      }
    });

    await this.auditService.log({
      tenantId,
      actorId: actor.userId,
      action: isActive ? 'USER_ACTIVATED' : 'USER_SUSPENDED',
      entityType: 'User',
      entityId: target.id,
      beforeJson: { isActive: target.isActive },
      afterJson: { isActive },
    });
    return { userId: target.id, isActive };
  }

  async revokeUserSessions(
    tenantId: string,
    actor: AuthenticatedUser,
    targetUserId: string,
  ) {
    const target = await this.prisma.user.findFirst({
      where: { id: targetUserId, tenantId, deletedAt: null },
      include: {
        roleAssignments: {
          where: { isActive: true },
          include: { role: { select: { code: true, isOwnership: true } } },
        },
      },
    });
    if (!target) throw new NotFoundException('User not found');
    const targetIsOwner = (target.roleAssignments ?? []).some((a) => a.role.isOwnership);
    const targetIsSuperAdmin =
      target.category === 'SUPER_ADMIN' ||
      (target.roleAssignments ?? []).some((a) => a.role.code === 'SUPER_ADMIN');
    if (targetIsOwner && !actor.isOwnership) {
      throw new ForbiddenException(
        'Only Ownership-level users can revoke sessions for an Owner account.',
      );
    }
    if (targetIsSuperAdmin && !this.isSuperAdminOrOwner(actor)) {
      throw new ForbiddenException(
        'Only Ownership or Super Admin can revoke sessions for a Super Admin account.',
      );
    }

    const res = await this.prisma.userSession.updateMany({
      where: { userId: target.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.auditService.log({
      tenantId,
      actorId: actor.userId,
      action: 'USER_SESSIONS_REVOKED',
      entityType: 'User',
      entityId: target.id,
      afterJson: { revokedCount: res.count },
    });
    return { revokedCount: res.count };
  }

  async listAccessRequests(tenantId: string) {
    return this.prisma.accessRequest.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createAccessRequest(
    tenantId: string,
    actor: AuthenticatedUser,
    data: {
      targetUserId: string;
      roleId?: string;
      requestedPermissions?: Array<{
        resource: string;
        action: PermissionAction;
        scope: DataScope;
      }>;
      reason: string;
    },
  ) {
    let requiresOwnershipApproval = Boolean(
      data.requestedPermissions?.some((p) => OWNERSHIP_PROTECTED_RESOURCES.has(p.resource)),
    );
    if (data.roleId) {
      const role = await this.prisma.role.findFirst({ where: { id: data.roleId, tenantId } });
      if (role?.isOwnership || role?.isEmergencyRecovery) {
        requiresOwnershipApproval = true;
      }
    }

    const req = await this.prisma.accessRequest.create({
      data: {
        tenantId,
        requesterId: actor.userId,
        targetUserId: data.targetUserId,
        roleId: data.roleId,
        requestedPermissions: (data.requestedPermissions ?? []) as unknown as Prisma.InputJsonValue,
        reason: data.reason,
        status: AccessRequestStatus.PENDING,
        requiresOwnershipApproval,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId: actor.userId,
      action: 'ACCESS_REQUEST_CREATED',
      entityType: 'AccessRequest',
      entityId: req.id,
      afterJson: { requiresOwnershipApproval, reason: data.reason },
    });
    return req;
  }

  async reviewAccessRequest(
    tenantId: string,
    actor: AuthenticatedUser,
    requestId: string,
    status: AccessRequestStatus.APPROVED | AccessRequestStatus.REJECTED,
    notes?: string,
  ) {
    const req = await this.prisma.accessRequest.findFirst({
      where: { id: requestId, tenantId },
    });
    if (!req) throw new NotFoundException('Access request not found');
    if (req.status !== AccessRequestStatus.PENDING) {
      throw new BadRequestException('Access request has already been reviewed');
    }
    if (
      status === AccessRequestStatus.APPROVED &&
      (req.requesterId === actor.userId || req.targetUserId === actor.userId)
    ) {
      throw new ForbiddenException(
        'Segregation of duties violation: you cannot approve your own access request.',
      );
    }
    if (req.requiresOwnershipApproval && !actor.isOwnership) {
      throw new ForbiddenException(
        'High-risk / ownership access requests require approval from an Ownership-level user.',
      );
    }

    // Assign role first so if assignment fails (conflict/scope), the request stays PENDING
    if (status === AccessRequestStatus.APPROVED && req.roleId) {
      await this.assignRoleToUser(tenantId, actor, {
        userId: req.targetUserId,
        roleId: req.roleId,
        reason: `Approved access request ${req.id}: ${notes ?? req.reason}`,
      });
    }

    const updated = await this.prisma.accessRequest.update({
      where: { id: req.id },
      data: {
        status,
        reviewedById: actor.userId,
        reviewedAt: new Date(),
        reviewNotes: notes,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId: actor.userId,
      action: `ACCESS_REQUEST_${status}`,
      entityType: 'AccessRequest',
      entityId: req.id,
      afterJson: { status, notes },
    });
    return updated;
  }

  async listAuditLogs(tenantId: string) {
    return this.prisma.auditLog.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
