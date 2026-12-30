import { EmploymentType, UserCategory } from '@fly-foreign/shared';
import { PrismaService } from '../prisma/prisma.service';

const EXEMPT_USER_CATEGORIES = new Set<string>([
  UserCategory.SUPER_ADMIN,
  UserCategory.CEO,
]);

export function getUtcTodayStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function addContractMonths(startDate: Date, months: number): Date {
  const end = new Date(startDate);
  end.setUTCMonth(end.getUTCMonth() + months);
  return end;
}

export function isPermanentContract(emp: {
  employmentType?: string | null;
  contractMonths?: number | null;
  contractEndDate?: Date | null;
}): boolean {
  if (emp.employmentType === EmploymentType.PERMANENT) return true;
  if (emp.contractMonths === 0) return true;
  if (!emp.contractEndDate) return true;
  return false;
}

export function computeDaysUntilExpiry(
  emp: {
    employmentType?: string | null;
    contractMonths?: number | null;
    contractEndDate?: Date | null;
  },
  now: Date = new Date(),
): number | null {
  if (isPermanentContract(emp) || !emp.contractEndDate) {
    return null;
  }
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const endUtc = Date.UTC(
    emp.contractEndDate.getUTCFullYear(),
    emp.contractEndDate.getUTCMonth(),
    emp.contractEndDate.getUTCDate(),
  );
  return Math.round((endUtc - todayUtc) / (1000 * 60 * 60 * 24));
}

export function isContractExpiredNow(
  emp: {
    employmentType?: string | null;
    contractMonths?: number | null;
    contractEndDate?: Date | null;
    category?: string | null;
  },
  userCategory?: string | null,
  isOwnership?: boolean,
  now: Date = new Date(),
): boolean {
  if (isOwnership) return false;
  if (userCategory && EXEMPT_USER_CATEGORIES.has(userCategory)) return false;
  if (emp.category && EXEMPT_USER_CATEGORIES.has(emp.category)) return false;
  const days = computeDaysUntilExpiry(emp, now);
  return days !== null && days < 0;
}

/**
 * Checks if a specific user's linked EmployeeProfile contract has expired.
 * If expired (and non-exempt), atomically marks the employee & user account INACTIVE
 * and revokes active sessions — while preserving ALL Leads, Customers, ServiceCases,
 * Commissions, Attendance, and Payroll history intact for future Super Admin reactivation.
 */
export async function enforceContractExpiryForUser(
  prisma: PrismaService,
  userId: string,
  userCategory?: string | null,
  now: Date = new Date(),
): Promise<{
  expired: boolean;
  contractEndDate?: Date | null;
  employeeCode?: string | null;
}> {
  if (userCategory && EXEMPT_USER_CATEGORIES.has(userCategory)) {
    return { expired: false };
  }

  const emp = await prisma.employeeProfile.findFirst({
    where: { userId },
    select: {
      id: true,
      tenantId: true,
      userId: true,
      employeeCode: true,
      category: true,
      employmentType: true,
      contractMonths: true,
      contractEndDate: true,
      contractStatus: true,
      isActive: true,
    },
  });

  if (!emp || isPermanentContract(emp)) {
    return { expired: false };
  }

  if (EXEMPT_USER_CATEGORIES.has(emp.category)) {
    return { expired: false };
  }

  const ownershipAssignment = await prisma.userRoleAssignment.findFirst({
    where: {
      userId,
      isActive: true,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      role: { isOwnership: true, isActive: true },
    },
    select: { id: true },
  });
  if (ownershipAssignment) {
    return { expired: false };
  }

  const expired = isContractExpiredNow(emp, userCategory, false, now);
  if (!expired) {
    return { expired: false };
  }

  // Only mutate DB if not already marked EXPIRED & INACTIVE
  if (emp.isActive || emp.contractStatus !== 'EXPIRED') {
    await prisma.$transaction(async (tx) => {
      await tx.employeeProfile.update({
        where: { id: emp.id },
        data: {
          isActive: false,
          contractStatus: 'EXPIRED',
        },
      });
      await tx.user.update({
        where: { id: emp.userId },
        data: { isActive: false },
      });
      await tx.userSession.updateMany({
        where: { userId: emp.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.employeeContractHistory.updateMany({
        where: { employeeId: emp.id, status: 'ACTIVE' },
        data: { status: 'EXPIRED' },
      });
      await tx.employmentHistory.create({
        data: {
          tenantId: emp.tenantId,
          employeeId: emp.id,
          changeType: 'CONTRACT_EXPIRED',
          effectiveFrom: now,
          isCurrent: false,
          details: {
            notes: 'Employment contract expired automatically; account set to Inactive.',
            contractEndDate: emp.contractEndDate?.toISOString().slice(0, 10) ?? null,
          },
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: emp.tenantId,
          action: 'EMPLOYEE_CONTRACT_EXPIRED',
          entityType: 'EmployeeProfile',
          entityId: emp.id,
          beforeJson: {
            isActive: emp.isActive,
            contractStatus: emp.contractStatus,
          },
          afterJson: {
            isActive: false,
            contractStatus: 'EXPIRED',
            contractEndDate: emp.contractEndDate?.toISOString().slice(0, 10) ?? null,
            dataPreserved: true,
          },
        },
      });
    });
  }

  return {
    expired: true,
    contractEndDate: emp.contractEndDate,
    employeeCode: emp.employeeCode,
  };
}

/**
 * Bulk-syncs any active non-exempt employees in a tenant whose contractEndDate has passed.
 * Preserves all CRM/HRM relational data (Leads, Customers, ServiceCases, Commissions, etc.).
 */
export async function syncExpiredContractsForTenant(
  prisma: PrismaService,
  tenantId: string,
  now: Date = new Date(),
): Promise<number> {
  const todayUtc = getUtcTodayStart(now);
  const candidates = await prisma.employeeProfile.findMany({
    where: {
      tenantId,
      isActive: true,
      employmentType: { not: EmploymentType.PERMANENT },
      contractMonths: { gt: 0 },
      contractEndDate: { lt: todayUtc },
      category: { notIn: Array.from(EXEMPT_USER_CATEGORIES) },
    },
    select: {
      id: true,
      userId: true,
      employeeCode: true,
      contractEndDate: true,
      contractStatus: true,
    },
  });

  if (candidates.length === 0) return 0;

  const candidateUserIds = candidates.map((c) => c.userId);
  const [users, ownerAssignments] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: candidateUserIds } },
      select: { id: true, category: true, deletedAt: true },
    }),
    prisma.userRoleAssignment.findMany({
      where: {
        userId: { in: candidateUserIds },
        isActive: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        role: { isOwnership: true, isActive: true },
      },
      select: { userId: true },
    }),
  ]);

  const ownerUserIds = new Set(ownerAssignments.map((a) => a.userId));
  const exemptUserIds = new Set(
    users
      .filter((u) => u.deletedAt !== null || EXEMPT_USER_CATEGORIES.has(u.category))
      .map((u) => u.id),
  );

  const toExpire = candidates.filter(
    (c) => !ownerUserIds.has(c.userId) && !exemptUserIds.has(c.userId),
  );
  if (toExpire.length === 0) return 0;

  const empIds = toExpire.map((c) => c.id);
  const userIds = toExpire.map((c) => c.userId);

  await prisma.$transaction(async (tx) => {
    await tx.employeeProfile.updateMany({
      where: { id: { in: empIds } },
      data: { isActive: false, contractStatus: 'EXPIRED' },
    });
    await tx.user.updateMany({
      where: { id: { in: userIds } },
      data: { isActive: false },
    });
    await tx.userSession.updateMany({
      where: { userId: { in: userIds }, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.employeeContractHistory.updateMany({
      where: { employeeId: { in: empIds }, status: 'ACTIVE' },
      data: { status: 'EXPIRED' },
    });
    await tx.employmentHistory.createMany({
      data: toExpire.map((c) => ({
        tenantId,
        employeeId: c.id,
        changeType: 'CONTRACT_EXPIRED',
        effectiveFrom: now,
        isCurrent: false,
        details: {
          notes: 'Employment contract expired automatically; account set to Inactive.',
          contractEndDate: c.contractEndDate?.toISOString().slice(0, 10) ?? null,
        },
      })),
    });
    await tx.auditLog.createMany({
      data: toExpire.map((c) => ({
        tenantId,
        action: 'EMPLOYEE_CONTRACT_EXPIRED',
        entityType: 'EmployeeProfile',
        entityId: c.id,
        beforeJson: { isActive: true, contractStatus: c.contractStatus },
        afterJson: {
          isActive: false,
          contractStatus: 'EXPIRED',
          contractEndDate: c.contractEndDate?.toISOString().slice(0, 10) ?? null,
          dataPreserved: true,
        },
      })),
    });
  });

  return toExpire.length;
}
