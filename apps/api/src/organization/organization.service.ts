import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class OrganizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listCompanies(tenantId: string) {
    return this.prisma.company.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        branches: { where: { deletedAt: null } },
        _count: { select: { departments: true, designations: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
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
        primaryColor: data.primaryColor ?? '#0f172a',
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
    },
  ) {
    const company = await this.prisma.company.findFirst({
      where: { id: data.companyId, tenantId, deletedAt: null },
    });
    if (!company) {
      throw new NotFoundException('Company not found in current tenant');
    }

    const branch = await this.prisma.branch.create({
      data: {
        tenantId,
        companyId: company.id,
        code: data.code.toUpperCase(),
        name: data.name,
        country: data.country,
        city: data.city,
        address: data.address,
        timezone: data.timezone ?? 'Asia/Dhaka',
      },
    });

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
    return this.prisma.branch.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        ...(companyId ? { companyId } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async listBranches(tenantId: string, companyId?: string) {
    return this.prisma.branch.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(companyId ? { companyId } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async updateBranch(
    tenantId: string,
    actorId: string,
    branchId: string,
    data: {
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
    const updated = await this.prisma.branch.update({
      where: { id: branchId },
      data,
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'BRANCH_UPDATED',
      entityType: 'Branch',
      entityId: branchId,
      beforeJson: existing,
      afterJson: updated,
    });
    return updated;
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
    const department = await this.prisma.department.create({
      data: {
        tenantId,
        companyId: company.id,
        code: data.code.toUpperCase(),
        name: data.name,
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
}
