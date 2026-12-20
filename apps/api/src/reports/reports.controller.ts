import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PermissionAction } from '@fly-foreign/shared';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { resolveResourceScope } from '../rbac/scope.util';

@ApiTags('Business Intelligence & Reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('kpis')
  @RequirePermission('reports', PermissionAction.VIEW)
  async getManagementKpis(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('companyId') companyId?: string,
    @Query('branchId') branchId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const scope = resolveResourceScope(req.user, 'reports', branchId);
    const dateFilter =
      dateFrom || dateTo
        ? {
            ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
            ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
          }
        : undefined;

    const whereCase = {
      tenantId: req.user.tenantId,
      status: { notIn: ['CANCELLED', 'REFUNDED'] },
      NOT: {
        invoices: {
          some: { status: 'REFUNDED' },
          none: { status: { not: 'REFUNDED' }, isCancelled: false },
        },
      },
      ...(companyId ? { companyId } : {}),
      ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
      ...(scope.ownUserIdOnly ? { assignedStaffId: scope.ownUserIdOnly } : {}),
      ...(dateFilter ? { createdAt: dateFilter } : {}),
    };

    const whereInvoice = {
      tenantId: req.user.tenantId,
      isCancelled: false,
      status: { not: 'REFUNDED' },
      ...(companyId ? { companyId } : {}),
      ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
      ...(scope.ownUserIdOnly
        ? { serviceCase: { assignedStaffId: scope.ownUserIdOnly } }
        : {}),
      ...(dateFilter ? { createdAt: dateFilter } : {}),
    };

    const [
      caseAgg,
      invoiceAgg,
      payrollAgg,
      commAgg,
      countryBreakdown,
      branches,
      ownEmp,
    ] = await Promise.all([
      this.prisma.serviceCase.aggregate({
        where: whereCase,
        _sum: { sellingPrice: true, supplierCost: true, profitAmount: true },
        _count: { id: true },
      }),
      this.prisma.invoice.aggregate({
        where: whereInvoice,
        _sum: { totalAmount: true, paidAmount: true },
      }),
      this.prisma.payrollItem.aggregate({
        where: {
          payrollRun: {
            tenantId: req.user.tenantId,
            ...(companyId ? { companyId } : {}),
          },
          policySnapshot: {
            path: ['payoutStatus'],
            equals: 'PAID',
          },
        },
        _sum: { netPayable: true },
      }),
      this.prisma.commissionSnapshot.aggregate({
        where: {
          tenantId: req.user.tenantId,
          ...(companyId ? { companyId } : {}),
          OR: [
            {
              status: 'SETTLED',
              ...(scope.enforcedBranchId
                ? { serviceCase: { branchId: scope.enforcedBranchId } }
                : {}),
            },
            {
              status: 'APPROVED',
              serviceCase: {
                status: { notIn: ['CANCELLED', 'REFUNDED'] },
                NOT: {
                  invoices: {
                    some: { status: 'REFUNDED' },
                    none: { status: { not: 'REFUNDED' }, isCancelled: false },
                  },
                },
                ...(scope.enforcedBranchId
                  ? { branchId: scope.enforcedBranchId }
                  : {}),
              },
            },
          ],
        },
        _sum: { commissionAmt: true },
      }),
      this.prisma.serviceCase.groupBy({
        by: ['destination', 'category'],
        where: whereCase,
        _count: { id: true },
        _sum: { sellingPrice: true, profitAmount: true },
      }),
      this.prisma.branch.findMany({
        where: {
          tenantId: req.user.tenantId,
          deletedAt: null,
          isActive: true,
          ...(scope.enforcedBranchId ? { id: scope.enforcedBranchId } : {}),
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true, code: true, name: true, city: true, isActive: true },
      }),
      this.prisma.employeeProfile.findFirst({
        where: { tenantId: req.user.tenantId, userId: req.user.userId },
        select: { id: true, fullName: true, employeeCode: true },
      }),
    ]);

    let personalCommission = 0;
    if (ownEmp) {
      const pAgg = await this.prisma.commissionSnapshot.aggregate({
        where: { tenantId: req.user.tenantId, beneficiaryId: ownEmp.id },
        _sum: { commissionAmt: true },
      });
      personalCommission = Number(pAgg._sum.commissionAmt ?? 0);
    }

    const totalInvoiced = Number(invoiceAgg._sum.totalAmount ?? 0);
    const totalPaid = Number(invoiceAgg._sum.paidAmount ?? 0);

    return {
      totalRevenue: Number(caseAgg._sum.sellingPrice ?? 0),
      totalSupplierCost: Number(caseAgg._sum.supplierCost ?? 0),
      grossProfit: Number(caseAgg._sum.profitAmount ?? 0),
      totalCases: caseAgg._count.id,
      confirmedCollections: totalPaid,
      outstandingReceivables: Math.max(0, totalInvoiced - totalPaid),
      payrollCost: Number(payrollAgg._sum.netPayable ?? 0),
      commissionCost: Number(commAgg._sum.commissionAmt ?? 0),
      personalCommission,
      viewerCategory: req.user.category,
      enforcedBranchId: scope.enforcedBranchId ?? null,
      branches,
      countryServiceBase: countryBreakdown,
    };
  }
}
