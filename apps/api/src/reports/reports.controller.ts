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
import { resolveOwnStaffIds } from '../finance/finance-accounting.util';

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
    const ownIds = scope.ownUserIdOnly
      ? await resolveOwnStaffIds(this.prisma, req.user.tenantId, scope.ownUserIdOnly)
      : undefined;
    const dateFilter =
      dateFrom || dateTo
        ? {
            ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
            ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
          }
        : undefined;
    const monthFrom = dateFrom ? dateFrom.slice(0, 7) : undefined;
    const monthTo = dateTo ? dateTo.slice(0, 7) : undefined;

    const whereCase = {
      tenantId: req.user.tenantId,
      // Keep refunded cases so gross revenue and genuine non-recoverable supplier costs
      // stay intact; completed refunds are deducted once via refundAgg below.
      status: { notIn: ['CANCELLED'] },
      ...(companyId ? { companyId } : {}),
      ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
      ...(ownIds ? { assignedStaffId: { in: ownIds } } : {}),
      ...(dateFilter ? { createdAt: dateFilter } : {}),
    };

    const whereInvoice = {
      tenantId: req.user.tenantId,
      isCancelled: false,
      status: { notIn: ['REFUNDED', 'CANCELLED'] },
      ...(companyId ? { companyId } : {}),
      ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
      serviceCase: {
        status: { notIn: ['CANCELLED'] },
        ...(ownIds ? { assignedStaffId: { in: ownIds } } : {}),
      },
      ...(dateFilter ? { createdAt: dateFilter } : {}),
    };

    const cancelledInvoices = await this.prisma.invoice.findMany({
      where: {
        tenantId: req.user.tenantId,
        serviceCase: { status: 'CANCELLED' },
      },
      select: { id: true },
    });
    const cancelledInvoiceIds = cancelledInvoices.map((i) => i.id);

    const ownInvoices = ownIds
      ? await this.prisma.invoice.findMany({
          where: {
            tenantId: req.user.tenantId,
            serviceCase: { assignedStaffId: { in: ownIds } },
          },
          select: { id: true },
        })
      : null;
    const ownInvoiceIds = ownInvoices ? ownInvoices.map((i) => i.id) : null;

    const scopedEmployees =
      scope.enforcedBranchId || scope.ownUserIdOnly
        ? await this.prisma.employeeProfile.findMany({
            where: {
              tenantId: req.user.tenantId,
              ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
              ...(scope.ownUserIdOnly ? { userId: scope.ownUserIdOnly } : {}),
            },
            select: { id: true },
          })
        : null;
    const scopedEmployeeIds = scopedEmployees ? scopedEmployees.map((e) => e.id) : null;

    const [
      caseAgg,
      invoiceRows,
      refundRows,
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
      this.prisma.invoice.findMany({
        where: whereInvoice,
        select: { totalAmount: true, paidAmount: true },
      }),
      ownInvoiceIds !== null && ownInvoiceIds.length === 0
        ? Promise.resolve([])
        : this.prisma.creditNote.findMany({
            where: {
              tenantId: req.user.tenantId,
              kind: 'REFUND',
              ...(cancelledInvoiceIds.length > 0
                ? { invoiceId: { notIn: cancelledInvoiceIds } }
                : {}),
              ...(ownInvoiceIds !== null
                ? {
                    invoiceId: {
                      in: ownInvoiceIds.filter((id) => !cancelledInvoiceIds.includes(id)),
                    },
                  }
                : {}),
              ...(companyId ? { companyId } : {}),
              ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
              ...(dateFilter ? { createdAt: dateFilter } : {}),
            },
            select: { invoiceId: true, amount: true },
          }),
      scopedEmployeeIds !== null && scopedEmployeeIds.length === 0
        ? Promise.resolve({ _sum: { netPayable: null } })
        : this.prisma.payrollItem.aggregate({
            where: {
              payrollRun: {
                tenantId: req.user.tenantId,
                ...(companyId ? { companyId } : {}),
                ...(monthFrom || monthTo
                  ? {
                      periodMonth: {
                        ...(monthFrom ? { gte: monthFrom } : {}),
                        ...(monthTo ? { lte: monthTo } : {}),
                      },
                    }
                  : {}),
              },
              ...(scopedEmployeeIds !== null
                ? { employeeId: { in: scopedEmployeeIds } }
                : {}),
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
          ...(dateFilter ? { createdAt: dateFilter } : {}),
          OR: [
            {
              status: 'SETTLED',
              ...(scope.enforcedBranchId || ownIds
                ? {
                    serviceCase: {
                      ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
                      ...(ownIds ? { assignedStaffId: { in: ownIds } } : {}),
                    },
                  }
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
                ...(ownIds ? { assignedStaffId: { in: ownIds } } : {}),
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
          ...(scope.enforcedBranchId ? { id: scope.enforcedBranchId } : {}),
        },
        orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          code: true,
          name: true,
          city: true,
          isActive: true,
          deletedAt: true,
        },
      }),
      this.prisma.employeeProfile.findFirst({
        where: { tenantId: req.user.tenantId, userId: req.user.userId },
        select: { id: true, fullName: true, employeeCode: true },
      }),
    ]);

    const branchCaseCounts = await this.prisma.serviceCase.groupBy({
      by: ['branchId'],
      where: { tenantId: req.user.tenantId },
      _count: { id: true },
    });
    const branchHasCases = new Set(
      branchCaseCounts.filter((r) => r._count.id > 0).map((r) => r.branchId),
    );
    const visibleBranches = branches
      .filter((b) => (b.isActive && !b.deletedAt) || branchHasCases.has(b.id))
      .map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
        city: b.city,
        isActive: b.isActive,
        isArchived: !b.isActive || Boolean(b.deletedAt),
      }));

    let personalCommission = 0;
    if (ownEmp) {
      const pAgg = await this.prisma.commissionSnapshot.aggregate({
        where: {
          tenantId: req.user.tenantId,
          beneficiaryId: ownEmp.id,
          OR: [
            { status: 'SETTLED' },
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
              },
            },
          ],
        },
        _sum: { commissionAmt: true },
      });
      personalCommission = Number(pAgg._sum.commissionAmt ?? 0);
    }

    const totalInvoiced = invoiceRows.reduce((s, i) => s + Number(i.totalAmount ?? 0), 0);
    const totalPaid = invoiceRows.reduce((s, i) => s + Number(i.paidAmount ?? 0), 0);
    const outstandingReceivables = invoiceRows.reduce(
      (s, i) => s + Math.max(0, Number(i.totalAmount ?? 0) - Number(i.paidAmount ?? 0)),
      0,
    );
    const grossRevenue = Number(caseAgg._sum.sellingPrice ?? 0);
    const totalRefunds = refundRows.reduce((s, r) => s + Number(r.amount || 0), 0);
    const totalSupplierCost = Number(caseAgg._sum.supplierCost ?? 0);
    const netRevenue = grossRevenue - totalRefunds;

    // Deduct completed refunds from their matching (destination, category) bucket
    // so dashboard sector donut & CSV export reflect net revenue/profit.
    const refundsByBucket = new Map<string, number>();
    if (refundRows.length > 0) {
      const refInvIds = Array.from(new Set(refundRows.map((r) => r.invoiceId)));
      const refInvs = await this.prisma.invoice.findMany({
        where: { id: { in: refInvIds }, tenantId: req.user.tenantId },
        select: {
          id: true,
          serviceCase: { select: { destination: true, category: true } },
        },
      });
      const invBucket = new Map(
        refInvs.map((inv) => [
          inv.id,
          `${inv.serviceCase?.destination ?? ''}||${inv.serviceCase?.category ?? ''}`,
        ]),
      );
      for (const r of refundRows) {
        const key = invBucket.get(r.invoiceId);
        if (!key) continue;
        refundsByBucket.set(key, (refundsByBucket.get(key) ?? 0) + Number(r.amount || 0));
      }
    }
    const netCountryServiceBase = countryBreakdown.map((row) => {
      const key = `${row.destination ?? ''}||${row.category ?? ''}`;
      const bucketRefund = refundsByBucket.get(key) ?? 0;
      if (bucketRefund === 0) return row;
      const selling = Number(row._sum.sellingPrice ?? 0) - bucketRefund;
      const profit = Number(row._sum.profitAmount ?? 0) - bucketRefund;
      return {
        ...row,
        _sum: {
          ...row._sum,
          sellingPrice: selling.toFixed(2),
          profitAmount: profit.toFixed(2),
        },
      };
    });

    return {
      totalRevenue: netRevenue,
      grossRevenue,
      totalRefunds,
      totalSupplierCost,
      grossProfit: netRevenue - totalSupplierCost,
      totalCases: caseAgg._count.id,
      confirmedCollections: totalPaid,
      outstandingReceivables,
      payrollCost: Number(payrollAgg._sum.netPayable ?? 0),
      commissionCost: Number(commAgg._sum.commissionAmt ?? 0),
      personalCommission,
      viewerCategory: req.user.category,
      enforcedBranchId: scope.enforcedBranchId ?? null,
      branches: visibleBranches,
      countryServiceBase: netCountryServiceBase,
    };
  }
}
