import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { resolveResourceScope } from '../rbac/scope.util';

export interface BranchCustomizationConfig {
  branchType: string;
  managerEmployeeId: string | null;
  managerName: string | null;
  contactPhone: string;
  whatsappNumber: string;
  contactEmail: string;
  customInvoicePrefix: string;
  receiptFooterNote: string;
  monthlyRevenueTarget: number;
  officeStartTime: string;
  officeEndTime: string;
  breakMinutes: number;
  graceMinutes: number;
  weeklyHoliday: string;
  enabledCategories: string[];
  allowWalkInQueue: boolean;
  autoAssignRoundRobin: boolean;
  allowBranchDiscountOverride: boolean;
  requirePassportCustodyPhoto: boolean;
}

const BRANCH_CONFIG_SETTING_KEY = 'BRANCH_CUSTOM_CONFIGS';

const DEFAULT_BRANCH_CUSTOMIZATION: BranchCustomizationConfig = {
  branchType: 'Regional Branch',
  managerEmployeeId: null,
  managerName: null,
  contactPhone: '',
  whatsappNumber: '',
  contactEmail: '',
  customInvoicePrefix: '',
  receiptFooterNote: 'Thank you for choosing us.',
  monthlyRevenueTarget: 500000,
  officeStartTime: '10:00',
  officeEndTime: '20:00',
  breakMinutes: 60,
  graceMinutes: 15,
  weeklyHoliday: 'FRIDAY',
  enabledCategories: ['ALL'],
  allowWalkInQueue: true,
  autoAssignRoundRobin: false,
  allowBranchDiscountOverride: true,
  requirePassportCustodyPhoto: true,
};

@Injectable()
export class OrganizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private async getBranchCustomMap(
    tenantId: string,
  ): Promise<Record<string, Partial<BranchCustomizationConfig>>> {
    const setting = await this.prisma.systemSetting.findUnique({
      where: {
        tenantId_settingKey: {
          tenantId,
          settingKey: BRANCH_CONFIG_SETTING_KEY,
        },
      },
    });
    if (!setting || !setting.valueJson || typeof setting.valueJson !== 'object' || Array.isArray(setting.valueJson)) {
      return {};
    }
    return setting.valueJson as Record<string, Partial<BranchCustomizationConfig>>;
  }

  async listCompanies(tenantId: string) {
    const companies = await this.prisma.company.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        branches: { where: { deletedAt: null } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const [deptCounts, desigCounts] = await Promise.all([
      this.prisma.department.groupBy({
        by: ['companyId'],
        where: { tenantId, deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.designation.groupBy({
        by: ['companyId'],
        where: { tenantId, deletedAt: null },
        _count: { _all: true },
      }),
    ]);

    const deptMap = new Map(deptCounts.map((d) => [d.companyId, d._count._all]));
    const desigMap = new Map(desigCounts.map((d) => [d.companyId, d._count._all]));

    return companies.map((c) => ({
      ...c,
      _count: {
        departments: deptMap.get(c.id) ?? 0,
        designations: desigMap.get(c.id) ?? 0,
      },
    }));
  }

  async createCompany(
    tenantId: string,
    actorId: string,
    data: {
      code: string;
      legalName: string;
      brandName: string;
      baseCurrency?: string;
      taxRegistrationNo?: string;
      invoicePrefix?: string;
      primaryColor?: string;
    },
  ) {
    const company = await this.prisma.company.create({
      data: {
        tenantId,
        code: data.code.toUpperCase(),
        legalName: data.legalName,
        brandName: data.brandName,
        baseCurrency: data.baseCurrency ?? 'BDT',
        taxRegistrationNo: data.taxRegistrationNo,
        invoicePrefix: data.invoicePrefix ?? 'INV',
        primaryColor: data.primaryColor ?? '#E2136E',
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'COMPANY_CREATED',
      entityType: 'Company',
      entityId: company.id,
      afterJson: company,
    });

    return company;
  }

  async updateCompany(
    tenantId: string,
    actorId: string,
    companyId: string,
    data: {
      legalName?: string;
      brandName?: string;
      baseCurrency?: string;
      taxRegistrationNo?: string | null;
      invoicePrefix?: string;
      primaryColor?: string;
      logoUrl?: string | null;
    },
  ) {
    const existing = await this.prisma.company.findFirst({
      where: { id: companyId, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Company not found');
    }

    const updated = await this.prisma.company.update({
      where: { id: companyId },
      data: {
        ...(data.legalName !== undefined ? { legalName: data.legalName.trim() } : {}),
        ...(data.brandName !== undefined ? { brandName: data.brandName.trim() } : {}),
        ...(data.baseCurrency !== undefined ? { baseCurrency: data.baseCurrency.trim().toUpperCase() } : {}),
        ...(data.taxRegistrationNo !== undefined
          ? { taxRegistrationNo: data.taxRegistrationNo?.trim() || null }
          : {}),
        ...(data.invoicePrefix !== undefined ? { invoicePrefix: data.invoicePrefix.trim().toUpperCase() } : {}),
        ...(data.primaryColor !== undefined ? { primaryColor: data.primaryColor.trim() } : {}),
        ...(data.logoUrl !== undefined ? { logoUrl: data.logoUrl } : {}),
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'COMPANY_UPDATED',
      entityType: 'Company',
      entityId: companyId,
      beforeJson: existing,
      afterJson: updated,
    });

    return updated;
  }

  async createBranch(
    tenantId: string,
    actorId: string,
    data: {
      companyId: string;
      code: string;
      name: string;
      country: string;
      city: string;
      address: string;
      timezone?: string;
      customization?: Partial<BranchCustomizationConfig>;
    },
  ) {
    const company = await this.prisma.company.findFirst({
      where: { id: data.companyId, tenantId, deletedAt: null },
    });
    if (!company) {
      throw new NotFoundException('Company not found in current tenant');
    }

    const cleanCode = data.code.trim().toUpperCase();
    const dup = await this.prisma.branch.findFirst({
      where: { companyId: company.id, code: cleanCode },
    });
    if (dup) {
      if (dup.deletedAt) {
        const revived = await this.prisma.branch.update({
          where: { id: dup.id },
          data: {
            name: data.name.trim(),
            country: data.country.trim(),
            city: data.city.trim(),
            address: data.address.trim(),
            timezone: data.timezone?.trim() || 'Asia/Dhaka',
            isActive: true,
            deletedAt: null,
          },
        });
        if (data.customization) {
          await this.updateBranchCustomization(tenantId, actorId, revived.id, data.customization);
        }
        return revived;
      }
      throw new ConflictException(`Branch code "${cleanCode}" already exists.`);
    }

    const branch = await this.prisma.branch.create({
      data: {
        tenantId,
        companyId: company.id,
        code: cleanCode,
        name: data.name.trim(),
        country: data.country.trim(),
        city: data.city.trim(),
        address: data.address.trim(),
        timezone: data.timezone?.trim() || 'Asia/Dhaka',
      },
    });

    if (data.customization) {
      await this.updateBranchCustomization(tenantId, actorId, branch.id, data.customization);
    }

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'BRANCH_CREATED',
      entityType: 'Branch',
      entityId: branch.id,
      afterJson: branch,
    });

    return branch;
  }

  async listBranchesPublic(companyId?: string) {
    const firstTenant = await this.prisma.tenant.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!firstTenant) return [];
    return this.prisma.branch.findMany({
      where: {
        tenantId: firstTenant.id,
        deletedAt: null,
        isActive: true,
        ...(companyId ? { companyId } : {}),
      },
      select: {
        id: true,
        companyId: true,
        code: true,
        name: true,
        city: true,
        country: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async listBranches(
    tenantId: string,
    companyId?: string,
    user?: AuthenticatedUser,
  ) {
    const isPrivileged = !user || Boolean(user.isOwnership) || user.category === 'SUPER_ADMIN';
    const canViewOrgDetails =
      isPrivileged ||
      (user.permissions ?? []).some(
        (p) =>
          ['organization', 'branches', '*'].includes(p.resource) &&
          p.action === 'VIEW',
      );
    const canViewFinancials =
      isPrivileged ||
      (user.permissions ?? []).some(
        (p) =>
          ['reports', 'finance', 'accounting', 'accounts', '*'].includes(p.resource) &&
          p.action === 'VIEW',
      );

    // Determine branch restriction for non-global users
    let restrictedBranchId: string | undefined;
    if (!isPrivileged && user) {
      const orgScope = resolveResourceScope(user, 'organization');
      const crmScope = resolveResourceScope(user, 'crm');
      const finScope = resolveResourceScope(user, 'finance');
      const hasAnyGlobal = orgScope.isGlobal || crmScope.isGlobal || finScope.isGlobal;
      if (!hasAnyGlobal) {
        restrictedBranchId =
          orgScope.enforcedBranchId ?? crmScope.enforcedBranchId ?? finScope.enforcedBranchId;
        if (!restrictedBranchId) {
          const ownEmp = await this.prisma.employeeProfile.findFirst({
            where: { tenantId, userId: user.userId },
            select: { branchId: true },
          });
          restrictedBranchId = ownEmp?.branchId;
        }
      }
    }

    const branches = await this.prisma.branch.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(companyId ? { companyId } : {}),
        ...(restrictedBranchId ? { id: restrictedBranchId } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });

    if (branches.length === 0) return [];

    // Users without organization/branches VIEW permission only get minimal dropdown fields
    // (no staff counts, case counts, revenue targets, or internal branch management settings)
    if (!canViewOrgDetails) {
      return branches.map((b) => ({
        id: b.id,
        tenantId: b.tenantId,
        companyId: b.companyId,
        code: b.code,
        name: b.name,
        country: b.country,
        city: b.city,
        address: b.address,
        timezone: b.timezone,
        isActive: b.isActive,
      }));
    }

    const branchIds = branches.map((b) => b.id);
    const [empStats, caseStats, policies, customMap, employees] = await Promise.all([
      this.prisma.employeeProfile.groupBy({
        by: ['branchId'],
        where: { tenantId, branchId: { in: branchIds }, isActive: true },
        _count: { _all: true },
      }),
      this.prisma.serviceCase.groupBy({
        by: ['branchId'],
        where: { tenantId, branchId: { in: branchIds } },
        _count: { _all: true },
        _sum: { sellingPrice: true, profitAmount: true },
      }),
      this.prisma.attendancePolicy.findMany({
        where: { tenantId, branchId: { in: branchIds }, isActive: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.getBranchCustomMap(tenantId),
      this.prisma.employeeProfile.findMany({
        where: { tenantId, isActive: true },
        select: { id: true, fullName: true, employeeCode: true, position: true },
      }),
    ]);

    const empCountMap = new Map(empStats.map((e) => [e.branchId, e._count._all]));
    const caseStatMap = new Map(
      caseStats.map((c) => [
        c.branchId,
        {
          caseCount: c._count._all,
          revenue: Number(c._sum.sellingPrice ?? 0),
          profit: Number(c._sum.profitAmount ?? 0),
        },
      ]),
    );
    const policyMap = new Map<string, (typeof policies)[number]>();
    for (const p of policies) {
      if (p.branchId && !policyMap.has(p.branchId)) {
        policyMap.set(p.branchId, p);
      }
    }
    const empLookup = new Map(employees.map((e) => [e.id, e]));

    return branches.map((b) => {
      const saved = customMap[b.id] ?? {};
      const policy = policyMap.get(b.id);
      const isHead =
        b.code.includes('MAIN') ||
        b.code.includes('HQ') ||
        b.name.toLowerCase().includes('head office');

      const managerEmp = saved.managerEmployeeId ? empLookup.get(saved.managerEmployeeId) : undefined;
      const customization: BranchCustomizationConfig = {
        ...DEFAULT_BRANCH_CUSTOMIZATION,
        branchType: saved.branchType || (isHead ? 'Head Office' : 'Regional Branch'),
        customInvoicePrefix: saved.customInvoicePrefix ?? `FF-${b.code.replace(/[^A-Z0-9]/gi, '').slice(0, 5).toUpperCase()}`,
        ...saved,
        managerName: managerEmp ? managerEmp.fullName : (saved.managerName ?? null),
        officeStartTime: policy?.officeStartTime ?? saved.officeStartTime ?? DEFAULT_BRANCH_CUSTOMIZATION.officeStartTime,
        officeEndTime: policy?.officeEndTime ?? saved.officeEndTime ?? DEFAULT_BRANCH_CUSTOMIZATION.officeEndTime,
        breakMinutes: policy?.breakMinutes ?? saved.breakMinutes ?? DEFAULT_BRANCH_CUSTOMIZATION.breakMinutes,
        graceMinutes: policy?.graceMinutes ?? saved.graceMinutes ?? DEFAULT_BRANCH_CUSTOMIZATION.graceMinutes,
        weeklyHoliday: policy?.weeklyHoliday ?? saved.weeklyHoliday ?? DEFAULT_BRANCH_CUSTOMIZATION.weeklyHoliday,
        enabledCategories:
          Array.isArray(saved.enabledCategories) && saved.enabledCategories.length > 0
            ? saved.enabledCategories
            : ['ALL'],
      };

      const cs = caseStatMap.get(b.id) ?? { caseCount: 0, revenue: 0, profit: 0 };

      return {
        ...b,
        staffCount: empCountMap.get(b.id) ?? 0,
        caseCount: cs.caseCount,
        revenue: canViewFinancials ? cs.revenue : 0,
        profit: canViewFinancials ? cs.profit : 0,
        customization,
      };
    });
  }

  async updateBranch(
    tenantId: string,
    actorId: string,
    branchId: string,
    data: {
      code?: string;
      name?: string;
      country?: string;
      city?: string;
      address?: string;
      timezone?: string;
      isActive?: boolean;
    },
  ) {
    const existing = await this.prisma.branch.findFirst({
      where: { id: branchId, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Branch not found');
    }

    let nextCode: string | undefined;
    if (data.code && data.code.trim().toUpperCase() !== existing.code) {
      nextCode = data.code.trim().toUpperCase();
      const dup = await this.prisma.branch.findFirst({
        where: {
          companyId: existing.companyId,
          code: nextCode,
          id: { not: branchId },
        },
      });
      if (dup) {
        throw new ConflictException(`Branch code "${nextCode}" is already used by another branch.`);
      }
    }

    const updated = await this.prisma.branch.update({
      where: { id: branchId },
      data: {
        ...(nextCode ? { code: nextCode } : {}),
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.country !== undefined ? { country: data.country.trim() } : {}),
        ...(data.city !== undefined ? { city: data.city.trim() } : {}),
        ...(data.address !== undefined ? { address: data.address.trim() } : {}),
        ...(data.timezone !== undefined ? { timezone: data.timezone.trim() } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action:
        data.isActive !== undefined && data.isActive !== existing.isActive
          ? data.isActive
            ? 'BRANCH_ACTIVATED'
            : 'BRANCH_TURNED_OFF'
          : 'BRANCH_UPDATED',
      entityType: 'Branch',
      entityId: branchId,
      beforeJson: existing,
      afterJson: updated,
    });
    return updated;
  }

  async setBranchStatus(
    tenantId: string,
    actorId: string,
    branchId: string,
    isActive: boolean,
  ) {
    const existing = await this.prisma.branch.findFirst({
      where: { id: branchId, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Branch not found');
    }

    const updated = await this.prisma.branch.update({
      where: { id: branchId },
      data: { isActive: Boolean(isActive) },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: updated.isActive ? 'BRANCH_ACTIVATED' : 'BRANCH_TURNED_OFF',
      entityType: 'Branch',
      entityId: branchId,
      beforeJson: { isActive: existing.isActive },
      afterJson: { isActive: updated.isActive },
    });

    return updated;
  }

  async updateBranchCustomization(
    tenantId: string,
    actorId: string,
    branchId: string,
    payload: Partial<BranchCustomizationConfig>,
  ) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, tenantId, deletedAt: null },
    });
    if (!branch) {
      throw new NotFoundException('Branch not found');
    }

    const currentMap = await this.getBranchCustomMap(tenantId);
    const prevBranchCfg = currentMap[branchId] ?? {};

    let resolvedManagerName = payload.managerName ?? prevBranchCfg.managerName ?? null;
    if (payload.managerEmployeeId) {
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { id: payload.managerEmployeeId, tenantId },
        select: { fullName: true },
      });
      if (emp) resolvedManagerName = emp.fullName;
    } else if (payload.managerEmployeeId === null) {
      resolvedManagerName = null;
    }

    // Strip undefined keys (class-transformer DTO instances include omitted optional keys as `undefined`)
    const cleanPayload: Partial<BranchCustomizationConfig> = {};
    for (const [key, val] of Object.entries(payload ?? {})) {
      if (val !== undefined) {
        (cleanPayload as Record<string, unknown>)[key] = val;
      }
    }

    if (cleanPayload.contactEmail !== undefined) {
      const cleanEmail = String(cleanPayload.contactEmail ?? '').trim();
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
        throw new BadRequestException('Enter a valid branch email address.');
      }
      cleanPayload.contactEmail = cleanEmail;
    }
    if (cleanPayload.contactPhone !== undefined) {
      cleanPayload.contactPhone = String(cleanPayload.contactPhone ?? '').trim().slice(0, 40);
    }

    const mergedCfg: BranchCustomizationConfig = {
      ...DEFAULT_BRANCH_CUSTOMIZATION,
      ...prevBranchCfg,
      ...cleanPayload,
      managerName: resolvedManagerName,
      officeStartTime: String(
        cleanPayload.officeStartTime ?? prevBranchCfg.officeStartTime ?? DEFAULT_BRANCH_CUSTOMIZATION.officeStartTime,
      ).slice(0, 10),
      officeEndTime: String(
        cleanPayload.officeEndTime ?? prevBranchCfg.officeEndTime ?? DEFAULT_BRANCH_CUSTOMIZATION.officeEndTime,
      ).slice(0, 10),
      monthlyRevenueTarget:
        cleanPayload.monthlyRevenueTarget !== undefined
          ? Math.max(0, Number(cleanPayload.monthlyRevenueTarget) || 0)
          : (prevBranchCfg.monthlyRevenueTarget ?? DEFAULT_BRANCH_CUSTOMIZATION.monthlyRevenueTarget),
      breakMinutes:
        cleanPayload.breakMinutes !== undefined
          ? Math.max(0, Math.min(240, Number(cleanPayload.breakMinutes) || 0))
          : (prevBranchCfg.breakMinutes ?? DEFAULT_BRANCH_CUSTOMIZATION.breakMinutes),
      graceMinutes:
        cleanPayload.graceMinutes !== undefined
          ? Math.max(0, Math.min(120, Number(cleanPayload.graceMinutes) || 0))
          : (prevBranchCfg.graceMinutes ?? DEFAULT_BRANCH_CUSTOMIZATION.graceMinutes),
      weeklyHoliday: String(cleanPayload.weeklyHoliday ?? prevBranchCfg.weeklyHoliday ?? 'FRIDAY').slice(0, 20),
      enabledCategories:
        Array.isArray(cleanPayload.enabledCategories) && cleanPayload.enabledCategories.length > 0
          ? cleanPayload.enabledCategories
          : (prevBranchCfg.enabledCategories ?? ['ALL']),
    };

    const nextMap = {
      ...currentMap,
      [branchId]: mergedCfg,
    };

    await this.prisma.systemSetting.upsert({
      where: {
        tenantId_settingKey: {
          tenantId,
          settingKey: BRANCH_CONFIG_SETTING_KEY,
        },
      },
      update: {
        valueJson: nextMap as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
      create: {
        tenantId,
        settingKey: BRANCH_CONFIG_SETTING_KEY,
        valueJson: nextMap as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    // Synchronize branch-level AttendancePolicy so HR & Attendance modules honor branch shift customization
    const existingPolicy = await this.prisma.attendancePolicy.findFirst({
      where: { tenantId, companyId: branch.companyId, branchId: branch.id, isActive: true },
      orderBy: { createdAt: 'desc' },
    });

    if (existingPolicy) {
      await this.prisma.attendancePolicy.update({
        where: { id: existingPolicy.id },
        data: {
          officeStartTime: mergedCfg.officeStartTime.slice(0, 10),
          officeEndTime: mergedCfg.officeEndTime.slice(0, 10),
          breakMinutes: mergedCfg.breakMinutes,
          graceMinutes: mergedCfg.graceMinutes,
          weeklyHoliday: mergedCfg.weeklyHoliday.slice(0, 20),
        },
      });
    } else {
      await this.prisma.attendancePolicy.create({
        data: {
          tenantId,
          companyId: branch.companyId,
          branchId: branch.id,
          name: `${branch.name} Shift Policy`,
          officeStartTime: mergedCfg.officeStartTime.slice(0, 10),
          officeEndTime: mergedCfg.officeEndTime.slice(0, 10),
          breakMinutes: mergedCfg.breakMinutes,
          graceMinutes: mergedCfg.graceMinutes,
          weeklyHoliday: mergedCfg.weeklyHoliday.slice(0, 20),
          effectiveFrom: new Date(),
          isActive: true,
        },
      });
    }

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'BRANCH_CUSTOMIZATION_UPDATED',
      entityType: 'Branch',
      entityId: branchId,
      beforeJson: prevBranchCfg,
      afterJson: mergedCfg,
    });

    return { branchId, customization: mergedCfg };
  }

  async deleteBranch(
    tenantId: string,
    actorId: string,
    branchId: string,
    reassignToBranchId?: string,
  ) {
    const existing = await this.prisma.branch.findFirst({
      where: { id: branchId, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Branch not found');
    }

    const otherBranches = await this.prisma.branch.findMany({
      where: {
        tenantId,
        companyId: existing.companyId,
        deletedAt: null,
        id: { not: branchId },
      },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
    });
    if (otherBranches.length === 0) {
      throw new BadRequestException(
        'At least one branch must remain in the organization. Create another branch before deleting this one.',
      );
    }

    const targetBranch =
      (reassignToBranchId
        ? otherBranches.find((b) => b.id === reassignToBranchId)
        : undefined) ?? otherBranches[0];

    const result = await this.prisma.$transaction(async (tx) => {
      const empTransferred = await tx.employeeProfile.updateMany({
        where: { tenantId, branchId },
        data: { branchId: targetBranch.id },
      });

      await tx.employeeOnboarding.updateMany({
        where: { tenantId, branchId },
        data: { branchId: targetBranch.id },
      });

      await tx.customer.updateMany({
        where: { tenantId, assignedBranchId: branchId },
        data: { assignedBranchId: targetBranch.id },
      });

      await tx.lead.updateMany({
        where: { tenantId, branchId },
        data: { branchId: targetBranch.id },
      });

      await tx.serviceCase.updateMany({
        where: { tenantId, branchId },
        data: { branchId: targetBranch.id },
      });

      await tx.invoice.updateMany({
        where: { tenantId, branchId },
        data: { branchId: targetBranch.id },
      });

      await tx.creditNote.updateMany({
        where: { tenantId, branchId },
        data: { branchId: targetBranch.id },
      });

      await tx.attendanceRecord.updateMany({
        where: { tenantId, branchId },
        data: { branchId: targetBranch.id },
      });

      await tx.userRoleAssignment.updateMany({
        where: { companyId: existing.companyId, branchId },
        data: { branchId: targetBranch.id },
      });

      await tx.attendancePolicy.updateMany({
        where: { tenantId, branchId },
        data: { isActive: false },
      });

      const deleted = await tx.branch.update({
        where: { id: branchId },
        data: { isActive: false, deletedAt: new Date() },
      });

      return {
        deleted,
        reassignedStaffCount: empTransferred.count,
      };
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'BRANCH_DELETED',
      entityType: 'Branch',
      entityId: branchId,
      beforeJson: existing,
      afterJson: {
        ...result.deleted,
        reassignedStaffCount: result.reassignedStaffCount,
        targetBranchId: targetBranch.id,
        targetBranchName: targetBranch.name,
      },
    });

    return {
      deleted: true,
      archived: true,
      id: branchId,
      reassignedStaffCount: result.reassignedStaffCount,
      targetBranchId: targetBranch.id,
      targetBranchName: targetBranch.name,
    };
  }

  async listDepartments(tenantId: string, companyId: string) {
    return this.prisma.department.findMany({
      where: { tenantId, companyId, deletedAt: null },
      orderBy: { name: 'asc' },
    });
  }

  async createDepartment(
    tenantId: string,
    actorId: string,
    data: { companyId: string; code: string; name: string },
  ) {
    const company = await this.prisma.company.findFirst({
      where: { id: data.companyId, tenantId, deletedAt: null },
    });
    if (!company) {
      throw new NotFoundException('Company not found in current tenant');
    }
    const cleanCode = data.code.trim().toUpperCase();
    const dup = await this.prisma.department.findFirst({
      where: { companyId: company.id, code: cleanCode },
    });
    if (dup) {
      if (dup.deletedAt) {
        return this.prisma.department.update({
          where: { id: dup.id },
          data: { name: data.name.trim(), isActive: true, deletedAt: null },
        });
      }
      throw new ConflictException(`Department code "${cleanCode}" already exists.`);
    }

    const department = await this.prisma.department.create({
      data: {
        tenantId,
        companyId: company.id,
        code: cleanCode,
        name: data.name.trim(),
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DEPARTMENT_CREATED',
      entityType: 'Department',
      entityId: department.id,
      afterJson: department,
    });
    return department;
  }

  async updateDepartment(
    tenantId: string,
    actorId: string,
    id: string,
    data: { name?: string; code?: string; isActive?: boolean },
  ) {
    const existing = await this.prisma.department.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Department not found');
    }

    const updated = await this.prisma.department.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.code !== undefined ? { code: data.code.trim().toUpperCase() } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DEPARTMENT_UPDATED',
      entityType: 'Department',
      entityId: id,
      beforeJson: existing,
      afterJson: updated,
    });
    return updated;
  }

  async deleteDepartment(tenantId: string, actorId: string, id: string) {
    const existing = await this.prisma.department.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Department not found');
    }
    const archived = await this.prisma.department.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date() },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DEPARTMENT_ARCHIVED',
      entityType: 'Department',
      entityId: id,
      beforeJson: existing,
      afterJson: archived,
    });
    return { archived: true, id };
  }

  async listDesignations(tenantId: string, companyId: string) {
    return this.prisma.designation.findMany({
      where: { tenantId, companyId, deletedAt: null },
      orderBy: [{ level: 'asc' }, { title: 'asc' }],
    });
  }

  async createDesignation(
    tenantId: string,
    actorId: string,
    data: { companyId: string; code: string; title: string; level?: number },
  ) {
    const company = await this.prisma.company.findFirst({
      where: { id: data.companyId, tenantId, deletedAt: null },
    });
    if (!company) {
      throw new NotFoundException('Company not found in current tenant');
    }
    const cleanCode = data.code.trim().toUpperCase();
    const dup = await this.prisma.designation.findFirst({
      where: { companyId: company.id, code: cleanCode },
    });
    if (dup) {
      if (dup.deletedAt) {
        return this.prisma.designation.update({
          where: { id: dup.id },
          data: {
            title: data.title.trim(),
            level: data.level ?? 1,
            isActive: true,
            deletedAt: null,
          },
        });
      }
      throw new ConflictException(`Designation code "${cleanCode}" already exists.`);
    }

    const designation = await this.prisma.designation.create({
      data: {
        tenantId,
        companyId: company.id,
        code: cleanCode,
        title: data.title.trim(),
        level: Math.max(1, Math.min(10, Number(data.level) || 1)),
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DESIGNATION_CREATED',
      entityType: 'Designation',
      entityId: designation.id,
      afterJson: designation,
    });
    return designation;
  }

  async updateDesignation(
    tenantId: string,
    actorId: string,
    id: string,
    data: { title?: string; code?: string; level?: number; isActive?: boolean },
  ) {
    const existing = await this.prisma.designation.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Designation not found');
    }

    const updated = await this.prisma.designation.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title.trim() } : {}),
        ...(data.code !== undefined ? { code: data.code.trim().toUpperCase() } : {}),
        ...(data.level !== undefined ? { level: Math.max(1, Math.min(10, Number(data.level) || 1)) } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DESIGNATION_UPDATED',
      entityType: 'Designation',
      entityId: id,
      beforeJson: existing,
      afterJson: updated,
    });
    return updated;
  }

  async deleteDesignation(tenantId: string, actorId: string, id: string) {
    const existing = await this.prisma.designation.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Designation not found');
    }
    const archived = await this.prisma.designation.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date() },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DESIGNATION_ARCHIVED',
      entityType: 'Designation',
      entityId: id,
      beforeJson: existing,
      afterJson: archived,
    });
    return { archived: true, id };
  }
}
