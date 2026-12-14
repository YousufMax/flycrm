import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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

  @Get('ledger-categories')
  @RequirePermission('income_expenses', PermissionAction.VIEW)
  async getLedgerCategories(@Req() req: Request & { user: AuthenticatedUser }) {
    const defaultExpense = [
      'Office Rent',
      'Electricity & Internet',
      'Staff Salary & Bonus',
      'Marketing & Ads',
      'Embassy / Vendor Payment',
      'Office Supplies & Printing',
      'Staff Refreshment',
      'Transport & Courier',
      'Maintenance & Repairs',
      'Software & Server',
    ];
    const defaultIncome = [
      'Consultancy Fee',
      'Document Attestation',
      'Express Processing Fee',
      'Commission Received',
      'Service Charge',
    ];
    const setting = await this.prisma.systemSetting.findUnique({
      where: {
        tenantId_settingKey: {
          tenantId: req.user.tenantId,
          settingKey: 'FINANCE_LEDGER_CATEGORIES',
        },
      },
    });
    const saved = (setting?.valueJson ?? {}) as {
      expenseCategories?: string[];
      incomeCategories?: string[];
    };
    return {
      expenseCategories:
        Array.isArray(saved.expenseCategories) && saved.expenseCategories.length > 0
          ? saved.expenseCategories
          : defaultExpense,
      incomeCategories:
        Array.isArray(saved.incomeCategories) && saved.incomeCategories.length > 0
          ? saved.incomeCategories
          : defaultIncome,
    };
  }

  @Post('ledger-categories')
  @RequirePermission('accounting', PermissionAction.CREATE)
  async saveLedgerCategories(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      expenseCategories: string[];
      incomeCategories: string[];
    },
  ) {
    const cleanList = (arr: unknown) =>
      Array.from(
        new Set(
          (Array.isArray(arr) ? arr : [])
            .map((x) => String(x || '').trim())
            .filter((x) => x.length >= 2 && x.toUpperCase() !== 'CUSTOM'),
        ),
      );
    const valueJson = {
      expenseCategories: cleanList(body.expenseCategories),
      incomeCategories: cleanList(body.incomeCategories),
    };
    await this.prisma.systemSetting.upsert({
      where: {
        tenantId_settingKey: {
          tenantId: req.user.tenantId,
          settingKey: 'FINANCE_LEDGER_CATEGORIES',
        },
      },
      update: {
        valueJson: valueJson as unknown as Prisma.InputJsonValue,
        updatedById: req.user.userId,
      },
      create: {
        tenantId: req.user.tenantId,
        settingKey: 'FINANCE_LEDGER_CATEGORIES',
        valueJson: valueJson as unknown as Prisma.InputJsonValue,
        updatedById: req.user.userId,
      },
    });
    return valueJson;
  }

  @Get('journals')
  @RequirePermission('income_expenses', PermissionAction.VIEW)
  async listJournals(@Req() req: Request & { user: AuthenticatedUser }) {
    const canSeePayroll =
      Boolean(req.user.isOwnership) ||
      (req.user.permissions ?? []).some(
        (p) =>
          (p.resource === 'payroll' || p.resource === 'finance' || p.resource === '*') &&
          p.action === PermissionAction.VIEW,
      );
    const list = await this.prisma.journalEntry.findMany({
      where: { tenantId: req.user.tenantId },
      include: {
        lines: { include: { account: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
    if (canSeePayroll) return list;
    // Protect coworker salary privacy in read-only expense transparency view
    return list.filter(
      (j) =>
        !String(j.description || '').toLowerCase().includes('staff salary payout') &&
        !(j.lines ?? []).some((l) => l.account?.code === '5000-SALARY'),
    );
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
      branchId?: string;
      saveCustomCategory?: boolean;
    },
  ) {
    const amt = new Prisma.Decimal(body.amount || '0');
    if (amt.lte(0)) {
      throw new BadRequestException('Amount must be greater than zero.');
    }
    const branch =
      (body.branchId
        ? await this.prisma.branch.findFirst({
            where: { id: body.branchId, tenantId: req.user.tenantId, deletedAt: null },
          })
        : null) ??
      (await this.prisma.branch.findFirst({
        where: { tenantId: req.user.tenantId, deletedAt: null },
        orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
      }));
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
    const entryKind = body.kind === 'INCOME' ? 'INCOME' : 'EXPENSE';
    const targetCode = entryKind === 'INCOME' ? `4000-${catSlug}` : `5000-${catSlug}`;
    const targetType = entryKind === 'INCOME' ? 'REVENUE' : 'EXPENSE';

    if (body.saveCustomCategory && catClean.length >= 2) {
      const current = await this.getLedgerCategories(req);
      if (entryKind === 'EXPENSE' && !current.expenseCategories.includes(catClean)) {
        await this.saveLedgerCategories(req, {
          expenseCategories: [...current.expenseCategories, catClean],
          incomeCategories: current.incomeCategories,
        });
      } else if (entryKind === 'INCOME' && !current.incomeCategories.includes(catClean)) {
        await this.saveLedgerCategories(req, {
          expenseCategories: current.expenseCategories,
          incomeCategories: [...current.incomeCategories, catClean],
        });
      }
    }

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
      entryKind === 'INCOME'
        ? [
            { accountId: cashAcc.id, debit: amt.toString(), credit: '0' },
            { accountId: targetAcc.id, debit: '0', credit: amt.toString() },
          ]
        : [
            { accountId: targetAcc.id, debit: amt.toString(), credit: '0' },
            { accountId: cashAcc.id, debit: '0', credit: amt.toString() },
          ];

    const branchTag = branch.code ? `[${branch.code}] ` : '';

    return this.financeService.postJournalEntry(
      req.user.tenantId,
      req.user.userId,
      {
        companyId,
        entryDate: body.entryDate || new Date().toISOString().slice(0, 10),
        description: `[${entryKind}] ${branchTag}${catClean} (${methodLabel})${body.description ? ` — ${body.description.trim()}` : ''}`,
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
  async listInvoices(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('branchId') branchId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const scope = resolveResourceScope(req.user, 'invoices', branchId);
    const [invoices, branches] = await Promise.all([
      this.prisma.invoice.findMany({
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
      }),
      this.prisma.branch.findMany({
        where: { tenantId: req.user.tenantId },
        select: { id: true, name: true, code: true, address: true },
      }),
    ]);
    const branchMap = new Map(branches.map((b) => [b.id, b]));
    return invoices.map((inv) => ({
      ...inv,
      branch: inv.branchId ? branchMap.get(inv.branchId) ?? null : null,
    }));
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

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.invoice.create({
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
      if (paid.gt(0)) {
        await tx.payment.create({
          data: {
            tenantId: req.user.tenantId,
            companyId,
            invoiceId: created.id,
            idempotencyKey: `INV-INIT-${created.id}`,
            method: 'CASH',
            amount: paid,
            currency: body.currency ?? 'BDT',
            exchangeRate: new Prisma.Decimal(1),
            referenceNo: 'INITIAL-ADVANCE',
            receivedById: req.user.userId,
          },
        });
      }
      return created;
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

  @Patch('invoices/:id')
  @RequirePermission('invoices', PermissionAction.EDIT)
  async updateInvoice(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      subtotal?: string | number;
      discount?: string | number;
      taxAmount?: string | number;
      totalAmount?: string | number;
      paidAmount?: string | number;
      branchId?: string;
      invoiceType?: string;
      consultantName?: string;
      isCancelled?: boolean;
    },
  ) {
    const existing = await this.prisma.invoice.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Invoice not found');
    }

    const sub =
      body.subtotal !== undefined
        ? new Prisma.Decimal(body.subtotal)
        : existing.subtotal;
    const disc =
      body.discount !== undefined
        ? new Prisma.Decimal(body.discount)
        : existing.discount;
    const tax =
      body.taxAmount !== undefined
        ? new Prisma.Decimal(body.taxAmount)
        : existing.taxAmount;
    const total =
      body.totalAmount !== undefined
        ? new Prisma.Decimal(body.totalAmount)
        : sub.sub(disc).add(tax);
    const paid =
      body.paidAmount !== undefined
        ? new Prisma.Decimal(body.paidAmount)
        : existing.paidAmount;
    const cancelled = body.isCancelled ?? existing.isCancelled;
    const nextStatus = cancelled
      ? 'CANCELLED'
      : paid.gte(total) && total.gt(0)
        ? 'PAID'
        : paid.gt(0)
          ? 'PARTIALLY_PAID'
          : 'ISSUED';

    const updated = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.update({
        where: { id: existing.id },
        data: {
          subtotal: sub,
          discount: disc,
          taxAmount: tax,
          totalAmount: total,
          paidAmount: paid,
          branchId: body.branchId ?? existing.branchId,
          invoiceType: body.invoiceType ?? existing.invoiceType,
          consultantName: body.consultantName ?? existing.consultantName,
          isCancelled: cancelled,
          status: nextStatus,
        },
      });

      // Sync parent ServiceCase pricing & advancePayment if this is the MAIN invoice
      if (
        existing.invoiceType === 'MAIN' &&
        (body.subtotal !== undefined ||
          body.discount !== undefined ||
          body.totalAmount !== undefined ||
          body.paidAmount !== undefined)
      ) {
        const sc = await tx.serviceCase.findFirst({
          where: { id: existing.serviceCaseId, tenantId: req.user.tenantId },
        });
        if (sc) {
          await tx.serviceCase.update({
            where: { id: sc.id },
            data: {
              regularPrice: sub,
              discount: disc,
              sellingPrice: total,
              advancePayment: paid,
              profitAmount: total.sub(sc.supplierCost),
            },
          });
        }
      }
      await tx.auditLog.create({
        data: {
          tenantId: req.user.tenantId,
          actorId: req.user.userId,
          action: 'INVOICE_UPDATED',
          entityType: 'Invoice',
          entityId: existing.id,
          beforeJson: {
            subtotal: existing.subtotal.toString(),
            discount: existing.discount.toString(),
            totalAmount: existing.totalAmount.toString(),
            paidAmount: existing.paidAmount.toString(),
            status: existing.status,
          },
          afterJson: {
            subtotal: sub.toString(),
            discount: disc.toString(),
            totalAmount: total.toString(),
            paidAmount: paid.toString(),
            status: nextStatus,
          },
        },
      });
      return inv;
    });
    return updated;
  }

  @Patch('payments/:id')
  @RequirePermission('invoices', PermissionAction.EDIT)
  async updatePayment(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      amount?: string | number;
      method?: string;
      referenceNo?: string | null;
    },
  ) {
    const existing = await this.prisma.payment.findFirst({
      where: { id, tenantId: req.user.tenantId },
      include: { invoice: true },
    });
    if (!existing) {
      throw new NotFoundException('Payment record not found');
    }

    const nextAmt =
      body.amount !== undefined
        ? new Prisma.Decimal(body.amount)
        : existing.amount;
    if (nextAmt.lt(0)) {
      throw new BadRequestException('Payment amount cannot be negative');
    }

    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.update({
        where: { id: existing.id },
        data: {
          amount: nextAmt,
          method: body.method ?? existing.method,
          referenceNo:
            body.referenceNo !== undefined
              ? body.referenceNo
              : existing.referenceNo,
        },
      });

      const delta = nextAmt.sub(existing.amount);
      const rawPaid = existing.invoice.paidAmount.add(delta);
      const totalPaid = rawPaid.lt(0) ? new Prisma.Decimal(0) : rawPaid;
      const total = existing.invoice.totalAmount;
      const nextStatus = existing.invoice.isCancelled
        ? 'CANCELLED'
        : totalPaid.gte(total) && total.gt(0)
          ? 'PAID'
          : totalPaid.gt(0)
            ? 'PARTIALLY_PAID'
            : 'ISSUED';

      await tx.invoice.update({
        where: { id: existing.invoiceId },
        data: { paidAmount: totalPaid, status: nextStatus },
      });

      if (existing.invoice.invoiceType === 'MAIN') {
        await tx.serviceCase.update({
          where: { id: existing.invoice.serviceCaseId },
          data: { advancePayment: totalPaid },
        });
      }

      await tx.auditLog.create({
        data: {
          tenantId: req.user.tenantId,
          actorId: req.user.userId,
          action: 'PAYMENT_UPDATED',
          entityType: 'Payment',
          entityId: existing.id,
          beforeJson: {
            amount: existing.amount.toString(),
            method: existing.method,
            referenceNo: existing.referenceNo,
          },
          afterJson: {
            amount: nextAmt.toString(),
            method: payment.method,
            referenceNo: payment.referenceNo,
            invoicePaidAmount: totalPaid.toString(),
          },
        },
      });

      return { payment, invoicePaidAmount: totalPaid, invoiceStatus: nextStatus };
    });
  }

  @Delete('payments/:id')
  @RequirePermission('invoices', PermissionAction.DELETE)
  async deletePayment(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    const existing = await this.prisma.payment.findFirst({
      where: { id, tenantId: req.user.tenantId },
      include: { invoice: true },
    });
    if (!existing) {
      throw new NotFoundException('Payment record not found');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.payment.delete({ where: { id: existing.id } });
      const rawPaid = existing.invoice.paidAmount.sub(existing.amount);
      const totalPaid = rawPaid.lt(0) ? new Prisma.Decimal(0) : rawPaid;
      const total = existing.invoice.totalAmount;
      const nextStatus = existing.invoice.isCancelled
        ? 'CANCELLED'
        : totalPaid.gte(total) && total.gt(0)
          ? 'PAID'
          : totalPaid.gt(0)
            ? 'PARTIALLY_PAID'
            : 'ISSUED';

      await tx.invoice.update({
        where: { id: existing.invoiceId },
        data: { paidAmount: totalPaid, status: nextStatus },
      });

      if (existing.invoice.invoiceType === 'MAIN') {
        await tx.serviceCase.update({
          where: { id: existing.invoice.serviceCaseId },
          data: { advancePayment: totalPaid },
        });
      }

      await tx.auditLog.create({
        data: {
          tenantId: req.user.tenantId,
          actorId: req.user.userId,
          action: 'PAYMENT_DELETED',
          entityType: 'Payment',
          entityId: existing.id,
          beforeJson: {
            amount: existing.amount.toString(),
            method: existing.method,
            referenceNo: existing.referenceNo,
          },
          afterJson: {
            invoicePaidAmount: totalPaid.toString(),
            invoiceStatus: nextStatus,
          },
        },
      });

      return { deleted: true, invoicePaidAmount: totalPaid, invoiceStatus: nextStatus };
    });
  }

  @Get('payroll')
  @RequirePermission('payroll', PermissionAction.VIEW)
  async listPayrollRuns(@Req() req: Request & { user: AuthenticatedUser }) {
    const [runs, employees, branches] = await Promise.all([
      this.prisma.payrollRun.findMany({
        where: { tenantId: req.user.tenantId },
        include: { items: true },
        orderBy: { periodMonth: 'desc' },
      }),
      this.prisma.employeeProfile.findMany({
        where: { tenantId: req.user.tenantId },
        select: {
          id: true,
          fullName: true,
          employeeCode: true,
          position: true,
          branchId: true,
        },
      }),
      this.prisma.branch.findMany({
        where: { tenantId: req.user.tenantId },
        select: { id: true, name: true, code: true, address: true },
      }),
    ]);
    const branchMap = new Map(branches.map((b) => [b.id, b]));
    const empMap = new Map(
      employees.map((e) => [
        e.id,
        {
          ...e,
          branch: e.branchId ? branchMap.get(e.branchId) ?? null : null,
        },
      ]),
    );
    return runs.map((r) => ({
      ...r,
      items: r.items.map((it) => ({
        ...it,
        employee: empMap.get(it.employeeId) ?? null,
      })),
    }));
  }

  @Get('benefits')
  @RequirePermission('payroll', PermissionAction.VIEW)
  async listBiWeeklyBenefits(@Req() req: Request & { user: AuthenticatedUser }) {
    const rows = await this.prisma.benefitClaim.findMany({
      where: { tenantId: req.user.tenantId },
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            employmentLevel: true,
            claimCycleDays: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => ({
      ...r,
      claimedAmount: String(r.amount),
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

  @Post('payroll/items/:itemId/payout')
  @RequirePermission('payroll', PermissionAction.EDIT)
  async payoutSalaryItem(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('itemId') itemId: string,
    @Body()
    body: {
      paymentMethod?: string;
      referenceNo?: string;
      remarks?: string;
    },
  ) {
    const item = await this.prisma.payrollItem.findFirst({
      where: { id: itemId },
      include: { payrollRun: true },
    });
    if (!item || item.payrollRun.tenantId !== req.user.tenantId) {
      throw new NotFoundException('Payroll item not found');
    }
    const existingSnap = (item.policySnapshot ?? {}) as Record<string, unknown>;
    const alreadyPaid = existingSnap.payoutStatus === 'PAID';
    const method = (body.paymentMethod || 'BANK_TRANSFER').trim().toUpperCase();
    const paidAtIso = new Date().toISOString();

    const nextSnap = {
      ...existingSnap,
      payoutStatus: 'PAID',
      paymentMethod: method,
      referenceNo: (body.referenceNo || '').trim() || `SAL-${item.payrollRun.periodMonth}-${Date.now().toString().slice(-4)}`,
      remarks: (body.remarks || '').trim() || null,
      paidAt: paidAtIso,
      paidBy: req.user.username || req.user.userId,
    };

    const updated = await this.prisma.payrollItem.update({
      where: { id: item.id },
      data: {
        policySnapshot: nextSnap as unknown as Prisma.InputJsonValue,
      },
      include: { payrollRun: true },
    });

    const emp = await this.prisma.employeeProfile.findUnique({
      where: { id: item.employeeId },
      select: { id: true, fullName: true, employeeCode: true, position: true, branchId: true },
    });

    // Auto-post balanced Double-Entry GL Expense for first-time payout
    const netAmt = Number(item.netPayable ?? 0);
    if (!alreadyPaid && netAmt > 0) {
      const companyId = item.payrollRun.companyId;
      const cashCode = `1010-${method.replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'CASH'}`;
      const [cashAcc, salAcc] = await Promise.all([
        this.prisma.account.upsert({
          where: { companyId_code: { companyId, code: cashCode } },
          update: {},
          create: {
            tenantId: req.user.tenantId,
            companyId,
            code: cashCode,
            name: `${method} Account`,
            type: 'ASSET',
          },
        }),
        this.prisma.account.upsert({
          where: { companyId_code: { companyId, code: '5000-SALARY' } },
          update: {},
          create: {
            tenantId: req.user.tenantId,
            companyId,
            code: '5000-SALARY',
            name: 'Staff Salary Payout',
            type: 'EXPENSE',
          },
        }),
      ]);
      await this.financeService.postJournalEntry(req.user.tenantId, req.user.userId, {
        companyId,
        entryDate: paidAtIso.slice(0, 10),
        description: `[EXPENSE] Staff Salary Payout — ${emp?.fullName ?? 'Employee'} (${item.payrollRun.periodMonth}) [${method}]`,
        lines: [
          { accountId: salAcc.id, debit: netAmt.toFixed(2), credit: '0' },
          { accountId: cashAcc.id, debit: '0', credit: netAmt.toFixed(2) },
        ],
      });
    }

    await this.auditService.log({
      tenantId: req.user.tenantId,
      actorId: req.user.userId,
      action: 'SALARY_PAYOUT_COMPLETED',
      entityType: 'PayrollItem',
      entityId: item.id,
      afterJson: {
        employee: emp?.fullName ?? item.employeeId,
        periodMonth: item.payrollRun.periodMonth,
        netPayable: netAmt,
        paymentMethod: method,
        referenceNo: nextSnap.referenceNo,
      },
    });

    return { ...updated, employee: emp };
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
        select: {
          id: true,
          fullName: true,
          employeeCode: true,
          position: true,
        },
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
      include: { serviceCase: { select: { caseCode: true, companyId: true } } },
    });
    if (!snap) throw new NotFoundException('Commission record not found');
    const updated = await this.prisma.commissionSnapshot.update({
      where: { id: snap.id },
      data: { status: 'SETTLED' },
    });

    // Auto-post balanced Double-Entry GL Expense when settling for the first time
    const amt = Number(snap.commissionAmt ?? 0);
    if (snap.status !== 'SETTLED' && amt > 0 && snap.serviceCase?.companyId) {
      const companyId = snap.serviceCase.companyId;
      const emp = await this.prisma.employeeProfile.findFirst({
        where: {
          tenantId: req.user.tenantId,
          OR: [{ id: snap.beneficiaryId }, { userId: snap.beneficiaryId }],
        },
        select: { fullName: true, employeeCode: true },
      });
      const [cashAcc, commAcc] = await Promise.all([
        this.prisma.account.upsert({
          where: { companyId_code: { companyId, code: '1010-CASH' } },
          update: {},
          create: {
            tenantId: req.user.tenantId,
            companyId,
            code: '1010-CASH',
            name: 'CASH Account',
            type: 'ASSET',
          },
        }),
        this.prisma.account.upsert({
          where: { companyId_code: { companyId, code: '5000-COMMISSION' } },
          update: {},
          create: {
            tenantId: req.user.tenantId,
            companyId,
            code: '5000-COMMISSION',
            name: 'Staff Commission Payout',
            type: 'EXPENSE',
          },
        }),
      ]);
      await this.financeService.postJournalEntry(req.user.tenantId, req.user.userId, {
        companyId,
        entryDate: new Date().toISOString().slice(0, 10),
        description: `[EXPENSE] Commission Payout — ${emp?.fullName ?? 'Staff'} (${snap.serviceCase.caseCode})`,
        lines: [
          { accountId: commAcc.id, debit: amt.toFixed(2), credit: '0' },
          { accountId: cashAcc.id, debit: '0', credit: amt.toFixed(2) },
        ],
      });
    }
    return updated;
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
      grossProfit + glOtherIncome - glOperatingExpenses - totalCommissions - totalRefunds;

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
