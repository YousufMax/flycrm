import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BenefitClaimStatus,
  EmploymentLevel,
  EmploymentType,
  NomineeVerificationStatus,
  PermissionAction,
  UserCategory,
} from '@fly-foreign/shared';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { removeUnpaidPayrollItemsForEmployee } from '../finance/payroll.util';
import { getBranchContactMap } from '../organization/branch-contact.util';
import { PrismaService } from '../prisma/prisma.service';
import { ResolvedDataScope, resolveResourceScope } from '../rbac/scope.util';
import {
  addContractMonths,
  computeDaysUntilExpiry,
  isContractExpiredNow,
  syncExpiredContractsForTenant,
} from './contract-expiry.util';

const ADMIN_CATEGORIES = new Set<string>([
  UserCategory.SUPER_ADMIN,
  UserCategory.CEO,
  UserCategory.MANAGEMENT,
  UserCategory.HR_ADMIN,
  UserCategory.FINANCE_ADMIN,
  UserCategory.BRANCH_MANAGER,
  UserCategory.OFFICE_ADMIN,
]);

const LEVEL_DEFAULT_MONTHS: Record<string, number> = {
  [EmploymentLevel.LEVEL_1]: 3,
  [EmploymentLevel.LEVEL_2]: 6,
  [EmploymentLevel.LEVEL_3]: 12,
};

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private assertEmployeeScope(
    user: AuthenticatedUser | undefined,
    emp: { userId: string; branchId: string },
    options?: { allowSelf?: boolean; blockSelf?: boolean; actionLabel?: string },
  ) {
    if (!user) return;
    if (options?.blockSelf && !user.isOwnership && emp.userId === user.userId) {
      throw new ForbiddenException(
        options.actionLabel
          ? `Segregation of duties violation: you cannot ${options.actionLabel} for your own account.`
          : 'You cannot perform this administrative action on your own account.',
      );
    }
    if (options?.allowSelf && emp.userId === user.userId) return;
    const scope = resolveResourceScope(user, 'onboarding');
    if (scope.isGlobal) return;
    if (scope.enforcedBranchId) {
      if (emp.branchId !== scope.enforcedBranchId) {
        throw new ForbiddenException(
          'Access denied: you are not authorized to access or modify employees in another branch.',
        );
      }
      return;
    }
    if (scope.ownUserIdOnly && emp.userId !== scope.ownUserIdOnly) {
      throw new ForbiddenException('Access denied: you can only access your own employee profile.');
    }
  }

  private hasEmployeeReadPermission(user: AuthenticatedUser): boolean {
    if (user.isOwnership || user.category === UserCategory.SUPER_ADMIN) return true;
    return (user.permissions ?? []).some(
      (p) =>
        ['employees', 'onboarding', 'hr', '*'].includes(p.resource) &&
        p.action === PermissionAction.VIEW,
    );
  }

  async listEmployees(
    tenantId: string,
    scope?: { isGlobal: boolean; enforcedBranchId?: string; ownUserIdOnly?: string },
  ) {
    // Auto-transition any past-due non-permanent employee contracts to EXPIRED + INACTIVE
    // without touching any Leads, Customers, ServiceCases, or Commissions.
    await syncExpiredContractsForTenant(this.prisma, tenantId);

    const empWhere: Record<string, unknown> = { tenantId };
    if (scope && !scope.isGlobal) {
      if (scope.enforcedBranchId) empWhere.branchId = scope.enforcedBranchId;
      else if (scope.ownUserIdOnly) empWhere.userId = scope.ownUserIdOnly;
    }
    const [employees, branches, contractTypes, photos, commissionSums, branchContacts] = await Promise.all([
      this.prisma.employeeProfile.findMany({
        where: empWhere,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.branch.findMany({
        where: { tenantId, deletedAt: null },
      }),
      this.prisma.contractType.findMany({
        where: { tenantId },
      }),
      this.prisma.documentRecord.findMany({
        where: { tenantId, ownerType: 'EMPLOYEE', documentType: 'PERSONAL_PHOTO', isTrashed: false },
        select: { id: true, ownerId: true },
      }),
      this.prisma.commissionSnapshot.groupBy({
        by: ['beneficiaryId'],
        where: { tenantId, status: { in: ['PENDING', 'APPROVED', 'SETTLED'] } },
        _sum: { commissionAmt: true },
      }),
      getBranchContactMap(this.prisma, tenantId),
    ]);

    const userIds = employees.map((e) => e.userId);
    const [roleAssignments, onboardings, users] = await Promise.all([
      userIds.length > 0
        ? this.prisma.userRoleAssignment.findMany({
            where: {
              userId: { in: userIds },
              isActive: true,
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
            include: {
              role: {
                select: { id: true, code: true, name: true, category: true, isOwnership: true },
              },
            },
          })
        : Promise.resolve([]),
      userIds.length > 0
        ? this.prisma.employeeOnboarding.findMany({
            where: { tenantId, userId: { in: userIds } },
            select: { userId: true, departmentName: true },
          })
        : Promise.resolve([]),
      userIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, deletedAt: true },
          })
        : Promise.resolve([]),
    ]);
    const deletedUserIds = new Set(
      users.filter((u) => u.deletedAt != null).map((u) => u.id),
    );
    const visibleEmployees = employees.filter((e) => !deletedUserIds.has(e.userId));

    const branchMap = new Map(
      branches.map((b) => {
        const contact = branchContacts.get(b.id);
        return [b.id, { ...b, phone: contact?.phone ?? null, email: contact?.email ?? null }];
      }),
    );
    const contractTypeMap = new Map(contractTypes.map((c) => [c.id, c]));
    const photoMap = new Map(photos.map((p) => [p.ownerId, p.id]));
    const commMap = new Map(
      commissionSums.map((c) => [c.beneficiaryId, Number(c._sum.commissionAmt ?? 0)]),
    );
    const rolesByUser = new Map<
      string,
      Array<{ id: string; code: string; name: string; category: string; isOwnership: boolean }>
    >();
    for (const ra of roleAssignments) {
      const list = rolesByUser.get(ra.userId) ?? [];
      if (!list.some((r) => r.id === ra.role.id)) {
        list.push(ra.role);
      }
      rolesByUser.set(ra.userId, list);
    }
    const deptByUser = new Map<string, string>();
    for (const ob of onboardings) {
      if (ob.userId && ob.departmentName) {
        deptByUser.set(ob.userId, ob.departmentName);
      }
    }
    const now = new Date();

    return visibleEmployees.map((emp) => {
      const empRoles = rolesByUser.get(emp.userId) ?? [];
      const hasOwnershipRole = empRoles.some((r) => r.isOwnership);
      const isExempt =
        hasOwnershipRole ||
        emp.category === UserCategory.SUPER_ADMIN ||
        emp.category === UserCategory.CEO;
      const daysUntilExpiry = isExempt ? null : computeDaysUntilExpiry(emp, now);
      const isExpired =
        !isExempt &&
        (emp.contractStatus === 'EXPIRED' ||
          (daysUntilExpiry !== null && daysUntilExpiry < 0));
      return {
        ...emp,
        departmentName: deptByUser.get(emp.userId) ?? null,
        roles: empRoles,
        personalPhotoId: photoMap.get(emp.id) ?? null,
        branch: branchMap.get(emp.branchId) ?? null,
        contractType: emp.contractTypeId ? contractTypeMap.get(emp.contractTypeId) ?? null : null,
        daysUntilExpiry,
        isExpired,
        expiringSoon:
          !isExpired && daysUntilExpiry !== null && daysUntilExpiry >= 0 && daysUntilExpiry <= 30,
        commissionBalance:
          (commMap.get(emp.id) ?? 0) +
          (emp.userId && emp.userId !== emp.id ? (commMap.get(emp.userId) ?? 0) : 0),
      };
    });
  }

  async listManagers(tenantId: string, scope?: ResolvedDataScope) {
    const empWhere: Record<string, unknown> = { tenantId, isActive: true };
    if (scope && !scope.isGlobal) {
      if (scope.enforcedBranchId) empWhere.branchId = scope.enforcedBranchId;
      else if (scope.ownUserIdOnly) empWhere.userId = scope.ownUserIdOnly;
    }
    return this.prisma.employeeProfile.findMany({
      where: empWhere,
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        jobCategory: true,
        position: true,
        branchId: true,
        email: true,
      },
      orderBy: { fullName: 'asc' },
    });
  }

  async getEmployeeById(tenantId: string, user: AuthenticatedUser, employeeId: string) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
      include: {
        contractHistory: { orderBy: { startDate: 'desc' } },
        compensationHistory: { orderBy: { effectiveFrom: 'desc' } },
        allowances: { where: { isActive: true }, orderBy: { createdAt: 'desc' } },
        benefitClaims: { orderBy: { periodStart: 'desc' } },
      },
    });
    if (!emp) {
      throw new NotFoundException('Employee profile not found');
    }
    if (emp.userId !== user.userId) {
      if (!this.hasEmployeeReadPermission(user)) {
        throw new ForbiddenException('You can only view your own employee profile');
      }
      this.assertEmployeeScope(user, emp, { allowSelf: true });
    }

    const [branchRaw, contractType, onboarding, roleAssignments, roleHistory, documents, commissions, branchContacts] = await Promise.all([
      this.prisma.branch.findFirst({ where: { id: emp.branchId, tenantId } }),
      emp.contractTypeId
        ? this.prisma.contractType.findFirst({ where: { id: emp.contractTypeId, tenantId } })
        : null,
      this.prisma.employeeOnboarding.findFirst({
        where: { userId: emp.userId, tenantId },
        select: {
          departmentName: true,
          dateOfBirth: true,
          gender: true,
          whatsappNumber: true,
          nidOrPassport: true,
          emergencyContacts: true,
          bankDetails: true,
          legalConsentAccepted: true,
          legalConsentAt: true,
          approvedAt: true,
        },
      }),
      this.prisma.userRoleAssignment.findMany({
        where: { userId: emp.userId, isActive: true },
        include: {
          role: {
            select: {
              id: true,
              code: true,
              name: true,
              category: true,
              isOwnership: true,
              isSystem: true,
              isActive: true,
              permissions: {
                where: { isEnabled: true },
                select: { resource: true, action: true, scope: true },
                orderBy: [{ resource: 'asc' }, { action: 'asc' }],
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.roleAssignmentHistory.findMany({
        where: { tenantId, userId: emp.userId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      this.prisma.documentRecord.findMany({
        where: { tenantId, ownerId: emp.id, isTrashed: false },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.commissionSnapshot.findMany({
        where: {
          tenantId,
          status: { notIn: ['VOIDED', 'REVERSED'] },
          beneficiaryId: { in: Array.from(new Set([emp.id, emp.userId].filter(Boolean))) },
        },
        include: {
          serviceCase: {
            select: { caseCode: true, category: true, destination: true, sellingPrice: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      getBranchContactMap(this.prisma, tenantId),
    ]);
    const branchContact = branchRaw ? branchContacts.get(branchRaw.id) : undefined;
    const branch = branchRaw
      ? { ...branchRaw, phone: branchContact?.phone ?? null, email: branchContact?.email ?? null }
      : null;

    const actorIds = Array.from(
      new Set([
        ...roleAssignments.map((ra) => ra.assignedById).filter((x): x is string => Boolean(x)),
        ...roleHistory.map((rh) => rh.performedById).filter((x): x is string => Boolean(x)),
      ]),
    );
    const historyRoleIds = Array.from(new Set(roleHistory.map((rh) => rh.roleId)));
    const [actors, historyRoles] = await Promise.all([
      actorIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: actorIds }, tenantId },
            select: { id: true, username: true, email: true },
          })
        : Promise.resolve([]),
      historyRoleIds.length > 0
        ? this.prisma.role.findMany({
            where: { id: { in: historyRoleIds }, tenantId },
            select: { id: true, code: true, name: true },
          })
        : Promise.resolve([]),
    ]);
    const actorMap = new Map(actors.map((a) => [a.id, a.email || a.username]));
    const historyRoleMap = new Map(historyRoles.map((r) => [r.id, r]));

    const commissionSummary = commissions.reduce(
      (acc, c) => {
        const amt = Number(c.commissionAmt);
        if (c.status !== 'REVERSED' && c.status !== 'VOIDED') acc.totalEarned += amt;
        if (c.status === 'APPROVED' || c.status === 'PENDING') acc.availableBalance += amt;
        if (c.status === 'SETTLED') acc.settledBalance += amt;
        return acc;
      },
      { totalEarned: 0, availableBalance: 0, settledBalance: 0 },
    );

    const hasOwnershipRole = roleAssignments.some((ra) => ra.role.isOwnership);
    const isExemptFromExpiry =
      hasOwnershipRole ||
      emp.category === UserCategory.SUPER_ADMIN ||
      emp.category === UserCategory.CEO;
    const daysUntilExpiry = isExemptFromExpiry ? null : computeDaysUntilExpiry(emp);
    const isExpired =
      !isExemptFromExpiry &&
      (emp.contractStatus === 'EXPIRED' ||
        (daysUntilExpiry !== null && daysUntilExpiry < 0));

    return {
      ...emp,
      daysUntilExpiry,
      isExpired,
      expiringSoon:
        !isExpired && daysUntilExpiry !== null && daysUntilExpiry >= 0 && daysUntilExpiry <= 30,
      departmentName: onboarding?.departmentName ?? null,
      branch,
      contractType,
      onboarding,
      roles: roleAssignments.map((ra) => ra.role),
      roleAssignments: roleAssignments.map((ra) => ({
        assignmentId: ra.id,
        roleId: ra.roleId,
        roleCode: ra.role.code,
        roleName: ra.role.name,
        roleCategory: ra.role.category,
        isOwnership: ra.role.isOwnership,
        isSystem: ra.role.isSystem,
        isActive: ra.isActive,
        branchId: ra.branchId,
        companyId: ra.companyId,
        assignedById: ra.assignedById,
        assignedByLabel: ra.assignedById ? actorMap.get(ra.assignedById) ?? null : null,
        expiresAt: ra.expiresAt,
        reason: ra.reason,
        createdAt: ra.createdAt,
        permissions: ra.role.permissions,
      })),
      roleHistory: roleHistory.map((rh) => ({
        id: rh.id,
        action: rh.action,
        roleCode: historyRoleMap.get(rh.roleId)?.code ?? rh.roleId,
        roleName: historyRoleMap.get(rh.roleId)?.name ?? 'Role',
        performedByLabel: rh.performedById ? actorMap.get(rh.performedById) ?? null : null,
        reason: rh.reason,
        expiresAt: rh.expiresAt,
        createdAt: rh.createdAt,
      })),
      documents,
      commissions,
      commissionSummary,
    };
  }

  async getMyProfile(tenantId: string, user: AuthenticatedUser) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { tenantId, userId: user.userId },
    });
    if (!emp) {
      return {
        id: null,
        userId: user.userId,
        username: user.username,
        email: user.email,
        fullName: user.username,
        employeeProfile: null,
      };
    }
    return this.getEmployeeById(tenantId, user, emp.id);
  }

  async updateEmployeeProfile(
    tenantId: string,
    actorId: string,
    employeeId: string,
    data: {
      fullName?: string;
      email?: string;
      mobileNumber?: string;
      nationality?: string;
      educationLevel?: string;
      jobCategory?: string;
      position?: string;
      presentAddress?: string;
      permanentAddress?: string;
      hasReference?: boolean;
      referenceName?: string | null;
      referenceContact?: string | null;
      referenceRelationship?: string | null;
      referenceNotes?: string | null;
    },
    actor?: AuthenticatedUser,
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    this.assertEmployeeScope(actor, emp);

    const safeData = {
      ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
      ...(data.email !== undefined ? { email: data.email } : {}),
      ...(data.mobileNumber !== undefined ? { mobileNumber: data.mobileNumber } : {}),
      ...(data.nationality !== undefined ? { nationality: data.nationality } : {}),
      ...(data.educationLevel !== undefined ? { educationLevel: data.educationLevel } : {}),
      ...(data.jobCategory !== undefined ? { jobCategory: data.jobCategory } : {}),
      ...(data.position !== undefined ? { position: data.position } : {}),
      ...(data.presentAddress !== undefined ? { presentAddress: data.presentAddress } : {}),
      ...(data.permanentAddress !== undefined ? { permanentAddress: data.permanentAddress } : {}),
      ...(data.hasReference !== undefined ? { hasReference: Boolean(data.hasReference) } : {}),
      ...(data.referenceName !== undefined ? { referenceName: data.referenceName } : {}),
      ...(data.referenceContact !== undefined ? { referenceContact: data.referenceContact } : {}),
      ...(data.referenceRelationship !== undefined
        ? { referenceRelationship: data.referenceRelationship }
        : {}),
      ...(data.referenceNotes !== undefined ? { referenceNotes: data.referenceNotes } : {}),
    };

    const updated = await this.prisma.employeeProfile.update({
      where: { id: emp.id },
      data: safeData,
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'EMPLOYEE_PROFILE_UPDATED',
      entityType: 'EmployeeProfile',
      entityId: emp.id,
      beforeJson: { fullName: emp.fullName, position: emp.position, jobCategory: emp.jobCategory },
      afterJson: data,
    });
    return updated;
  }

  private async assertCanDeactivateUser(
    tenantId: string,
    targetUserId: string,
    actor?: AuthenticatedUser,
  ) {
    const ownerAssignments = await this.prisma.userRoleAssignment.count({
      where: {
        userId: targetUserId,
        isActive: true,
        role: { tenantId, isOwnership: true, isActive: true },
      },
    });
    if (ownerAssignments === 0) return;

    if (actor && !actor.isOwnership) {
      throw new ForbiddenException(
        'Only Ownership-level users can deactivate or delete an Owner account.',
      );
    }
    const otherActiveOwners = await this.prisma.userRoleAssignment.count({
      where: {
        isActive: true,
        userId: { not: targetUserId },
        role: { tenantId, isOwnership: true, isActive: true },
        user: { isActive: true, deletedAt: null },
      },
    });
    if (otherActiveOwners === 0) {
      throw new BadRequestException(
        'Cannot deactivate or delete the last active Owner account.',
      );
    }
  }

  async updateEmployeeStatus(
    tenantId: string,
    actorId: string,
    employeeId: string,
    data: {
      action: 'ACTIVATE' | 'DEACTIVATE' | 'RESIGN' | 'TERMINATE';
      notes?: string;
      renewMonths?: number;
      renewStartDate?: string;
    },
    actor?: AuthenticatedUser,
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    this.assertEmployeeScope(actor, emp, { blockSelf: true, actionLabel: 'change employment status' });

    const linkedUser = await this.prisma.user.findUnique({
      where: { id: emp.userId },
      select: { id: true, category: true, deletedAt: true },
    });
    if (data.action === 'ACTIVATE' && linkedUser?.deletedAt != null) {
      throw new BadRequestException(
        'Cannot reactivate an employee whose account has been permanently deleted.',
      );
    }

    const isActive = data.action === 'ACTIVATE';
    if (!isActive) {
      await this.assertCanDeactivateUser(tenantId, emp.userId, actor);
    }

    const now = new Date();
    const currentlyExpired =
      emp.contractStatus === 'EXPIRED' ||
      isContractExpiredNow(emp, linkedUser?.category, false, now);

    let contractPatch: {
      employmentType?: string;
      employmentLevel?: string;
      contractMonths?: number;
      contractStartDate?: Date;
      contractEndDate?: Date | null;
      contractStatus: string;
      claimCycleDays?: number;
    } = {
      contractStatus:
        data.action === 'RESIGN' || data.action === 'TERMINATE'
          ? 'COMPLETED'
          : isActive
            ? 'ACTIVE'
            : emp.contractStatus,
    };

    let renewalHistoryPayload: {
      level: string;
      contractMonths: number;
      claimCycleDays: number;
      startDate: Date;
      endDate: Date | null;
      notes: string;
    } | null = null;

    if (isActive && (data.renewMonths !== undefined || currentlyExpired)) {
      const requestedMonths =
        data.renewMonths !== undefined
          ? Math.max(0, Math.floor(Number(data.renewMonths) || 0))
          : emp.contractMonths && emp.contractMonths > 0
            ? emp.contractMonths
            : 3;
      const startDate = data.renewStartDate ? new Date(data.renewStartDate) : now;

      if (requestedMonths === 0) {
        contractPatch = {
          employmentType: EmploymentType.PERMANENT,
          contractMonths: 0,
          contractStartDate: startDate,
          contractEndDate: null,
          contractStatus: 'ACTIVE',
          claimCycleDays: emp.claimCycleDays ?? 30,
        };
        renewalHistoryPayload = {
          level: emp.employmentLevel,
          contractMonths: 0,
          claimCycleDays: emp.claimCycleDays ?? 30,
          startDate,
          endDate: null,
          notes:
            data.notes?.trim() ||
            'Converted to Permanent and reactivated by Super Admin (all CRM/HRM records preserved).',
        };
      } else {
        const endDate = addContractMonths(startDate, requestedMonths);
        const nextLevel =
          requestedMonths === 6
            ? EmploymentLevel.LEVEL_2
            : requestedMonths === 12
              ? EmploymentLevel.LEVEL_3
              : requestedMonths === 3
                ? EmploymentLevel.LEVEL_1
                : emp.employmentLevel;
        const nextClaimCycle = requestedMonths === 6 ? 15 : 30;
        contractPatch = {
          employmentType:
            emp.employmentType === EmploymentType.PERMANENT
              ? EmploymentType.CONTRACT_3_MONTHS
              : emp.employmentType,
          employmentLevel: nextLevel,
          contractMonths: requestedMonths,
          contractStartDate: startDate,
          contractEndDate: endDate,
          contractStatus: 'ACTIVE',
          claimCycleDays: nextClaimCycle,
        };
        renewalHistoryPayload = {
          level: nextLevel,
          contractMonths: requestedMonths,
          claimCycleDays: nextClaimCycle,
          startDate,
          endDate,
          notes:
            data.notes?.trim() ||
            `Contract renewed for ${requestedMonths} month(s) and reactivated by Super Admin (all CRM/HRM records preserved).`,
        };
      }
    }

    const { next: updated, removedUnpaidPayrollCount } = await this.prisma.$transaction(
      async (tx) => {
        const next = await tx.employeeProfile.update({
          where: { id: emp.id },
          data: {
            isActive,
            ...contractPatch,
            ...(data.action === 'RESIGN' || data.action === 'TERMINATE'
              ? { resignedAt: now }
              : isActive
                ? { resignedAt: null }
                : {}),
          },
        });
        await tx.user.update({
          where: { id: emp.userId },
          data: isActive
            ? { isActive: true, isSuspended: false, suspensionReason: null }
            : { isActive: false },
        });
        if (!isActive) {
          await tx.userSession.updateMany({
            where: { userId: emp.userId, revokedAt: null },
            data: { revokedAt: now },
          });
        }
        if (renewalHistoryPayload) {
          await tx.employeeContractHistory.updateMany({
            where: { employeeId: emp.id, status: { in: ['ACTIVE', 'EXPIRED'] } },
            data: { status: 'COMPLETED' },
          });
          await tx.employeeContractHistory.create({
            data: {
              tenantId,
              employeeId: emp.id,
              level: renewalHistoryPayload.level,
              contractTypeId: emp.contractTypeId,
              contractMonths: renewalHistoryPayload.contractMonths,
              claimCycleDays: renewalHistoryPayload.claimCycleDays,
              startDate: renewalHistoryPayload.startDate,
              endDate: renewalHistoryPayload.endDate,
              status: 'ACTIVE',
              approvedById: actorId,
              notes: renewalHistoryPayload.notes,
            },
          });
        }
        await tx.employmentHistory.create({
          data: {
            tenantId,
            employeeId: emp.id,
            changeType: data.action === 'ACTIVATE' ? 'CONFIRMATION' : data.action,
            effectiveFrom: now,
            isCurrent: true,
            details: {
              notes:
                renewalHistoryPayload?.notes ??
                data.notes ??
                `Status changed to ${data.action}`,
              ...(renewalHistoryPayload
                ? {
                    renewedMonths: renewalHistoryPayload.contractMonths,
                    newContractEndDate:
                      renewalHistoryPayload.endDate?.toISOString().slice(0, 10) ?? 'PERMANENT',
                  }
                : {}),
            },
          },
        });

        let removedUnpaidPayrollCount = 0;
        if (!isActive) {
          const cleaned = await removeUnpaidPayrollItemsForEmployee(tx, tenantId, emp.id);
          removedUnpaidPayrollCount = cleaned.removedCount;
        }
        return { next, removedUnpaidPayrollCount };
      },
    );

    await this.auditService.log({
      tenantId,
      actorId,
      action: `EMPLOYEE_${data.action}`,
      entityType: 'EmployeeProfile',
      entityId: emp.id,
      beforeJson: {
        isActive: emp.isActive,
        contractStatus: emp.contractStatus,
        contractEndDate: emp.contractEndDate?.toISOString().slice(0, 10) ?? null,
      },
      afterJson: {
        isActive,
        action: data.action,
        contractStatus: updated.contractStatus,
        contractMonths: updated.contractMonths,
        contractEndDate: updated.contractEndDate?.toISOString().slice(0, 10) ?? null,
        notes: data.notes,
        removedUnpaidPayrollCount,
      },
    });
    return updated;
  }

  async deleteEmployee(
    tenantId: string,
    actorId: string,
    employeeId: string,
    actor?: AuthenticatedUser,
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    this.assertEmployeeScope(actor, emp, { blockSelf: true, actionLabel: 'delete employee' });
    await this.assertCanDeactivateUser(tenantId, emp.userId, actor);

    const now = new Date();
    // Safe soft-delete: preserve EmployeeProfile, PAID payroll history, and all child tables
    // (education, nominees, bank info, emergency contacts, documents, etc.)
    // instead of hard-deleting and triggering onDelete: Cascade wipes.
    // Unpaid payroll items are cleanly removed and PayrollRun.totalNetPay is recalculated.
    const { removedCount: removedUnpaidPayrollCount } = await this.prisma.$transaction(
      async (tx) => {
        await tx.user.update({
          where: { id: emp.userId },
          data: { isActive: false, deletedAt: now },
        });
        await tx.userSession.updateMany({
          where: { userId: emp.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.employeeProfile.update({
          where: { id: emp.id },
          data: {
            isActive: false,
            contractStatus: 'TERMINATED',
            resignedAt: emp.resignedAt ?? now,
          },
        });
        return removeUnpaidPayrollItemsForEmployee(tx, tenantId, emp.id);
      },
    );

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'EMPLOYEE_SOFT_DELETED',
      entityType: 'EmployeeProfile',
      entityId: emp.id,
      beforeJson: {
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        isActive: emp.isActive,
        contractStatus: emp.contractStatus,
      },
      afterJson: {
        isActive: false,
        contractStatus: 'TERMINATED',
        deletedAt: now.toISOString(),
        removedUnpaidPayrollCount,
      },
    });
    return { deleted: true, softDeleted: true, removedUnpaidPayrollCount };
  }

  async assignBranch(
    tenantId: string,
    actorId: string,
    employeeId: string,
    branchId: string,
    actor?: AuthenticatedUser,
  ) {
    const [emp, branch] = await Promise.all([
      this.prisma.employeeProfile.findFirst({ where: { id: employeeId, tenantId } }),
      this.prisma.branch.findFirst({ where: { id: branchId, tenantId, deletedAt: null } }),
    ]);
    if (!emp) throw new NotFoundException('Employee not found');
    if (!branch) throw new NotFoundException('Branch not found');
    this.assertEmployeeScope(actor, emp);
    if (actor) {
      const targetScope = resolveResourceScope(actor, 'onboarding', branch.id);
      if (targetScope.ownUserIdOnly) {
        throw new ForbiddenException('You cannot transfer employees across branches.');
      }
    }

    const updated = await this.prisma.employeeProfile.update({
      where: { id: emp.id },
      data: { branchId: branch.id },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'EMPLOYEE_BRANCH_ASSIGNED',
      entityType: 'EmployeeProfile',
      entityId: emp.id,
      beforeJson: { branchId: emp.branchId },
      afterJson: { branchId: branch.id, branchName: branch.name },
    });
    return updated;
  }

  async assignManager(
    tenantId: string,
    actorId: string,
    employeeId: string,
    managerId: string | null,
    actor?: AuthenticatedUser,
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    this.assertEmployeeScope(actor, emp);

    let managerName: string | null = null;
    if (managerId) {
      if (managerId === employeeId) {
        throw new BadRequestException('An employee cannot be their own reporting manager');
      }
      const mgr = await this.prisma.employeeProfile.findFirst({
        where: { id: managerId, tenantId },
      });
      if (!mgr) throw new NotFoundException('Reporting manager not found');
      managerName = `${mgr.fullName} (${mgr.employeeCode})`;
    }

    const updated = await this.prisma.employeeProfile.update({
      where: { id: emp.id },
      data: {
        reportingManagerId: managerId,
        reportingManagerName: managerName,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'EMPLOYEE_MANAGER_ASSIGNED',
      entityType: 'EmployeeProfile',
      entityId: emp.id,
      beforeJson: { reportingManagerId: emp.reportingManagerId },
      afterJson: { reportingManagerId: managerId, reportingManagerName: managerName },
    });
    return updated;
  }

  async assignSalary(
    tenantId: string,
    actorId: string,
    employeeId: string,
    data: { basicSalary: string; currency: string; effectiveFrom: string; notes?: string },
    actor?: AuthenticatedUser,
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    this.assertEmployeeScope(actor, emp, { blockSelf: true, actionLabel: 'modify salary' });

    const salaryDecimal = new Prisma.Decimal(data.basicSalary);
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.employeeProfile.update({
        where: { id: emp.id },
        data: {
          basicSalary: salaryDecimal,
          currency: data.currency,
        },
      });
      await tx.employeeCompensationHistory.create({
        data: {
          tenantId,
          employeeId: emp.id,
          changeKind: 'BASIC_SALARY',
          title: 'Basic Salary Revision',
          amount: salaryDecimal,
          currency: data.currency,
          effectiveFrom: new Date(data.effectiveFrom),
          notes: data.notes,
          createdById: actorId,
        },
      });

      // Automatically sync UNPAID payroll items with the updated Basic Salary,
      // while strictly preserving all already-PAID historical salary records.
      const existingItems = await tx.payrollItem.findMany({
        where: {
          employeeId: emp.id,
          payrollRun: { tenantId },
        },
        select: {
          id: true,
          payrollRunId: true,
          performanceAllowance: true,
          advanceDeduction: true,
          policySnapshot: true,
        },
      });
      const affectedRunIds = new Set<string>();
      for (const item of existingItems) {
        const snap = (item.policySnapshot ?? {}) as Record<string, unknown>;
        if (snap.payoutStatus === 'PAID') continue;

        let nextBasic = salaryDecimal;
        if (
          snap.isProRata === true &&
          typeof snap.workedDays === 'number' &&
          typeof snap.daysInMonth === 'number' &&
          snap.daysInMonth > 0
        ) {
          nextBasic = new Prisma.Decimal(
            Math.round(Number(salaryDecimal) * (snap.workedDays / snap.daysInMonth)),
          );
        }
        const customBonus = new Prisma.Decimal(Number(snap.customBonus ?? 0) || 0);
        const customDeduction = new Prisma.Decimal(Number(snap.customDeduction ?? 0) || 0);
        const nextNet = Prisma.Decimal.max(
          new Prisma.Decimal(0),
          nextBasic
            .add(item.performanceAllowance)
            .add(customBonus)
            .sub(item.advanceDeduction)
            .sub(customDeduction),
        );
        await tx.payrollItem.update({
          where: { id: item.id },
          data: {
            basicSalary: nextBasic,
            netPayable: nextNet,
          },
        });
        affectedRunIds.add(item.payrollRunId);
      }

      for (const runId of affectedRunIds) {
        const agg = await tx.payrollItem.aggregate({
          where: { payrollRunId: runId },
          _sum: { netPayable: true },
        });
        await tx.payrollRun.update({
          where: { id: runId },
          data: { totalNetPay: agg._sum.netPayable ?? new Prisma.Decimal(0) },
        });
      }

      return next;
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'EMPLOYEE_SALARY_UPDATED',
      entityType: 'EmployeeProfile',
      entityId: emp.id,
      beforeJson: { basicSalary: emp.basicSalary.toString(), currency: emp.currency },
      afterJson: { basicSalary: data.basicSalary, currency: data.currency },
    });
    return updated;
  }

  async assignCommission(
    tenantId: string,
    actorId: string,
    employeeId: string,
    data: { ratePercent: string; category: string; effectiveFrom: string; notes?: string },
    actor?: AuthenticatedUser,
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    this.assertEmployeeScope(actor, emp, { blockSelf: true, actionLabel: 'modify commission rate' });

    const rateDecimal = new Prisma.Decimal(data.ratePercent);
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.employeeProfile.update({
        where: { id: emp.id },
        data: {
          salesCommissionRate: rateDecimal,
          salesCommissionCategory: data.category,
        },
      });
      await tx.employeeCompensationHistory.create({
        data: {
          tenantId,
          employeeId: emp.id,
          changeKind: 'COMMISSION',
          title: data.category,
          ratePercent: rateDecimal,
          currency: emp.currency,
          effectiveFrom: new Date(data.effectiveFrom),
          notes: data.notes,
          createdById: actorId,
        },
      });
      return next;
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'EMPLOYEE_COMMISSION_UPDATED',
      entityType: 'EmployeeProfile',
      entityId: emp.id,
      beforeJson: {
        rate: emp.salesCommissionRate.toString(),
        category: emp.salesCommissionCategory,
      },
      afterJson: { rate: data.ratePercent, category: data.category },
    });
    return updated;
  }

  async addAllowance(
    tenantId: string,
    actorId: string,
    employeeId: string,
    data: {
      kind: 'ALLOWANCE' | 'OTHER_BENEFIT';
      title: string;
      amount: string;
      currency: string;
      frequency: string;
      notes?: string;
    },
    actor?: AuthenticatedUser,
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    this.assertEmployeeScope(actor, emp, { blockSelf: true, actionLabel: 'add allowance' });

    const amtDecimal = new Prisma.Decimal(data.amount);
    const result = await this.prisma.$transaction(async (tx) => {
      const allowance = await tx.employeeAllowance.create({
        data: {
          tenantId,
          employeeId: emp.id,
          kind: data.kind,
          title: data.title,
          amount: amtDecimal,
          currency: data.currency,
          frequency: data.frequency,
          notes: data.notes,
        },
      });
      const activeList = await tx.employeeAllowance.findMany({
        where: { employeeId: emp.id, isActive: true },
      });
      const total = activeList.reduce(
        (acc, item) => acc.plus(item.amount),
        new Prisma.Decimal(0),
      );
      await tx.employeeProfile.update({
        where: { id: emp.id },
        data: { allowancesTotal: total },
      });
      await tx.employeeCompensationHistory.create({
        data: {
          tenantId,
          employeeId: emp.id,
          changeKind: data.kind,
          title: data.title,
          amount: amtDecimal,
          currency: data.currency,
          effectiveFrom: new Date(),
          notes: data.notes,
          createdById: actorId,
        },
      });
      return allowance;
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'EMPLOYEE_ALLOWANCE_ADDED',
      entityType: 'EmployeeAllowance',
      entityId: result.id,
      afterJson: result,
    });
    return result;
  }

  async removeAllowance(
    tenantId: string,
    actorId: string,
    employeeId: string,
    allowanceId: string,
    actor?: AuthenticatedUser,
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    this.assertEmployeeScope(actor, emp, { blockSelf: true, actionLabel: 'remove allowance' });

    const existing = await this.prisma.employeeAllowance.findFirst({
      where: { id: allowanceId, employeeId, tenantId, isActive: true },
    });
    if (!existing) throw new NotFoundException('Allowance record not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.employeeAllowance.update({
        where: { id: existing.id },
        data: { isActive: false },
      });
      const activeList = await tx.employeeAllowance.findMany({
        where: { employeeId, isActive: true },
      });
      const total = activeList.reduce(
        (acc, item) => acc.plus(item.amount),
        new Prisma.Decimal(0),
      );
      await tx.employeeProfile.update({
        where: { id: employeeId },
        data: { allowancesTotal: total },
      });
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'EMPLOYEE_ALLOWANCE_REMOVED',
      entityType: 'EmployeeAllowance',
      entityId: existing.id,
    });
    return { removed: true };
  }

  async assignContract(
    tenantId: string,
    actorId: string,
    employeeId: string,
    data: {
      employmentLevel: EmploymentLevel;
      contractTypeId?: string;
      contractMonths?: number;
      startDate: string;
      claimCycleDays?: number;
      notes?: string;
    },
    actor?: AuthenticatedUser,
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    this.assertEmployeeScope(actor, emp, { blockSelf: true, actionLabel: 'assign contract' });

    const isLevel3AlreadyCompleted =
      emp.level3Completed || emp.employmentLevel === EmploymentLevel.LEVEL_3;

    if (data.employmentLevel === EmploymentLevel.CUSTOM && !isLevel3AlreadyCompleted) {
      throw new BadRequestException(
        'Custom contract periods can only be assigned after completing Level 3 (12 Months).',
      );
    }

    let contractType = null;
    if (data.contractTypeId) {
      contractType = await this.prisma.contractType.findFirst({
        where: { id: data.contractTypeId, tenantId },
      });
      if (!contractType) throw new NotFoundException('Contract type not found');
    }

    const months =
      data.employmentLevel === EmploymentLevel.CUSTOM
        ? (data.contractMonths ?? contractType?.defaultMonths ?? 12)
        : (LEVEL_DEFAULT_MONTHS[data.employmentLevel] ?? data.contractMonths ?? 3);

    const claimCycleDays =
      data.claimCycleDays ??
      contractType?.claimCycleDays ??
      (data.employmentLevel === EmploymentLevel.LEVEL_2 ? 15 : 30);

    const startDate = new Date(data.startDate);
    const endDate = new Date(startDate);
    endDate.setMonth(endDate.getMonth() + months);

    const level3Completed =
      emp.level3Completed ||
      emp.employmentLevel === EmploymentLevel.LEVEL_3 ||
      data.employmentLevel === EmploymentLevel.CUSTOM;

    const linkedUser = await this.prisma.user.findUnique({
      where: { id: emp.userId },
      select: { id: true, deletedAt: true },
    });
    const shouldReactivateExpired =
      !emp.isActive &&
      emp.contractStatus === 'EXPIRED' &&
      linkedUser?.deletedAt == null &&
      endDate.getTime() >= Date.now() - 86_400_000;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.employeeContractHistory.updateMany({
        where: { employeeId: emp.id, status: { in: ['ACTIVE', 'EXPIRED'] } },
        data: { status: 'COMPLETED' },
      });

      await tx.employeeContractHistory.create({
        data: {
          tenantId,
          employeeId: emp.id,
          level: data.employmentLevel,
          contractTypeId: contractType?.id ?? emp.contractTypeId,
          contractMonths: months,
          claimCycleDays,
          startDate,
          endDate,
          status: 'ACTIVE',
          approvedById: actorId,
          notes: data.notes,
        },
      });

      if (shouldReactivateExpired) {
        await tx.user.update({
          where: { id: emp.userId },
          data: { isActive: true, isSuspended: false, suspensionReason: null },
        });
      }

      return tx.employeeProfile.update({
        where: { id: emp.id },
        data: {
          employmentLevel: data.employmentLevel,
          contractTypeId: contractType?.id ?? emp.contractTypeId,
          contractMonths: months,
          contractStartDate: startDate,
          contractEndDate: endDate,
          contractStatus: 'ACTIVE',
          claimCycleDays,
          level3Completed,
          ...(shouldReactivateExpired ? { isActive: true, resignedAt: null } : {}),
        },
      });
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'EMPLOYEE_CONTRACT_ASSIGNED',
      entityType: 'EmployeeProfile',
      entityId: emp.id,
      beforeJson: {
        employmentLevel: emp.employmentLevel,
        contractMonths: emp.contractMonths,
      },
      afterJson: {
        employmentLevel: data.employmentLevel,
        contractMonths: months,
        claimCycleDays,
        startDate,
        endDate,
      },
    });

    return updated;
  }

  async listExpiringContracts(tenantId: string, withinDays = 30, scope?: ResolvedDataScope) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const cutoff = new Date(today);
    cutoff.setDate(cutoff.getDate() + withinDays);
    return this.prisma.employeeProfile.findMany({
      where: {
        tenantId,
        isActive: true,
        contractEndDate: { gte: today, lte: cutoff },
        ...(scope && !scope.isGlobal && scope.enforcedBranchId
          ? { branchId: scope.enforcedBranchId }
          : {}),
        ...(scope && !scope.isGlobal && !scope.enforcedBranchId && scope.ownUserIdOnly
          ? { userId: scope.ownUserIdOnly }
          : {}),
      },
      orderBy: { contractEndDate: 'asc' },
    });
  }

  async listContractTypes(tenantId: string) {
    return this.prisma.contractType.findMany({
      where: { tenantId },
      orderBy: { defaultMonths: 'asc' },
    });
  }

  async createContractType(
    tenantId: string,
    actorId: string,
    data: {
      code: string;
      name: string;
      description?: string;
      defaultMonths: number;
      claimCycleDays: number;
      isActive?: boolean;
    },
  ) {
    const created = await this.prisma.contractType.create({
      data: {
        tenantId,
        code: data.code.toUpperCase(),
        name: data.name,
        description: data.description,
        defaultMonths: data.defaultMonths,
        claimCycleDays: data.claimCycleDays,
        isActive: data.isActive ?? true,
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CONTRACT_TYPE_CREATED',
      entityType: 'ContractType',
      entityId: created.id,
      afterJson: created,
    });
    return created;
  }

  async updateContractType(
    tenantId: string,
    actorId: string,
    id: string,
    data: {
      code?: string;
      name?: string;
      description?: string;
      defaultMonths?: number;
      claimCycleDays?: number;
      isActive?: boolean;
    },
  ) {
    const existing = await this.prisma.contractType.findFirst({
      where: { id, tenantId },
    });
    if (!existing) throw new NotFoundException('Contract type not found');

    const updated = await this.prisma.contractType.update({
      where: { id },
      data: {
        ...data,
        ...(data.code ? { code: data.code.toUpperCase() } : {}),
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CONTRACT_TYPE_UPDATED',
      entityType: 'ContractType',
      entityId: id,
      beforeJson: existing,
      afterJson: updated,
    });
    return updated;
  }

  async verifyNominee(
    tenantId: string,
    actorId: string,
    employeeId: string,
    status: NomineeVerificationStatus,
    notes?: string,
    actor?: AuthenticatedUser,
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    this.assertEmployeeScope(actor, emp, { blockSelf: true, actionLabel: 'verify nominee' });

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.employeeProfile.update({
        where: { id: emp.id },
        data: {
          nomineeVerificationStatus: status,
          nomineeVerificationNotes: notes,
        },
      });
      await tx.employeeOnboarding.updateMany({
        where: { userId: emp.userId, tenantId },
        data: {
          nomineeVerificationStatus: status,
          nomineeVerifiedById: actorId,
          nomineeVerifiedAt: new Date(),
          nomineeVerificationNotes: notes,
        },
      });
      return next;
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'NOMINEE_VERIFICATION_UPDATED',
      entityType: 'EmployeeProfile',
      entityId: emp.id,
      beforeJson: { nomineeVerificationStatus: emp.nomineeVerificationStatus },
      afterJson: { nomineeVerificationStatus: status, notes },
    });
    return updated;
  }

  async submitBenefitClaim(
    tenantId: string,
    user: AuthenticatedUser,
    employeeId: string,
    data: { periodStart: string; periodEnd: string; amount: string; currency: string; notes?: string },
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    if (emp.userId !== user.userId) {
      const canManageOthers =
        Boolean(user.isOwnership) ||
        user.category === UserCategory.SUPER_ADMIN ||
        (user.permissions ?? []).some(
          (p) =>
            ['employees', 'onboarding', 'hr', 'payroll', '*'].includes(p.resource) &&
            (p.action === PermissionAction.MANAGE || p.action === PermissionAction.CREATE),
        );
      if (!canManageOthers) {
        throw new ForbiddenException('You can only submit benefit claims for your own profile');
      }
      this.assertEmployeeScope(user, emp, { allowSelf: true });
    }

    const periodStart = new Date(data.periodStart);
    const periodEnd = new Date(data.periodEnd);
    if (periodEnd < periodStart) {
      throw new BadRequestException('Claim period end date cannot be earlier than start date.');
    }

    const spanDays =
      Math.ceil((periodEnd.getTime() - periodStart.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    if (emp.employmentLevel === EmploymentLevel.LEVEL_2 && spanDays > emp.claimCycleDays) {
      throw new BadRequestException(
        `Level 2 employees claim in ${emp.claimCycleDays}-day cycles (selected span is ${spanDays} days).`,
      );
    }

    // Prevent duplicate or overlapping claims for the same eligible period
    const overlapping = await this.prisma.benefitClaim.findFirst({
      where: {
        employeeId: emp.id,
        tenantId,
        status: { not: BenefitClaimStatus.REJECTED },
        periodStart: { lte: periodEnd },
        periodEnd: { gte: periodStart },
      },
    });
    if (overlapping) {
      throw new ConflictException(
        `A claim already exists for an overlapping period (${overlapping.periodStart.toISOString().slice(0, 10)} to ${overlapping.periodEnd.toISOString().slice(0, 10)}). Duplicate claims are not permitted.`,
      );
    }

    const claim = await this.prisma.benefitClaim.create({
      data: {
        tenantId,
        employeeId: emp.id,
        periodStart,
        periodEnd,
        amount: new Prisma.Decimal(data.amount),
        currency: data.currency,
        status: BenefitClaimStatus.PENDING,
        notes: data.notes,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId: user.userId,
      action: 'BENEFIT_CLAIM_SUBMITTED',
      entityType: 'BenefitClaim',
      entityId: claim.id,
      afterJson: claim,
    });
    return claim;
  }

  async updateBenefitClaimStatus(
    tenantId: string,
    actorId: string,
    claimId: string,
    status: BenefitClaimStatus,
    notes?: string,
    actor?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.benefitClaim.findFirst({
      where: { id: claimId, tenantId },
      include: { employee: { select: { userId: true, branchId: true } } },
    });
    if (!existing) throw new NotFoundException('Benefit claim not found');
    if (existing.employee) {
      this.assertEmployeeScope(actor, existing.employee, {
        blockSelf: true,
        actionLabel: 'approve or review benefit claim',
      });
    }

    const updated = await this.prisma.benefitClaim.update({
      where: { id: claimId },
      data: {
        status,
        reviewedById: actorId,
        paidAt: status === BenefitClaimStatus.PAID ? new Date() : existing.paidAt,
        notes: notes ?? existing.notes,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: `BENEFIT_CLAIM_${status}`,
      entityType: 'BenefitClaim',
      entityId: claimId,
      beforeJson: { status: existing.status },
      afterJson: { status, notes },
    });
    return updated;
  }
}
