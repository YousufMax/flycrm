import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PermissionAction } from '@fly-foreign/shared';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';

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
  ) {
    const whereTenant = {
      tenantId: req.user.tenantId,
      ...(companyId ? { companyId } : {}),
    };

    const [caseAgg, invoiceAgg, payrollAgg, commAgg, countryBreakdown] =
      await Promise.all([
        this.prisma.serviceCase.aggregate({
          where: whereTenant,
          _sum: { sellingPrice: true, supplierCost: true, profitAmount: true },
          _count: { id: true },
        }),
        this.prisma.invoice.aggregate({
          where: whereTenant,
          _sum: { totalAmount: true, paidAmount: true },
        }),
        this.prisma.payrollRun.aggregate({
          where: { ...whereTenant, status: { in: ['APPROVED', 'LOCKED'] } },
          _sum: { totalNetPay: true },
        }),
        this.prisma.commissionSnapshot.aggregate({
          where: { ...whereTenant, status: { in: ['APPROVED', 'SETTLED'] } },
          _sum: { commissionAmt: true },
        }),
        this.prisma.serviceCase.groupBy({
          by: ['destination', 'category'],
          where: whereTenant,
          _count: { id: true },
          _sum: { sellingPrice: true, profitAmount: true },
        }),
      ]);

    const totalInvoiced = Number(invoiceAgg._sum.totalAmount ?? 0);
    const totalPaid = Number(invoiceAgg._sum.paidAmount ?? 0);

    return {
      totalRevenue: Number(caseAgg._sum.sellingPrice ?? 0),
      totalSupplierCost: Number(caseAgg._sum.supplierCost ?? 0),
      grossProfit: Number(caseAgg._sum.profitAmount ?? 0),
      totalCases: caseAgg._count.id,
      outstandingReceivables: Math.max(0, totalInvoiced - totalPaid),
      payrollCost: Number(payrollAgg._sum.totalNetPay ?? 0),
      commissionCost: Number(commAgg._sum.commissionAmt ?? 0),
      countryServiceBase: countryBreakdown,
    };
  }
}
