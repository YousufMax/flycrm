import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PermissionAction } from '@fly-foreign/shared';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { FinanceService, JournalLineInput } from './finance.service';

@ApiTags('Finance, Invoicing, Payroll & Commissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('finance')
export class FinanceController {
  constructor(
    private readonly financeService: FinanceService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('journals')
  @RequirePermission('accounting', PermissionAction.CREATE)
  postJournal(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId: string;
      entryDate: string;
      description: string;
      lines: JournalLineInput[];
    },
  ) {
    return this.financeService.postJournalEntry(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }

  @Post('journals/:id/reverse')
  @RequirePermission('accounting', PermissionAction.APPROVE)
  reverseJournal(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { reason: string },
  ) {
    return this.financeService.reverseJournalEntry(
      req.user.tenantId,
      req.user.userId,
      id,
      body.reason,
    );
  }

  @Get('invoices')
  @RequirePermission('invoices', PermissionAction.VIEW)
  listInvoices(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.prisma.invoice.findMany({
      where: { tenantId: req.user.tenantId },
      include: {
        serviceCase: {
          include: {
            customer: {
              select: {
                id: true,
                customerCode: true,
                barcodeCode: true,
                customerType: true,
                title: true,
                fullName: true,
                countryCode: true,
                phone: true,
                whatsappNumber: true,
                email: true,
                presentAddress: true,
                city: true,
                country: true,
              },
            },
            applicants: { include: { applicant: true } },
          },
        },
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Post('invoices')
  @RequirePermission('invoices', PermissionAction.CREATE)
  async createInvoice(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId?: string;
      branchId?: string;
      serviceCaseId: string;
      invoiceType?: string;
      applicantId?: string;
      subtotal: string;
      discount?: string;
      taxAmount?: string;
      paidAmount?: string;
      currency?: string;
      consultantName?: string;
      ceoName?: string;
      officeAdminName?: string;
    },
  ) {
    const sc = await this.prisma.serviceCase.findFirst({
      where: { id: body.serviceCaseId, tenantId: req.user.tenantId },
    });
    const companyId = body.companyId || sc?.companyId;
    const branchId = body.branchId || sc?.branchId;
    if (!companyId || !branchId) {
      throw new Error('Company or Branch not found for ServiceCase');
    }

    const sub = new Prisma.Decimal(body.subtotal);
    const disc = new Prisma.Decimal(body.discount ?? '0');
    const tax = new Prisma.Decimal(body.taxAmount ?? '0');
    const paid = new Prisma.Decimal(body.paidAmount ?? '0');
    const total = sub.sub(disc).add(tax);
    const invoiceNumber = `FF-INV-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;

    return this.prisma.invoice.create({
      data: {
        tenantId: req.user.tenantId,
        companyId,
        branchId,
        invoiceNumber,
        invoiceType: body.invoiceType ?? 'MAIN',
        serviceCaseId: body.serviceCaseId,
        applicantId: body.applicantId,
        subtotal: sub,
        discount: disc,
        taxAmount: tax,
        totalAmount: total,
        paidAmount: paid,
        currency: body.currency ?? 'BDT',
        status: paid.gte(total) && total.gt(0) ? 'PAID' : paid.gt(0) ? 'PARTIALLY_PAID' : 'ISSUED',
        consultantName: body.consultantName ?? req.user.username,
        ceoName: body.ceoName ?? 'CEO — Fly Foreign',
        officeAdminName: body.officeAdminName ?? 'Office Admin / Authority',
        qrVerifyToken: randomUUID(),
        issuedAt: new Date(),
      },
    });
  }

  @Post('invoices/:id/payment-slip')
  @RequirePermission('invoices', PermissionAction.CREATE)
  uploadPaymentSlip(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { dataUrl: string },
  ) {
    return this.financeService.uploadInvoicePaymentSlip(
      req.user.tenantId,
      req.user.userId,
      id,
      body.dataUrl,
    );
  }

  @Post('payments')
  @RequirePermission('invoices', PermissionAction.CREATE)
  recordPayment(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId: string;
      invoiceId: string;
      idempotencyKey: string;
      method: string;
      amount: string;
      currency?: string;
      exchangeRate?: string;
      referenceNo?: string;
    },
  ) {
    return this.financeService.recordIdempotentPayment(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }

  @Get('payroll')
  @RequirePermission('payroll', PermissionAction.VIEW)
  listPayrollRuns(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.prisma.payrollRun.findMany({
      where: { tenantId: req.user.tenantId },
      include: { items: true },
      orderBy: { periodMonth: 'desc' },
    });
  }

  @Get('commissions')
  @RequirePermission('commissions', PermissionAction.VIEW)
  listCommissions(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.prisma.commissionSnapshot.findMany({
      where: { tenantId: req.user.tenantId },
      include: { serviceCase: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Post('commissions/split')
  @RequirePermission('commissions', PermissionAction.CREATE)
  recordCommissionSplit(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId: string;
      serviceCaseId: string;
      baseAmount: string;
      splits: Array<{
        employeeId: string;
        roleLabel?: string;
        basisType: 'PERCENTAGE' | 'FIXED';
        rateOrAmount: string;
      }>;
    },
  ) {
    return this.financeService.recordCommissionSplit(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }
}

@ApiTags('Public QR Verification')
@Controller('finance/verify')
export class PublicFinanceVerifyController {
  constructor(private readonly financeService: FinanceService) {}

  @Get(':token')
  verifyQrToken(@Param('token') token: string) {
    return this.financeService.verifyInvoiceQrToken(token);
  }
}
