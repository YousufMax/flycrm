import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PermissionAction } from '@fly-foreign/shared';
import { Prisma } from '@prisma/client';
import { randomBytes, randomUUID } from 'crypto';
import { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { resolveResourceScope } from '../rbac/scope.util';
import { FinanceService, JournalLineInput } from './finance.service';

@ApiTags('Finance, Invoicing, Payroll & Commissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('finance')
export class FinanceController {
  constructor(
    private readonly financeService: FinanceService,
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  @Get('journals')
  @RequirePermission('accounting', PermissionAction.VIEW)
  listJournals(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.prisma.journalEntry.findMany({
      where: { tenantId: req.user.tenantId },
      include: {
        lines: { include: { account: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Post('quick-entry')
  @RequirePermission('accounting', PermissionAction.CREATE)
  async postQuickIncomeExpense(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      kind: 'INCOME' | 'EXPENSE';
      category: string;
      method?: string;
      amount: string;
      entryDate?: string;
      description?: string;
    },
  ) {
    const amt = new Prisma.Decimal(body.amount || '0');
    if (amt.lte(0)) {
      throw new BadRequestException('Amount must be greater than zero.');
    }
    const branch = await this.prisma.branch.findFirst({
      where: { tenantId: req.user.tenantId },
    });
    if (!branch) throw new NotFoundException('No company/branch found.');
    const companyId = branch.companyId;

    const methodLabel = (body.method || 'CASH').trim().toUpperCase();
    const cashCode = `1010-${methodLabel.replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'CASH'}`;
    const catClean = (body.category || 'General').trim();
    const catSlug =
      catClean
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 12) || 'GEN';
    const targetCode = body.kind === 'INCOME' ? `4000-${catSlug}` : `5000-${catSlug}`;
    const targetType = body.kind === 'INCOME' ? 'REVENUE' : 'EXPENSE';

    const [cashAcc, targetAcc] = await Promise.all([
      this.prisma.account.upsert({
        where: { companyId_code: { companyId, code: cashCode } },
        update: {},
        create: {
          tenantId: req.user.tenantId,
          companyId,
          code: cashCode,
          name: `${methodLabel} Account`,
          type: 'ASSET',
        },
      }),
      this.prisma.account.upsert({
        where: { companyId_code: { companyId, code: targetCode } },
        update: {},
        create: {
          tenantId: req.user.tenantId,
          companyId,
          code: targetCode,
          name: catClean,
          type: targetType,
        },
      }),
    ]);

    const lines: JournalLineInput[] =
      body.kind === 'INCOME'
        ? [
            { accountId: cashAcc.id, debit: amt.toString(), credit: '0' },
            { accountId: targetAcc.id, debit: '0', credit: amt.toString() },
          ]
        : [
            { accountId: targetAcc.id, debit: amt.toString(), credit: '0' },
            { accountId: cashAcc.id, debit: '0', credit: amt.toString() },
          ];

    return this.financeService.postJournalEntry(
      req.user.tenantId,
      req.user.userId,
      {
        companyId,
        entryDate: body.entryDate || new Date().toISOString().slice(0, 10),
        description: `[${body.kind}] ${catClean} (${methodLabel})${body.description ? ` — ${body.description.trim()}` : ''}`,
        lines,
      },
    );
  }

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
  listInvoices(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('branchId') branchId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const scope = resolveResourceScope(req.user, 'invoices', branchId);
    return this.prisma.invoice.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
        ...(scope.ownUserIdOnly
          ? { serviceCase: { assignedStaffId: scope.ownUserIdOnly } }
          : {}),
        ...(dateFrom || dateTo
          ? {
              createdAt: {
                ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
                ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
              },
            }
          : {}),
      },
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
  async listPayrollRuns(@Req() req: Request & { user: AuthenticatedUser }) {
    const [runs, employees] = await Promise.all([
      this.prisma.payrollRun.findMany({
        where: { tenantId: req.user.tenantId },
        include: { items: true },
        orderBy: { periodMonth: 'desc' },
      }),
      this.prisma.employeeProfile.findMany({
        where: { tenantId: req.user.tenantId },
        select: { id: true, fullName: true, employeeCode: true, position: true },
      }),
    ]);
    const empMap = new Map(employees.map((e) => [e.id, e]));
    return runs.map((r) => ({
      ...r,
      items: r.items.map((it) => ({
        ...it,
        employee: empMap.get(it.employeeId) ?? null,
      })),
    }));
  }

  @Post('payroll/generate')
  @RequirePermission('payroll', PermissionAction.CREATE)
  async generatePayrollRun(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      periodMonth: string;
      customBonus?: string;
      customBonusTitle?: string;
      customDeduction?: string;
      customDeductionTitle?: string;
      autoApprove?: boolean;
    },
  ) {
    const month = (body.periodMonth || new Date().toISOString().slice(0, 7)).slice(0, 7);
    const branch = await this.prisma.branch.findFirst({
      where: { tenantId: req.user.tenantId },
    });
    if (!branch) throw new NotFoundException('No company configured');
    const companyId = branch.companyId;

    const existing = await this.prisma.payrollRun.findUnique({
      where: { companyId_periodMonth: { companyId, periodMonth: month } },
    });
    if (existing && (existing.status === 'APPROVED' || existing.status === 'LOCKED')) {
      throw new BadRequestException(`Payroll for ${month} is already ${existing.status}.`);
    }
    if (existing) {
      await this.prisma.payrollRun.delete({ where: { id: existing.id } });
    }

    const employees = await this.prisma.employeeProfile.findMany({
      where: { tenantId: req.user.tenantId, isActive: true },
    });
    const bonus = new Prisma.Decimal(body.customBonus || '0');
    const deduct = new Prisma.Decimal(body.customDeduction || '0');

    let totalNet = new Prisma.Decimal(0);
    const itemPayloads = employees.map((emp) => {
      const basic = emp.basicSalary ?? new Prisma.Decimal(0);
      const allow = (emp.allowancesTotal ?? new Prisma.Decimal(0)).add(bonus);
      const net = Prisma.Decimal.max(
        new Prisma.Decimal(0),
        basic.add(allow).sub(deduct),
      );
      totalNet = totalNet.add(net);
      return {
        employeeId: emp.id,
        basicSalary: basic,
        performanceAllowance: allow,
        advanceDeduction: deduct,
        netPayable: net,
        policySnapshot: {
          customBonusTitle: body.customBonusTitle || null,
          customBonus: bonus.toString(),
          customDeductionTitle: body.customDeductionTitle || null,
          customDeduction: deduct.toString(),
        },
      };
    });

    return this.prisma.payrollRun.create({
      data: {
        tenantId: req.user.tenantId,
        companyId,
        periodMonth: month,
        status: body.autoApprove ? 'APPROVED' : 'DRAFT',
        totalNetPay: totalNet,
        ...(body.autoApprove
          ? { approvedBy: req.user.userId, approvedAt: new Date() }
          : {}),
        items: { create: itemPayloads },
      },
      include: { items: true },
    });
  }

  @Patch('payroll/:id/approve')
  @RequirePermission('payroll', PermissionAction.EDIT)
  async approvePayrollRun(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    const run = await this.prisma.payrollRun.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!run) throw new NotFoundException('Payroll run not found');
    return this.prisma.payrollRun.update({
      where: { id: run.id },
      data: {
        status: 'APPROVED',
        approvedBy: req.user.userId,
        approvedAt: new Date(),
      },
    });
  }

  @Get('commissions')
  @RequirePermission('commissions', PermissionAction.VIEW)
  async listCommissions(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('branchId') branchId?: string,
  ) {
    const scope = resolveResourceScope(req.user, 'commissions', branchId);
    let ownEmpProfileId: string | undefined;
    if (scope.ownUserIdOnly) {
      const ep = await this.prisma.employeeProfile.findFirst({
        where: { tenantId: req.user.tenantId, userId: scope.ownUserIdOnly },
        select: { id: true },
      });
      ownEmpProfileId = ep?.id ?? scope.ownUserIdOnly;
    }

    const [list, employees] = await Promise.all([
      this.prisma.commissionSnapshot.findMany({
        where: {
          tenantId: req.user.tenantId,
          ...(scope.enforcedBranchId
            ? { serviceCase: { branchId: scope.enforcedBranchId } }
            : {}),
          ...(ownEmpProfileId ? { beneficiaryId: ownEmpProfileId } : {}),
        },
        include: { serviceCase: true },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.employeeProfile.findMany({
        where: { tenantId: req.user.tenantId },
        select: { id: true, fullName: true, employeeCode: true, position: true },
      }),
    ]);
    const empMap = new Map(employees.map((e) => [e.id, e]));
    return list.map((c) => ({
      ...c,
      employee: empMap.get(c.beneficiaryId) ?? null,
    }));
  }

  @Patch('commissions/:id/settle')
  @RequirePermission('commissions', PermissionAction.EDIT)
  async settleCommission(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    const snap = await this.prisma.commissionSnapshot.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!snap) throw new NotFoundException('Commission record not found');
    return this.prisma.commissionSnapshot.update({
      where: { id: snap.id },
      data: { status: 'SETTLED' },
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

  @Get('credit-notes')
  @RequirePermission('invoices', PermissionAction.VIEW)
  listCreditNotes(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.prisma.creditNote.findMany({
      where: { tenantId: req.user.tenantId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Post('invoices/:id/refund')
  @RequirePermission('invoices', PermissionAction.APPROVE)
  async processRefundOrCreditNote(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      kind?: 'REFUND' | 'CREDIT_NOTE' | 'ADJUSTMENT';
      method?: string;
      amount: string;
      reason: string;
    },
  ) {
    const amt = new Prisma.Decimal(body.amount || '0');
    if (amt.lte(0)) {
      throw new BadRequestException('Refund / Credit Note amount must be positive.');
    }
    if (!body.reason || !body.reason.trim()) {
      throw new BadRequestException('A clear audit reason is required for refunds or credit notes.');
    }
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const kind = body.kind ?? 'REFUND';
    const method = (body.method || 'CASH').trim().toUpperCase();
    const cnNum = `FF-CN-${new Date().getFullYear()}-${randomBytes(3).toString('hex').toUpperCase()}`;

    if (kind === 'REFUND' && amt.gt(invoice.paidAmount)) {
      throw new BadRequestException(
        `Refund amount (${amt.toFixed(2)}) cannot exceed confirmed paid amount (${invoice.paidAmount.toFixed(2)}).`,
      );
    }
    if (kind !== 'REFUND' && amt.gt(invoice.totalAmount)) {
      throw new BadRequestException(
        `Credit note amount (${amt.toFixed(2)}) cannot exceed invoice total (${invoice.totalAmount.toFixed(2)}).`,
      );
    }

    const [refundAcc, cashAcc] = await Promise.all([
      this.prisma.account.upsert({
        where: { companyId_code: { companyId: invoice.companyId, code: '4900-REFUNDS' } },
        update: {},
        create: {
          tenantId: req.user.tenantId,
          companyId: invoice.companyId,
          code: '4900-REFUNDS',
          name: 'Sales Refunds & Credit Notes',
          type: 'EXPENSE',
        },
      }),
      this.prisma.account.upsert({
        where: { companyId_code: { companyId: invoice.companyId, code: `1010-${method.slice(0, 8) || 'CASH'}` } },
        update: {},
        create: {
          tenantId: req.user.tenantId,
          companyId: invoice.companyId,
          code: `1010-${method.slice(0, 8) || 'CASH'}`,
          name: `${method} Account`,
          type: 'ASSET',
        },
      }),
    ]);

    const result = await this.prisma.$transaction(async (tx) => {
      const cn = await tx.creditNote.create({
        data: {
          tenantId: req.user.tenantId,
          companyId: invoice.companyId,
          branchId: invoice.branchId,
          creditNoteNumber: cnNum,
          invoiceId: invoice.id,
          kind,
          method,
          amount: amt,
          reason: body.reason.trim(),
          createdById: req.user.userId,
        },
      });

      const nextPaid =
        kind === 'REFUND'
          ? Prisma.Decimal.max(new Prisma.Decimal(0), invoice.paidAmount.sub(amt))
          : invoice.paidAmount;
      const nextTotal =
        kind === 'REFUND'
          ? invoice.totalAmount
          : Prisma.Decimal.max(new Prisma.Decimal(0), invoice.totalAmount.sub(amt));

      const nextStatus =
        kind === 'REFUND' && nextPaid.isZero()
          ? 'REFUNDED'
          : nextPaid.gte(nextTotal) && nextTotal.gt(0)
            ? 'PAID'
            : nextPaid.gt(0)
              ? 'PARTIALLY_PAID'
              : 'ISSUED';

      const updatedInvoice = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          paidAmount: nextPaid,
          totalAmount: nextTotal,
          status: nextStatus,
        },
      });

      return { creditNote: cn, invoice: updatedInvoice };
    });

    await this.financeService.postJournalEntry(req.user.tenantId, req.user.userId, {
      companyId: invoice.companyId,
      entryDate: new Date().toISOString().slice(0, 10),
      description: `[${kind}] ${cnNum} on ${invoice.invoiceNumber} — ${body.reason.trim()}`,
      lines: [
        { accountId: refundAcc.id, debit: amt.toString(), credit: '0' },
        { accountId: cashAcc.id, debit: '0', credit: amt.toString() },
      ],
    });

    await this.auditService.log({
      tenantId: req.user.tenantId,
      actorId: req.user.userId,
      action: 'INVOICE_REFUND_OR_CREDIT_NOTE',
      entityType: 'Invoice',
      entityId: invoice.id,
      afterJson: { creditNoteNumber: cnNum, kind, amount: amt.toFixed(2), reason: body.reason },
    });

    return result;
  }

  @Get('statements')
  @RequirePermission('accounting', PermissionAction.VIEW)
  async getFinancialStatements(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('branchId') branchId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const scope = resolveResourceScope(req.user, 'accounting', branchId);
    const dateFilter =
      dateFrom || dateTo
        ? {
            ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
            ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
          }
        : undefined;

    const [branches, cases, invoices, payments, creditNotes, journals, commissions] =
      await Promise.all([
        this.prisma.branch.findMany({
          where: {
            tenantId: req.user.tenantId,
            ...(scope.enforcedBranchId ? { id: scope.enforcedBranchId } : {}),
          },
        }),
        this.prisma.serviceCase.findMany({
          where: {
            tenantId: req.user.tenantId,
            ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
        }),
        this.prisma.invoice.findMany({
          where: {
            tenantId: req.user.tenantId,
            isCancelled: false,
            ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
        }),
        this.prisma.payment.findMany({
          where: {
            tenantId: req.user.tenantId,
            ...(scope.enforcedBranchId
              ? { invoice: { branchId: scope.enforcedBranchId } }
              : {}),
            ...(dateFilter ? { receivedAt: dateFilter } : {}),
          },
        }),
        this.prisma.creditNote.findMany({
          where: {
            tenantId: req.user.tenantId,
            ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
        }),
        this.prisma.journalEntry.findMany({
          where: {
            tenantId: req.user.tenantId,
            status: 'POSTED',
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
          include: { lines: { include: { account: true } } },
        }),
        this.prisma.commissionSnapshot.findMany({
          where: {
            tenantId: req.user.tenantId,
            ...(scope.enforcedBranchId
              ? { serviceCase: { branchId: scope.enforcedBranchId } }
              : {}),
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
          include: { serviceCase: { select: { branchId: true } } },
        }),
      ]);

    const methodTotals: Record<string, number> = {
      CASH: 0,
      BANK: 0,
      MOBILE_BANKING: 0,
      CARD: 0,
      OTHER: 0,
    };
    const todayStr = new Date().toISOString().slice(0, 10);
    let dailyCollections = 0;

    for (const p of payments) {
      const m = (p.method || 'CASH').toUpperCase();
      const val = Number(p.amount || 0);
      if (m in methodTotals) methodTotals[m] += val;
      else methodTotals.OTHER += val;
      if (new Date(p.receivedAt).toISOString().slice(0, 10) === todayStr) {
        dailyCollections += val;
      }
    }

    let glOtherIncome = 0;
    let glOperatingExpenses = 0;
    for (const j of journals) {
      for (const l of j.lines) {
        if (l.account.type === 'REVENUE') {
          glOtherIncome += Number(l.credit || 0) - Number(l.debit || 0);
        } else if (l.account.type === 'EXPENSE') {
          glOperatingExpenses += Number(l.debit || 0) - Number(l.credit || 0);
        }
      }
    }

    const totalSalesRevenue = cases.reduce(
      (s, c) => s + Number(c.sellingPrice || 0),
      0,
    );
    const totalSupplierCost = cases.reduce(
      (s, c) => s + Number(c.supplierCost || 0),
      0,
    );
    const totalInvoiced = invoices.reduce(
      (s, i) => s + Number(i.totalAmount || 0),
      0,
    );
    const totalCollected = invoices.reduce(
      (s, i) => s + Number(i.paidAmount || 0),
      0,
    );
    const totalRefunds = creditNotes.reduce(
      (s, cn) => s + Number(cn.amount || 0),
      0,
    );
    const totalCommissions = commissions.reduce(
      (s, c) => s + Number(c.commissionAmt || 0),
      0,
    );

    const grossProfit = totalSalesRevenue - totalSupplierCost;
    const netProfit =
      grossProfit + glOtherIncome - glOperatingExpenses - totalCommissions;

    const branchReports = branches.map((b) => {
      const bCases = cases.filter((c) => c.branchId === b.id);
      const bInvs = invoices.filter((i) => i.branchId === b.id);
      const bComms = commissions.filter((c) => c.serviceCase?.branchId === b.id);
      const bRefunds = creditNotes.filter((cn) => cn.branchId === b.id);

      const rev = bCases.reduce((s, c) => s + Number(c.sellingPrice || 0), 0);
      const sup = bCases.reduce((s, c) => s + Number(c.supplierCost || 0), 0);
      const invTot = bInvs.reduce((s, i) => s + Number(i.totalAmount || 0), 0);
      const invPaid = bInvs.reduce((s, i) => s + Number(i.paidAmount || 0), 0);
      const commTot = bComms.reduce((s, c) => s + Number(c.commissionAmt || 0), 0);
      const refTot = bRefunds.reduce((s, r) => s + Number(r.amount || 0), 0);

      return {
        branchId: b.id,
        branchCode: b.code,
        branchName: b.name,
        city: b.city,
        caseCount: bCases.length,
        revenue: rev,
        supplierCost: sup,
        grossProfit: rev - sup,
        invoiced: invTot,
        collected: invPaid,
        outstandingDue: Math.max(0, invTot - invPaid),
        commissions: commTot,
        refunds: refTot,
        netBranchContribution: rev - sup - commTot - refTot,
      };
    });

    return {
      profitAndLoss: {
        totalSalesRevenue,
        glOtherIncome,
        totalSupplierCost,
        grossProfit,
        glOperatingExpenses,
        totalCommissions,
        totalRefunds,
        netProfit,
      },
      cashAndBank: {
        cashCollection: methodTotals.CASH,
        bankCollection: methodTotals.BANK,
        mobileBankingCollection: methodTotals.MOBILE_BANKING,
        cardCollection: methodTotals.CARD,
        otherCollection: methodTotals.OTHER,
        dailyCollections,
        totalInvoiced,
        totalCollected,
        outstandingReceivables: Math.max(0, totalInvoiced - totalCollected),
      },
      branchReports,
    };
  }

  @Post('print-log')
  @RequirePermission('invoices', PermissionAction.VIEW)
  async recordPrintEvent(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      entityType: string;
      entityId?: string;
      documentNumber: string;
      copyLabel: string;
    },
  ) {
    await this.auditService.log({
      tenantId: req.user.tenantId,
      actorId: req.user.userId,
      action: 'DOCUMENT_PRINTED',
      entityType: body.entityType || 'Invoice',
      entityId: body.entityId,
      afterJson: {
        documentNumber: body.documentNumber,
        copyLabel: body.copyLabel,
        printedBy: req.user.username,
        printedAt: new Date().toISOString(),
      },
    });
    return { logged: true };
  }

  @Get('print-log')
  @RequirePermission('invoices', PermissionAction.VIEW)
  listPrintHistory(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.prisma.auditLog.findMany({
      where: { tenantId: req.user.tenantId, action: 'DOCUMENT_PRINTED' },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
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
