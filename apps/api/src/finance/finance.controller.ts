import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  PermissionAction,
  validateInvoiceCurrencyDisplay,
} from '@fly-foreign/shared';
import { Prisma } from '@prisma/client';
import { randomBytes, randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { getDhakaMonthStr } from '../common/dhaka-time.util';
import { getBranchContactMap } from '../organization/branch-contact.util';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { resolveResourceScope } from '../rbac/scope.util';
import { FinanceService, JournalLineInput } from './finance.service';
import {
  formatJournalBranchTag,
  matchesJournalBranch,
  normalizeCashAccountCode,
  resolveOwnStaffIds,
} from './finance-accounting.util';
import {
  buildPayrollItemPayload,
  isEmployeeEligibleForPayrollMonth,
} from './payroll.util';
import { computeProfitAndLossSummary } from './pnl.util';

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

  private async assertCaseScope(
    user: AuthenticatedUser,
    resource: string,
    sc: { branchId?: string | null; assignedStaffId?: string | null } | null | undefined,
  ) {
    if (!sc) return;
    const scope = resolveResourceScope(user, resource);
    if (scope.enforcedBranchId && sc.branchId && sc.branchId !== scope.enforcedBranchId) {
      throw new ForbiddenException(
        'Access denied: you cannot access or modify financial records from another branch.',
      );
    }
    if (scope.ownUserIdOnly) {
      const ownIds = await resolveOwnStaffIds(this.prisma, user.tenantId, scope.ownUserIdOnly);
      if (!sc.assignedStaffId || !ownIds.includes(sc.assignedStaffId)) {
        throw new ForbiddenException(
          'Access denied: you can only access financial records for cases assigned to you.',
        );
      }
    }
  }

  private assertBranchScope(
    user: AuthenticatedUser,
    resource: string,
    targetBranchId?: string | null,
  ) {
    const scope = resolveResourceScope(user, resource);
    if (scope.enforcedBranchId && targetBranchId && targetBranchId !== scope.enforcedBranchId) {
      throw new ForbiddenException(
        'Access denied: you cannot modify financial records for another branch.',
      );
    }
  }

  /**
   * Keeps parent ServiceCase pricing, advancePayment, and profitAmount reconciled
   * with all active (non-cancelled, non-refunded) invoices on that case.
   */
  private async syncServiceCaseFromInvoices(
    tx: Prisma.TransactionClient,
    tenantId: string,
    serviceCaseId: string,
  ) {
    const sc = await tx.serviceCase.findFirst({
      where: { id: serviceCaseId, tenantId },
      select: { id: true, supplierCost: true },
    });
    if (!sc) return;

    const allInvoices = await tx.invoice.findMany({
      where: { tenantId, serviceCaseId },
      select: {
        subtotal: true,
        discount: true,
        taxAmount: true,
        totalAmount: true,
        paidAmount: true,
        isCancelled: true,
        status: true,
      },
    });

    const active = allInvoices.filter(
      (i) => !i.isCancelled && i.status !== 'CANCELLED' && i.status !== 'REFUNDED',
    );
    if (active.length > 0) {
      const sumSub = active.reduce((s, i) => s.add(i.subtotal), new Prisma.Decimal(0));
      const sumDisc = active.reduce((s, i) => s.add(i.discount), new Prisma.Decimal(0));
      const sumPreTax = active.reduce(
        (s, i) => s.add(Prisma.Decimal.max(new Prisma.Decimal(0), i.totalAmount.sub(i.taxAmount))),
        new Prisma.Decimal(0),
      );
      const sumPaid = active.reduce((s, i) => s.add(i.paidAmount), new Prisma.Decimal(0));
      await tx.serviceCase.update({
        where: { id: sc.id },
        data: {
          regularPrice: sumSub,
          discount: sumDisc,
          sellingPrice: sumPreTax,
          advancePayment: sumPaid,
          profitAmount: sumPreTax.sub(sc.supplierCost),
        },
      });
      return;
    }

    const hasRefunded = allInvoices.some((i) => i.status === 'REFUNDED');
    if (hasRefunded) {
      // Preserve recognized sellingPrice on refunded cases so refunds deduct once as contra-revenue.
      await tx.serviceCase.update({
        where: { id: sc.id },
        data: { advancePayment: new Prisma.Decimal(0) },
      });
    } else if (allInvoices.length > 0) {
      // All invoices on this case were cancelled (never refunded): clear billed sales & advance.
      await tx.serviceCase.update({
        where: { id: sc.id },
        data: {
          sellingPrice: new Prisma.Decimal(0),
          advancePayment: new Prisma.Decimal(0),
          profitAmount: new Prisma.Decimal(0).sub(sc.supplierCost),
        },
      });
    }
  }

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
  async listJournals(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('branchId') branchId?: string,
  ) {
    const scope = resolveResourceScope(req.user, 'income_expenses', branchId);
    const canSeePayroll =
      Boolean(req.user.isOwnership) ||
      (req.user.permissions ?? []).some(
        (p) =>
          (p.resource === 'payroll' || p.resource === 'finance' || p.resource === '*') &&
          p.action === PermissionAction.VIEW,
      );
    const [list, branches] = await Promise.all([
      this.prisma.journalEntry.findMany({
        where: { tenantId: req.user.tenantId },
        include: {
          lines: { include: { account: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 2000,
      }),
      this.prisma.branch.findMany({
        where: { tenantId: req.user.tenantId },
        select: { id: true, code: true },
      }),
    ]);

    const knownBranchCodes = new Set(
      branches.map((b) => String(b.code || '').trim().toUpperCase()).filter(Boolean),
    );
    const targetBranchCode = scope.enforcedBranchId
      ? branches.find((b) => b.id === scope.enforcedBranchId)?.code ?? null
      : null;

    const branchFiltered = scope.enforcedBranchId
      ? targetBranchCode
        ? list.filter((j) =>
            matchesJournalBranch(j.description, targetBranchCode, knownBranchCodes),
          )
        : []
      : list;

    const visible = canSeePayroll
      ? branchFiltered
      : // Protect coworker salary privacy in read-only expense transparency view
        branchFiltered.filter(
          (j) =>
            !String(j.description || '').toLowerCase().includes('staff salary payout') &&
            !(j.lines ?? []).some((l) => l.account?.code === '5000-SALARY'),
        );
    return this.financeService.attachReceiptsToJournals(req.user.tenantId, visible);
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
      receiptDataUrl?: string;
      receiptFileName?: string;
    },
  ) {
    const amt = new Prisma.Decimal(body.amount || '0');
    if (amt.lte(0)) {
      throw new BadRequestException('Amount must be greater than zero.');
    }
    const scope = resolveResourceScope(req.user, 'accounting', body.branchId);
    const resolvedBranchId = scope.enforcedBranchId || body.branchId;
    const branch =
      (resolvedBranchId
        ? await this.prisma.branch.findFirst({
            where: { id: resolvedBranchId, tenantId: req.user.tenantId, deletedAt: null },
          })
        : null) ??
      (await this.prisma.branch.findFirst({
        where: { tenantId: req.user.tenantId, deletedAt: null },
        orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
      }));
    if (!branch) throw new NotFoundException('No company/branch found.');
    this.assertBranchScope(req.user, 'accounting', branch.id);
    const companyId = branch.companyId;

    const { code: cashCode, label: methodLabel } = normalizeCashAccountCode(body.method);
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

    const branchTag = formatJournalBranchTag(branch.code);

    const entry = await this.financeService.postJournalEntry(
      req.user.tenantId,
      req.user.userId,
      {
        companyId,
        entryDate: body.entryDate || new Date().toISOString().slice(0, 10),
        description: `[${entryKind}] ${branchTag}${catClean} (${methodLabel})${body.description ? ` — ${body.description.trim()}` : ''}`,
        lines,
      },
    );

    let receipt = null;
    if (body.receiptDataUrl) {
      receipt = await this.financeService.saveJournalReceipt(
        req.user.tenantId,
        companyId,
        req.user.userId,
        entry.id,
        entry.entryNumber,
        body.receiptDataUrl,
        body.receiptFileName,
      );
    }

    return { ...entry, receipt };
  }

  @Post('journals/:id/receipt')
  @RequirePermission('accounting', PermissionAction.CREATE)
  async uploadJournalReceipt(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { dataUrl: string; fileName?: string },
  ) {
    const scope = resolveResourceScope(req.user, 'accounting');
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { id: true, companyId: true, entryNumber: true, description: true },
    });
    if (!entry) throw new NotFoundException('Entry not found.');
    if (scope.enforcedBranchId) {
      const branches = await this.prisma.branch.findMany({
        where: { tenantId: req.user.tenantId },
        select: { id: true, code: true },
      });
      const known = new Set(branches.map((b) => b.code.trim().toUpperCase()).filter(Boolean));
      const targetCode = branches.find((b) => b.id === scope.enforcedBranchId)?.code;
      if (!targetCode || !matchesJournalBranch(entry.description, targetCode, known)) {
        throw new ForbiddenException(
          'Access denied: you cannot attach receipts to another branch journal entry.',
        );
      }
    }
    return this.financeService.saveJournalReceipt(
      req.user.tenantId,
      entry.companyId,
      req.user.userId,
      entry.id,
      entry.entryNumber,
      body.dataUrl,
      body.fileName,
    );
  }

  @Get('journals/:id/receipt')
  @RequirePermission('income_expenses', PermissionAction.VIEW)
  async getJournalReceipt(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const scope = resolveResourceScope(req.user, 'income_expenses');
    const canSeePayroll =
      Boolean(req.user.isOwnership) ||
      (req.user.permissions ?? []).some(
        (p) =>
          (p.resource === 'payroll' || p.resource === 'finance' || p.resource === '*') &&
          p.action === PermissionAction.VIEW,
      );
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id, tenantId: req.user.tenantId },
      include: { lines: { include: { account: true } } },
    });
    if (!entry) throw new NotFoundException('Entry not found.');
    if (scope.enforcedBranchId) {
      const branches = await this.prisma.branch.findMany({
        where: { tenantId: req.user.tenantId },
        select: { id: true, code: true },
      });
      const known = new Set(branches.map((b) => b.code.trim().toUpperCase()).filter(Boolean));
      const targetCode = branches.find((b) => b.id === scope.enforcedBranchId)?.code;
      if (!targetCode || !matchesJournalBranch(entry.description, targetCode, known)) {
        throw new ForbiddenException(
          'Access denied: you cannot view receipts from another branch journal entry.',
        );
      }
    } else if (scope.ownUserIdOnly && entry.createdById !== scope.ownUserIdOnly) {
      throw new ForbiddenException(
        'Access denied: you can only view receipts for your own journal entries.',
      );
    }
    if (
      !canSeePayroll &&
      (String(entry.description || '').toLowerCase().includes('staff salary payout') ||
        (entry.lines ?? []).some((l) => l.account?.code === '5000-SALARY'))
    ) {
      throw new NotFoundException('Receipt not found.');
    }
    const { filePath, fileName, mimeType } =
      await this.financeService.getJournalReceiptFile(req.user.tenantId, id);
    res.setHeader('Content-Type', mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${fileName.replace(/["\r\n]/g, '')}"`,
    );
    return res.sendFile(filePath);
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
    const scope = resolveResourceScope(req.user, 'accounting');
    if (scope.ownUserIdOnly) {
      throw new ForbiddenException('Company-wide or branch-level accounting scope is required to post general ledger journals.');
    }
    return this.financeService.postJournalEntry(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }

  @Post('journals/:id/reverse')
  @RequirePermission('accounting', PermissionAction.APPROVE)
  async reverseJournal(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { reason: string },
  ) {
    const scope = resolveResourceScope(req.user, 'accounting');
    if (!scope.isGlobal) {
      const entry = await this.prisma.journalEntry.findFirst({
        where: { id, tenantId: req.user.tenantId },
        select: { description: true, createdById: true },
      });
      if (!entry) throw new NotFoundException('Journal entry not found');
      if (scope.enforcedBranchId) {
        const branches = await this.prisma.branch.findMany({
          where: { tenantId: req.user.tenantId },
          select: { id: true, code: true },
        });
        const known = new Set(branches.map((b) => b.code.trim().toUpperCase()).filter(Boolean));
        const targetCode = branches.find((b) => b.id === scope.enforcedBranchId)?.code;
        if (!targetCode || !matchesJournalBranch(entry.description, targetCode, known)) {
          throw new ForbiddenException('Access denied: cannot reverse a journal entry from another branch.');
        }
      } else {
        throw new ForbiddenException('Company or branch-level accounting scope is required to reverse journal entries.');
      }
    }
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
    const ownIds = scope.ownUserIdOnly
      ? await resolveOwnStaffIds(this.prisma, req.user.tenantId, scope.ownUserIdOnly)
      : undefined;
    const [invoices, branches, branchContacts] = await Promise.all([
      this.prisma.invoice.findMany({
        where: {
          tenantId: req.user.tenantId,
          ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
          ...(ownIds ? { serviceCase: { assignedStaffId: { in: ownIds } } } : {}),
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
                  whatsappCountryCode: true,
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
        take: 2000,
      }),
      this.prisma.branch.findMany({
        where: { tenantId: req.user.tenantId },
        select: { id: true, name: true, code: true, address: true, city: true, country: true },
      }),
      getBranchContactMap(this.prisma, req.user.tenantId),
    ]);
    const branchMap = new Map(
      branches.map((b) => {
        const contact = branchContacts.get(b.id);
        return [
          b.id,
          {
            ...b,
            phone: contact?.phone ?? null,
            email: contact?.email ?? null,
          },
        ];
      }),
    );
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
      showBdt?: boolean;
      showAdditionalCurrency?: boolean;
      additionalCurrencyCode?: string | null;
      additionalCurrencyAmount?: string | number | null;
      consultantName?: string;
      ceoName?: string;
      officeAdminName?: string;
    },
  ) {
    const sc = await this.prisma.serviceCase.findFirst({
      where: { id: body.serviceCaseId, tenantId: req.user.tenantId },
    });
    if (!sc) {
      throw new NotFoundException('Service case not found');
    }
    await this.assertCaseScope(req.user, 'invoices', sc);
    const companyId = body.companyId || sc.companyId;
    const branchId = body.branchId || sc.branchId;
    if (!companyId || !branchId) {
      throw new BadRequestException('Company or Branch not found for ServiceCase');
    }
    this.assertBranchScope(req.user, 'invoices', branchId);

    const sub = new Prisma.Decimal(body.subtotal);
    const disc = new Prisma.Decimal(body.discount ?? '0');
    const tax = new Prisma.Decimal(body.taxAmount ?? '0');
    const paid = new Prisma.Decimal(body.paidAmount ?? '0');
    if (sub.lt(0) || disc.lt(0) || tax.lt(0) || paid.lt(0)) {
      throw new BadRequestException('Invoice amounts cannot be negative.');
    }
    const total = sub.sub(disc).add(tax);
    if (total.lt(0)) {
      throw new BadRequestException('Invoice total cannot be negative.');
    }
    if (paid.gt(total)) {
      throw new BadRequestException('Paid amount cannot exceed invoice total.');
    }
    const currencyValidation = validateInvoiceCurrencyDisplay({
      showBdt: body.showBdt,
      showAdditionalCurrency: body.showAdditionalCurrency,
      additionalCurrencyCode: body.additionalCurrencyCode,
      additionalCurrencyAmount: body.additionalCurrencyAmount,
    });
    if (!currencyValidation.valid) {
      throw new BadRequestException(currencyValidation.error);
    }
    const invoiceType = body.invoiceType ?? 'MAIN';
    const invoiceNumber = `FF-INV-${new Date().getFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`;

    return this.prisma.$transaction(async (tx) => {
      if (invoiceType === 'MAIN') {
        const existingMain = await tx.invoice.findFirst({
          where: {
            tenantId: req.user.tenantId,
            serviceCaseId: body.serviceCaseId,
            invoiceType: 'MAIN',
            isCancelled: false,
            status: { not: 'REFUNDED' },
          },
          select: { invoiceNumber: true },
        });
        if (existingMain) {
          throw new BadRequestException(
            `This service case already has an active Main Invoice (${existingMain.invoiceNumber}). Edit that invoice instead, or choose another Billing Type.`,
          );
        }
      }
      const created = await tx.invoice.create({
        data: {
          tenantId: req.user.tenantId,
          companyId,
          branchId,
          invoiceNumber,
          invoiceType,
          serviceCaseId: body.serviceCaseId,
          applicantId: body.applicantId,
          subtotal: sub,
          discount: disc,
          taxAmount: tax,
          totalAmount: total,
          paidAmount: paid,
          currency: body.currency ?? 'BDT',
          showBdt: currencyValidation.value.showBdt,
          showAdditionalCurrency: currencyValidation.value.showAdditionalCurrency,
          additionalCurrencyCode: currencyValidation.value.additionalCurrencyCode,
          additionalCurrencyAmount:
            currencyValidation.value.additionalCurrencyAmount !== null
              ? new Prisma.Decimal(currencyValidation.value.additionalCurrencyAmount)
              : null,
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
      await this.syncServiceCaseFromInvoices(tx, req.user.tenantId, body.serviceCaseId);
      return created;
    });
  }

  @Post('invoices/:id/payment-slip')
  @RequirePermission('invoices', PermissionAction.CREATE)
  async uploadPaymentSlip(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { dataUrl: string },
  ) {
    const inv = await this.prisma.invoice.findFirst({
      where: { id, tenantId: req.user.tenantId },
      include: { serviceCase: { select: { branchId: true, assignedStaffId: true } } },
    });
    if (!inv) throw new NotFoundException('Invoice not found');
    await this.assertCaseScope(req.user, 'invoices', {
      branchId: inv.branchId ?? inv.serviceCase?.branchId,
      assignedStaffId: inv.serviceCase?.assignedStaffId,
    });
    return this.financeService.uploadInvoicePaymentSlip(
      req.user.tenantId,
      req.user.userId,
      id,
      body.dataUrl,
    );
  }

  @Get('invoices/:id/payment-slip/:fileName')
  @RequirePermission('invoices', PermissionAction.VIEW)
  async getPaymentSlip(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Param('fileName') fileName: string,
    @Res() res: Response,
  ) {
    const inv = await this.prisma.invoice.findFirst({
      where: { id, tenantId: req.user.tenantId },
      include: { serviceCase: { select: { branchId: true, assignedStaffId: true } } },
    });
    if (!inv) throw new NotFoundException('Invoice not found');
    await this.assertCaseScope(req.user, 'invoices', {
      branchId: inv.branchId ?? inv.serviceCase?.branchId,
      assignedStaffId: inv.serviceCase?.assignedStaffId,
    });
    const filePath = await this.financeService.getPaymentSlipFile(
      req.user.tenantId,
      id,
      fileName,
    );
    return res.sendFile(filePath);
  }

  @Post('payments')
  @RequirePermission('invoices', PermissionAction.CREATE)
  async recordPayment(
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
      paymentCategory?: string;
    },
  ) {
    const inv = await this.prisma.invoice.findFirst({
      where: { id: body.invoiceId, tenantId: req.user.tenantId },
      include: { serviceCase: { select: { branchId: true, assignedStaffId: true } } },
    });
    if (!inv) throw new NotFoundException('Invoice not found');
    await this.assertCaseScope(req.user, 'invoices', {
      branchId: inv.branchId ?? inv.serviceCase?.branchId,
      assignedStaffId: inv.serviceCase?.assignedStaffId,
    });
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
      showBdt?: boolean;
      showAdditionalCurrency?: boolean;
      additionalCurrencyCode?: string | null;
      additionalCurrencyAmount?: string | number | null;
    },
  ) {
    const existing = await this.prisma.invoice.findFirst({
      where: { id, tenantId: req.user.tenantId },
      include: {
        serviceCase: { select: { branchId: true, assignedStaffId: true } },
        payments: { select: { id: true, amount: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('Invoice not found');
    }
    await this.assertCaseScope(req.user, 'invoices', {
      branchId: existing.branchId ?? existing.serviceCase?.branchId,
      assignedStaffId: existing.serviceCase?.assignedStaffId,
    });
    if (body.branchId) {
      this.assertBranchScope(req.user, 'invoices', body.branchId);
    }
    if (existing.status === 'REFUNDED') {
      throw new BadRequestException(
        'Cannot edit a refunded invoice. Issue a new invoice instead.',
      );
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
    if (sub.lt(0) || disc.lt(0) || tax.lt(0) || paid.lt(0)) {
      throw new BadRequestException('Invoice amounts cannot be negative.');
    }
    if (total.lt(0)) {
      throw new BadRequestException('Invoice total cannot be negative.');
    }
    if (paid.gt(total)) {
      throw new BadRequestException('Paid amount cannot exceed invoice total.');
    }
    const touchesCurrencyDisplay =
      body.showBdt !== undefined ||
      body.showAdditionalCurrency !== undefined ||
      body.additionalCurrencyCode !== undefined ||
      body.additionalCurrencyAmount !== undefined;
    let nextCurrencyDisplay:
      | {
          showBdt: boolean;
          showAdditionalCurrency: boolean;
          additionalCurrencyCode: string | null;
          additionalCurrencyAmount: Prisma.Decimal | null;
        }
      | undefined;
    if (touchesCurrencyDisplay) {
      const currencyValidation = validateInvoiceCurrencyDisplay({
        showBdt: body.showBdt !== undefined ? body.showBdt : existing.showBdt,
        showAdditionalCurrency:
          body.showAdditionalCurrency !== undefined
            ? body.showAdditionalCurrency
            : existing.showAdditionalCurrency,
        additionalCurrencyCode:
          body.additionalCurrencyCode !== undefined
            ? body.additionalCurrencyCode
            : existing.additionalCurrencyCode,
        additionalCurrencyAmount:
          body.additionalCurrencyAmount !== undefined
            ? body.additionalCurrencyAmount
            : existing.additionalCurrencyAmount !== null
              ? existing.additionalCurrencyAmount.toString()
              : null,
      });
      if (!currencyValidation.valid) {
        throw new BadRequestException(currencyValidation.error);
      }
      nextCurrencyDisplay = {
        showBdt: currencyValidation.value.showBdt,
        showAdditionalCurrency: currencyValidation.value.showAdditionalCurrency,
        additionalCurrencyCode: currencyValidation.value.additionalCurrencyCode,
        additionalCurrencyAmount:
          currencyValidation.value.additionalCurrencyAmount !== null
            ? new Prisma.Decimal(currencyValidation.value.additionalCurrencyAmount)
            : null,
      };
    }
    const cancelled = body.isCancelled ?? existing.isCancelled;
    if (cancelled && !existing.isCancelled && paid.gt(0)) {
      throw new BadRequestException(
        `Cannot cancel invoice ${existing.invoiceNumber} because it has confirmed payments (${paid.toFixed(2)}). Please process a refund first.`,
      );
    }
    const nextStatus = cancelled
      ? 'CANCELLED'
      : paid.gte(total) && total.gt(0)
        ? 'PAID'
        : paid.gt(0)
          ? 'PARTIALLY_PAID'
          : 'ISSUED';

    const updated = await this.prisma.$transaction(async (tx) => {
      // Keep the Payment ledger synchronized when paidAmount is modified directly
      const paidDelta = paid.sub(existing.paidAmount);
      if (!paidDelta.isZero()) {
        if (paidDelta.gt(0)) {
          await tx.payment.create({
            data: {
              tenantId: req.user.tenantId,
              companyId: existing.companyId,
              invoiceId: existing.id,
              idempotencyKey: `INV-ADJ-${existing.id}-${Date.now()}-${randomBytes(2).toString('hex')}`,
              method: 'CASH',
              amount: paidDelta,
              currency: existing.currency ?? 'BDT',
              exchangeRate: new Prisma.Decimal(1),
              referenceNo: 'INVOICE-EDIT-ADJUSTMENT',
              receivedById: req.user.userId,
            },
          });
        } else if ((existing.payments?.length ?? 0) > 0) {
          throw new BadRequestException(
            'To reduce paid amount, edit or remove the individual payment record(s) below so the payment ledger stays balanced.',
          );
        }
      }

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
          ...(nextCurrencyDisplay ? nextCurrencyDisplay : {}),
        },
      });

      // Keep the parent service case in the same branch when an invoice is moved.
      if (
        existing.serviceCaseId &&
        body.branchId !== undefined &&
        body.branchId !== existing.branchId
      ) {
        await tx.serviceCase.updateMany({
          where: { id: existing.serviceCaseId, tenantId: req.user.tenantId },
          data: { branchId: body.branchId },
        });
        await tx.invoice.updateMany({
          where: {
            serviceCaseId: existing.serviceCaseId,
            tenantId: req.user.tenantId,
            id: { not: existing.id },
          },
          data: { branchId: body.branchId },
        });
        // Keep linked credit notes/refunds aligned with the case's new branch.
        const caseInvoices = await tx.invoice.findMany({
          where: { serviceCaseId: existing.serviceCaseId, tenantId: req.user.tenantId },
          select: { id: true },
        });
        if (caseInvoices.length > 0) {
          await tx.creditNote.updateMany({
            where: {
              tenantId: req.user.tenantId,
              invoiceId: { in: caseInvoices.map((i) => i.id) },
            },
            data: { branchId: body.branchId },
          });
        }
      }

      // Reconcile parent ServiceCase pricing, advancePayment & profit across all active invoices
      if (
        existing.serviceCaseId &&
        (body.subtotal !== undefined ||
          body.discount !== undefined ||
          body.taxAmount !== undefined ||
          body.totalAmount !== undefined ||
          body.paidAmount !== undefined ||
          body.isCancelled !== undefined)
      ) {
        await this.syncServiceCaseFromInvoices(tx, req.user.tenantId, existing.serviceCaseId);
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
      include: {
        invoice: {
          include: { serviceCase: { select: { branchId: true, assignedStaffId: true } } },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Payment record not found');
    }
    await this.assertCaseScope(req.user, 'invoices', {
      branchId: existing.invoice.branchId ?? existing.invoice.serviceCase?.branchId,
      assignedStaffId: existing.invoice.serviceCase?.assignedStaffId,
    });
    if (existing.invoice.isCancelled || existing.invoice.status === 'REFUNDED') {
      throw new BadRequestException('Cannot edit payments on a cancelled or refunded invoice.');
    }

    const nextAmt =
      body.amount !== undefined
        ? new Prisma.Decimal(body.amount)
        : existing.amount;
    if (nextAmt.lt(0)) {
      throw new BadRequestException('Payment amount cannot be negative');
    }

    return this.prisma.$transaction(async (tx) => {
      if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${existing.invoiceId}::uuid FOR UPDATE`;
      }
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

      const [allPayments, refundAgg] = await Promise.all([
        tx.payment.findMany({
          where: { invoiceId: existing.invoiceId },
          select: { amount: true },
        }),
        tx.creditNote.aggregate({
          where: {
            tenantId: req.user.tenantId,
            invoiceId: existing.invoiceId,
            kind: 'REFUND',
          },
          _sum: { amount: true },
        }),
      ]);
      const rawPaid = allPayments.reduce(
        (sum, p) => sum.add(p.amount),
        new Prisma.Decimal(0),
      );
      const totalRefunded = refundAgg._sum.amount ?? new Prisma.Decimal(0);
      if (rawPaid.lt(totalRefunded)) {
        throw new BadRequestException(
          `Total payments (${rawPaid.toFixed(2)}) cannot be less than already-refunded cash (${totalRefunded.toFixed(2)}).`,
        );
      }
      const totalPaid = Prisma.Decimal.max(
        new Prisma.Decimal(0),
        rawPaid.sub(totalRefunded),
      );
      const total = existing.invoice.totalAmount;
      if (totalPaid.gt(total)) {
        throw new BadRequestException(
          'Payment amount cannot make paid amount exceed invoice total.',
        );
      }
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

      if (existing.invoice.serviceCaseId) {
        await this.syncServiceCaseFromInvoices(tx, req.user.tenantId, existing.invoice.serviceCaseId);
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
    // Only privileged finance/leadership roles may remove confirmed payment records
    const privilegedPaymentDelete =
      req.user.isOwnership ||
      ['SUPER_ADMIN', 'CEO', 'FINANCE_ADMIN'].includes(req.user.category);
    if (!privilegedPaymentDelete) {
      throw new ForbiddenException(
        'Only Super Admin, CEO, or Finance Admin can remove payment records.',
      );
    }

    const existing = await this.prisma.payment.findFirst({
      where: { id, tenantId: req.user.tenantId },
      include: {
        invoice: {
          include: { serviceCase: { select: { branchId: true, assignedStaffId: true } } },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Payment record not found');
    }
    await this.assertCaseScope(req.user, 'invoices', {
      branchId: existing.invoice.branchId ?? existing.invoice.serviceCase?.branchId,
      assignedStaffId: existing.invoice.serviceCase?.assignedStaffId,
    });
    if (existing.invoice.isCancelled || existing.invoice.status === 'REFUNDED') {
      throw new BadRequestException('Cannot delete payments on a cancelled or refunded invoice.');
    }

    return this.prisma.$transaction(async (tx) => {
      if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${existing.invoiceId}::uuid FOR UPDATE`;
      }
      await tx.payment.delete({ where: { id: existing.id } });
      const [remainingPayments, refundAgg] = await Promise.all([
        tx.payment.findMany({
          where: { invoiceId: existing.invoiceId },
          select: { amount: true },
        }),
        tx.creditNote.aggregate({
          where: {
            tenantId: req.user.tenantId,
            invoiceId: existing.invoiceId,
            kind: 'REFUND',
          },
          _sum: { amount: true },
        }),
      ]);
      const rawPaid = remainingPayments.reduce(
        (sum, p) => sum.add(p.amount),
        new Prisma.Decimal(0),
      );
      const totalRefunded = refundAgg._sum.amount ?? new Prisma.Decimal(0);
      if (rawPaid.lt(totalRefunded)) {
        throw new BadRequestException(
          `Cannot delete payment: remaining payments (${rawPaid.toFixed(2)}) would be less than already-refunded cash (${totalRefunded.toFixed(2)}).`,
        );
      }
      const totalPaid = Prisma.Decimal.max(
        new Prisma.Decimal(0),
        rawPaid.sub(totalRefunded),
      );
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

      if (existing.invoice.serviceCaseId) {
        await this.syncServiceCaseFromInvoices(tx, req.user.tenantId, existing.invoice.serviceCaseId);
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

  private async getPayrollScheduleConfig(tenantId: string) {
    const setting = await this.prisma.systemSetting.findUnique({
      where: {
        tenantId_settingKey: {
          tenantId,
          settingKey: 'FINANCE_PAYROLL_SCHEDULE',
        },
      },
    });
    const raw = (setting?.valueJson ?? {}) as Record<string, unknown>;
    const payDayOfMonth = Math.min(31, Math.max(1, Number(raw.payDayOfMonth || 5)));
    const payTiming: 'NEXT_MONTH' | 'SAME_MONTH' =
      raw.payTiming === 'SAME_MONTH' ? 'SAME_MONTH' : 'NEXT_MONTH';
    const cycleStartDay = Math.min(28, Math.max(1, Number(raw.cycleStartDay || 1)));
    const proRataEnabled = raw.proRataEnabled !== false;
    const autoAttendanceSummary = raw.autoAttendanceSummary !== false;
    const customNote = typeof raw.customNote === 'string' ? raw.customNote : '';
    return {
      payDayOfMonth,
      payTiming,
      cycleStartDay,
      proRataEnabled,
      autoAttendanceSummary,
      customNote,
    };
  }

  private computeScheduledPayDate(
    periodMonth: string,
    cfg: { payDayOfMonth: number; payTiming: 'NEXT_MONTH' | 'SAME_MONTH' },
  ): string {
    const [yrStr, moStr] = periodMonth.split('-');
    let yr = Number(yrStr) || new Date().getFullYear();
    let mo = Number(moStr) || 1;
    if (cfg.payTiming === 'NEXT_MONTH') {
      mo += 1;
      if (mo > 12) {
        mo = 1;
        yr += 1;
      }
    }
    const lastDay = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
    const day = Math.min(cfg.payDayOfMonth, lastDay);
    return `${yr}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  @Get('payroll/schedule')
  @RequirePermission('payroll', PermissionAction.VIEW)
  async getPayrollSchedule(@Req() req: Request & { user: AuthenticatedUser }) {
    const cfg = await this.getPayrollScheduleConfig(req.user.tenantId);
    const currentMonth = getDhakaMonthStr();
    return {
      ...cfg,
      currentMonth,
      nextScheduledPayDate: this.computeScheduledPayDate(currentMonth, cfg),
    };
  }

  @Post('payroll/schedule')
  @RequirePermission('payroll', PermissionAction.EDIT)
  async savePayrollSchedule(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      payDayOfMonth?: number;
      payTiming?: 'NEXT_MONTH' | 'SAME_MONTH';
      cycleStartDay?: number;
      proRataEnabled?: boolean;
      autoAttendanceSummary?: boolean;
      customNote?: string;
    },
  ) {
    const scope = resolveResourceScope(req.user, 'payroll');
    if (!scope.isGlobal) {
      throw new ForbiddenException('Company-wide payroll scope is required to update payroll schedule.');
    }
    const payTiming: 'NEXT_MONTH' | 'SAME_MONTH' =
      body.payTiming === 'SAME_MONTH' ? 'SAME_MONTH' : 'NEXT_MONTH';
    const valueJson = {
      payDayOfMonth: Math.min(31, Math.max(1, Number(body.payDayOfMonth || 5))),
      payTiming,
      cycleStartDay: Math.min(28, Math.max(1, Number(body.cycleStartDay || 1))),
      proRataEnabled: body.proRataEnabled !== false,
      autoAttendanceSummary: body.autoAttendanceSummary !== false,
      customNote: typeof body.customNote === 'string' ? body.customNote.trim().slice(0, 300) : '',
    };
    await this.prisma.systemSetting.upsert({
      where: {
        tenantId_settingKey: {
          tenantId: req.user.tenantId,
          settingKey: 'FINANCE_PAYROLL_SCHEDULE',
        },
      },
      update: {
        valueJson: valueJson as unknown as Prisma.InputJsonValue,
        updatedById: req.user.userId,
      },
      create: {
        tenantId: req.user.tenantId,
        settingKey: 'FINANCE_PAYROLL_SCHEDULE',
        valueJson: valueJson as unknown as Prisma.InputJsonValue,
        updatedById: req.user.userId,
      },
    });
    const currentMonth = getDhakaMonthStr();
    return {
      ...valueJson,
      currentMonth,
      nextScheduledPayDate: this.computeScheduledPayDate(currentMonth, valueJson),
    };
  }

  @Get('payroll')
  @RequirePermission('payroll', PermissionAction.VIEW)
  async listPayrollRuns(@Req() req: Request & { user: AuthenticatedUser }) {
    const scope = resolveResourceScope(req.user, 'payroll');
    const [runs, employees, branches, scheduleCfg, branchContacts] = await Promise.all([
      this.prisma.payrollRun.findMany({
        where: { tenantId: req.user.tenantId },
        include: { items: true },
        orderBy: { periodMonth: 'desc' },
      }),
      this.prisma.employeeProfile.findMany({
        where: {
          tenantId: req.user.tenantId,
          ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
          ...(scope.ownUserIdOnly ? { userId: scope.ownUserIdOnly } : {}),
        },
        select: {
          id: true,
          userId: true,
          fullName: true,
          employeeCode: true,
          position: true,
          branchId: true,
          joiningDate: true,
          isActive: true,
          contractStatus: true,
          resignedAt: true,
        },
      }),
      this.prisma.branch.findMany({
        where: { tenantId: req.user.tenantId },
        select: { id: true, name: true, code: true, address: true, city: true, country: true },
      }),
      this.getPayrollScheduleConfig(req.user.tenantId),
      getBranchContactMap(this.prisma, req.user.tenantId),
    ]);
    const empUserIds = employees.map((e) => e.userId).filter(Boolean);
    const empUsers =
      empUserIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: empUserIds } },
            select: { id: true, isActive: true, deletedAt: true },
          })
        : [];
    const empUserMap = new Map(empUsers.map((u) => [u.id, u]));
    const branchMap = new Map(
      branches.map((b) => {
        const contact = branchContacts.get(b.id);
        return [
          b.id,
          {
            ...b,
            phone: contact?.phone ?? null,
            email: contact?.email ?? null,
          },
        ];
      }),
    );
    const empMap = new Map(
      employees.map((e) => {
        const u = empUserMap.get(e.userId);
        const isDeleted = Boolean(u?.deletedAt);
        const effectivelyActive = Boolean(e.isActive && (!u || (u.isActive && !u.deletedAt)));
        return [
          e.id,
          {
            ...e,
            isActive: effectivelyActive,
            isDeleted,
            branch: e.branchId ? branchMap.get(e.branchId) ?? null : null,
          },
        ];
      }),
    );
    return runs
      .map((r) => {
        const scopedItems = scope.isGlobal
          ? r.items
          : r.items.filter((it) => empMap.has(it.employeeId));
        const liveTotalNetPay = scopedItems.reduce(
          (sum, it) => sum.add(it.netPayable ?? new Prisma.Decimal(0)),
          new Prisma.Decimal(0),
        );
        return {
          ...r,
          totalNetPay: liveTotalNetPay,
          scheduledPayDate: this.computeScheduledPayDate(r.periodMonth, scheduleCfg),
          items: scopedItems.map((it) => ({
            ...it,
            employee: empMap.get(it.employeeId) ?? null,
          })),
        };
      })
      .filter((r) => scope.isGlobal || r.items.length > 0);
  }

  @Get('benefits')
  @RequirePermission('payroll', PermissionAction.VIEW)
  async listBiWeeklyBenefits(@Req() req: Request & { user: AuthenticatedUser }) {
    const scope = resolveResourceScope(req.user, 'payroll');
    const rows = await this.prisma.benefitClaim.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(scope.enforcedBranchId || scope.ownUserIdOnly
          ? {
              employee: {
                ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
                ...(scope.ownUserIdOnly ? { userId: scope.ownUserIdOnly } : {}),
              },
            }
          : {}),
      },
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

  @Patch('benefits/:claimId')
  @RequirePermission('payroll', PermissionAction.EDIT)
  async updateBiWeeklyBenefitStatus(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('claimId') claimId: string,
    @Body() body: { status: 'APPROVED' | 'PAID' | 'REJECTED'; notes?: string },
  ) {
    const claim = await this.prisma.benefitClaim.findFirst({
      where: { id: claimId, tenantId: req.user.tenantId },
      include: {
        employee: { select: { id: true, userId: true, fullName: true, companyId: true, branchId: true } },
      },
    });
    if (!claim) throw new NotFoundException('Benefit claim not found');
    this.assertBranchScope(req.user, 'payroll', claim.employee?.branchId);
    if (!req.user.isOwnership && claim.employee?.userId === req.user.userId) {
      throw new ForbiddenException('Segregation of duties violation: you cannot approve or pay your own benefit claim.');
    }
    const nextStatus = body.status;
    if (!['APPROVED', 'PAID', 'REJECTED'].includes(nextStatus)) {
      throw new BadRequestException('Invalid benefit claim status.');
    }
    if (claim.status === 'PAID') {
      throw new BadRequestException('This benefit claim is already paid and cannot be modified.');
    }
    if (claim.status === 'REJECTED' && nextStatus !== 'APPROVED') {
      throw new BadRequestException('Approve a rejected claim before marking it paid.');
    }
    const transitionResult = await this.prisma.benefitClaim.updateMany({
      where: {
        id: claim.id,
        tenantId: req.user.tenantId,
        status: { not: 'PAID' },
      },
      data: {
        status: nextStatus,
        ...(nextStatus === 'PAID' ? { paidAt: new Date() } : {}),
        ...(nextStatus === 'APPROVED' || nextStatus === 'PAID'
          ? { reviewedById: claim.reviewedById ?? req.user.userId }
          : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
    });
    const latestClaim =
      (await this.prisma.benefitClaim.findUnique({ where: { id: claim.id } })) ?? claim;

    const amt = Number(claim.amount ?? 0);
    if (nextStatus === 'PAID' && transitionResult.count === 1 && amt > 0) {
      const companyId = claim.employee.companyId;
      const [cashAcc, benAcc] = await Promise.all([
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
          where: { companyId_code: { companyId, code: '5000-BENEFITS' } },
          update: {},
          create: {
            tenantId: req.user.tenantId,
            companyId,
            code: '5000-BENEFITS',
            name: '15-Day Staff Benefits',
            type: 'EXPENSE',
          },
        }),
      ]);
      await this.financeService.postJournalEntry(req.user.tenantId, req.user.userId, {
        companyId,
        entryDate: new Date().toISOString().slice(0, 10),
        description: `[EXPENSE] 15-Day Benefit Claim — ${claim.employee.fullName}`,
        lines: [
          { accountId: benAcc.id, debit: amt.toFixed(2), credit: '0' },
          { accountId: cashAcc.id, debit: '0', credit: amt.toFixed(2) },
        ],
      });
    }

    return { ...latestClaim, claimedAmount: String(latestClaim.amount) };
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
    const scope = resolveResourceScope(req.user, 'payroll');
    if (!scope.isGlobal) {
      throw new ForbiddenException('Company-wide payroll scope is required to generate company payroll runs.');
    }
    if (body.autoApprove) {
      const canApprovePayroll =
        Boolean(req.user.isOwnership) ||
        req.user.category === 'SUPER_ADMIN' ||
        (req.user.permissions ?? []).some(
          (p) =>
            ['payroll', 'salary', 'finance', '*'].includes(p.resource) &&
            p.action === PermissionAction.APPROVE,
        );
      if (!canApprovePayroll) {
        throw new ForbiddenException('Insufficient permission: APPROVE on payroll is required to auto-approve payroll runs.');
      }
    }
    const month = (body.periodMonth || new Date().toISOString().slice(0, 7)).slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      throw new BadRequestException('Invalid payroll month format. Use YYYY-MM.');
    }
    const branch = await this.prisma.branch.findFirst({
      where: { tenantId: req.user.tenantId, deletedAt: null },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
    });
    if (!branch) throw new NotFoundException('No company configured');
    const companyId = branch.companyId;

    const existing = await this.prisma.payrollRun.findUnique({
      where: { companyId_periodMonth: { companyId, periodMonth: month } },
    });
    // Approved/Locked runs are kept: instead of failing, newly approved employees
    // that are missing from the sheet are added to it (paid items stay untouched).
    const lockedRun =
      existing && (existing.status === 'APPROVED' || existing.status === 'LOCKED')
        ? existing
        : null;
    if (existing && !lockedRun) {
      await this.prisma.payrollRun.delete({ where: { id: existing.id } });
    }

    const [yrStr, moStr] = month.split('-');
    const yr = Number(yrStr);
    const mo = Number(moStr);
    const monthStart = new Date(Date.UTC(yr, mo - 1, 1));
    const monthEnd = new Date(
      Date.UTC(yr, mo, 0, 23, 59, 59, 999),
    );

    const [allEmployees, activeUsers, scheduleCfg, attendanceRows] = await Promise.all([
      this.prisma.employeeProfile.findMany({
        where: { tenantId: req.user.tenantId, isActive: true },
      }),
      this.prisma.user.findMany({
        where: { tenantId: req.user.tenantId, isActive: true, deletedAt: null },
        select: { id: true },
      }),
      this.getPayrollScheduleConfig(req.user.tenantId),
      this.prisma.attendanceRecord.findMany({
        where: {
          tenantId: req.user.tenantId,
          workDate: { gte: monthStart, lte: monthEnd },
        },
        select: { employeeId: true, status: true },
      }),
    ]);

    const activeUserIdSet = new Set(activeUsers.map((u) => u.id));
    const employees = allEmployees.filter(
      (emp) => activeUserIdSet.has(emp.userId) && isEmployeeEligibleForPayrollMonth(emp, month),
    );

    const attMap = new Map<
      string,
      { present: number; late: number; absent: number; leave: number }
    >();
    for (const a of attendanceRows) {
      const cur = attMap.get(a.employeeId) ?? {
        present: 0,
        late: 0,
        absent: 0,
        leave: 0,
      };
      const st = (a.status || '').toUpperCase();
      if (st === 'PRESENT') cur.present += 1;
      else if (st === 'LATE' || st === 'HALF_DAY') cur.late += 1;
      else if (st === 'ABSENT') cur.absent += 1;
      else if (st === 'LEAVE') cur.leave += 1;
      attMap.set(a.employeeId, cur);
    }

    const bonus = new Prisma.Decimal(body.customBonus || '0');
    const deduct = new Prisma.Decimal(body.customDeduction || '0');
    if (bonus.lt(0) || deduct.lt(0)) {
      throw new BadRequestException('Bonus and deduction amounts cannot be negative.');
    }

    const buildPayload = (emp: (typeof employees)[number]) =>
      buildPayrollItemPayload({
        employee: emp,
        periodMonth: month,
        scheduleCfg,
        attendance: attMap.get(emp.id),
        customBonus: bonus,
        customDeduction: deduct,
        customBonusTitle: body.customBonusTitle || null,
        customDeductionTitle: body.customDeductionTitle || null,
      });

    if (lockedRun) {
      const existingItems = await this.prisma.payrollItem.findMany({
        where: { payrollRunId: lockedRun.id },
        select: { id: true, employeeId: true, policySnapshot: true },
      });
      const eligibleIds = new Set(employees.map((e) => e.id));
      const staleUnpaidIds = existingItems
        .filter((i) => {
          const snap = (i.policySnapshot ?? {}) as Record<string, unknown>;
          return snap.payoutStatus !== 'PAID' && !eligibleIds.has(i.employeeId);
        })
        .map((i) => i.id);
      const alreadyInSheet = new Set(existingItems.map((i) => i.employeeId));
      const missing = employees.filter((e) => !alreadyInSheet.has(e.id));

      if (missing.length === 0 && staleUnpaidIds.length === 0) {
        const run = await this.prisma.payrollRun.findUnique({
          where: { id: lockedRun.id },
          include: { items: true },
        });
        return { ...run, alreadyApproved: true, addedCount: 0, removedCount: 0 };
      }

      const payloads = missing.map((emp) => buildPayload(emp));

      const updated = await this.prisma.$transaction(async (tx) => {
        if (staleUnpaidIds.length > 0) {
          await tx.payrollItem.deleteMany({
            where: { id: { in: staleUnpaidIds } },
          });
        }
        for (const payload of payloads) {
          await tx.payrollItem.create({
            data: { payrollRunId: lockedRun.id, ...payload },
          });
        }
        const agg = await tx.payrollItem.aggregate({
          where: { payrollRunId: lockedRun.id },
          _sum: { netPayable: true },
        });
        await tx.payrollRun.update({
          where: { id: lockedRun.id },
          data: { totalNetPay: agg._sum.netPayable ?? new Prisma.Decimal(0) },
        });
        return tx.payrollRun.findUnique({
          where: { id: lockedRun.id },
          include: { items: true },
        });
      });

      return {
        ...updated,
        alreadyApproved: true,
        addedCount: payloads.length,
        removedCount: staleUnpaidIds.length,
      };
    }

    let totalNet = new Prisma.Decimal(0);
    const itemPayloads = employees.map((emp) => {
      const payload = buildPayload(emp);
      totalNet = totalNet.add(payload.netPayable);
      return payload;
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
  @RequirePermission('payroll', PermissionAction.APPROVE)
  async approvePayrollRun(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    const scope = resolveResourceScope(req.user, 'payroll');
    if (!scope.isGlobal) {
      throw new ForbiddenException('Company-wide payroll scope is required to approve company payroll runs.');
    }
    const run = await this.prisma.payrollRun.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!run) throw new NotFoundException('Payroll run not found');
    if (run.status === 'APPROVED' || run.status === 'LOCKED') {
      throw new BadRequestException(`Payroll for ${run.periodMonth} is already ${run.status}.`);
    }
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
      paidDate?: string;
      payoutAmount?: string | number;
    },
  ) {
    const item = await this.prisma.payrollItem.findFirst({
      where: { id: itemId },
      include: { payrollRun: true },
    });
    if (!item || item.payrollRun.tenantId !== req.user.tenantId) {
      throw new NotFoundException('Payroll item not found');
    }
    if (item.payrollRun.status === 'DRAFT') {
      throw new BadRequestException(
        'Please approve the payroll run before paying salaries.',
      );
    }

    let requestedAmount: Prisma.Decimal | null = null;
    if (
      body.payoutAmount !== undefined &&
      body.payoutAmount !== null &&
      String(body.payoutAmount).trim() !== ''
    ) {
      const raw = String(body.payoutAmount).trim();
      const num = Number(raw);
      if (!Number.isFinite(num) || num <= 0) {
        throw new BadRequestException(
          'Salary payout amount must be a valid number greater than zero.',
        );
      }
      requestedAmount = new Prisma.Decimal(num.toFixed(2));
      if (requestedAmount.lte(0)) {
        throw new BadRequestException(
          'Salary payout amount must be at least 0.01.',
        );
      }
    }

    const emp = await this.prisma.employeeProfile.findUnique({
      where: { id: item.employeeId },
      select: { id: true, fullName: true, employeeCode: true, position: true, branchId: true },
    });
    this.assertBranchScope(req.user, 'payroll', emp?.branchId);
    const empBranch = emp?.branchId
      ? await this.prisma.branch.findUnique({
          where: { id: emp.branchId },
          select: { code: true },
        })
      : null;

    const { code: cashCode, label: method } = normalizeCashAccountCode(body.paymentMethod || 'BANK_TRANSFER');
    const paidAtIso =
      body.paidDate && /^\d{4}-\d{2}-\d{2}$/.test(body.paidDate.trim())
        ? `${body.paidDate.trim()}T12:00:00.000Z`
        : new Date().toISOString();

    const companyId = item.payrollRun.companyId;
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

    const { updated, wasFirstPayout, nextSnap, paidNetAmount, originalNetAmount, updatedRunTotal, journalEntry } =
      await this.prisma.$transaction(async (tx) => {
        const freshItem = await tx.payrollItem.findUnique({
          where: { id: item.id },
          include: { payrollRun: true },
        });
        if (!freshItem) throw new NotFoundException('Payroll item not found');
        const freshSnap = (freshItem.policySnapshot ?? {}) as Record<string, unknown>;
        const firstTime = freshSnap.payoutStatus !== 'PAID';
        if (!firstTime) {
          return {
            updated: freshItem,
            wasFirstPayout: false,
            nextSnap: freshSnap,
            paidNetAmount: freshItem.netPayable,
            originalNetAmount: freshItem.netPayable,
            updatedRunTotal: freshItem.payrollRun.totalNetPay,
            journalEntry: null,
          };
        }

        // Guard: never allow salary disbursement to an inactive, resigned, or soft-deleted employee.
        const empProfile = await tx.employeeProfile.findUnique({
          where: { id: freshItem.employeeId },
          select: { id: true, userId: true, isActive: true, contractStatus: true },
        });
        const empUser = empProfile
          ? await tx.user.findUnique({
              where: { id: empProfile.userId },
              select: { id: true, isActive: true, deletedAt: true },
            })
          : null;
        if (
          !empProfile ||
          !empProfile.isActive ||
          (empUser && (!empUser.isActive || empUser.deletedAt != null))
        ) {
          throw new BadRequestException(
            'Cannot pay salary: this employee is inactive, resigned, or deleted.',
          );
        }

        const originalNet = freshItem.netPayable;
        const effectiveNet = requestedAmount ?? originalNet;
        const delta = effectiveNet.sub(originalNet);
        const wasAdjusted = !delta.isZero();

        let nextBasicSalary = freshItem.basicSalary;
        let nextPerformanceAllowance = freshItem.performanceAllowance;
        let nextAdvanceDeduction = freshItem.advanceDeduction;
        let nextCustomBonus = new Prisma.Decimal(Number(freshSnap.customBonus ?? 0) || 0);
        let nextCustomBonusTitle =
          typeof freshSnap.customBonusTitle === 'string' && freshSnap.customBonusTitle.trim()
            ? freshSnap.customBonusTitle
            : null;
        let nextCustomDeduction = new Prisma.Decimal(Number(freshSnap.customDeduction ?? 0) || 0);
        let nextCustomDeductionTitle =
          typeof freshSnap.customDeductionTitle === 'string' && freshSnap.customDeductionTitle.trim()
            ? freshSnap.customDeductionTitle
            : null;

        const isCleanBasicSalary =
          nextPerformanceAllowance.isZero() && nextAdvanceDeduction.isZero();

        if (wasAdjusted && isCleanBasicSalary) {
          // Keep clean basic-only payslip reconciled: Basic = Net Payable = Actual Paid Amount
          nextBasicSalary = effectiveNet;
        } else if (delta.gt(0)) {
          nextPerformanceAllowance = nextPerformanceAllowance.add(delta);
          nextCustomBonus = nextCustomBonus.add(delta);
          nextCustomBonusTitle = nextCustomBonusTitle
            ? `${nextCustomBonusTitle} + Payout Adjustment`
            : 'Payout Adjustment';
        } else if (delta.lt(0)) {
          const absDelta = delta.abs();
          nextAdvanceDeduction = nextAdvanceDeduction.add(absDelta);
          nextCustomDeduction = nextCustomDeduction.add(absDelta);
          nextCustomDeductionTitle = nextCustomDeductionTitle
            ? `${nextCustomDeductionTitle} + Payout Adjustment`
            : 'Payout Adjustment';
        }

        const nextSnap = {
          ...freshSnap,
          salaryForMonth: freshItem.payrollRun.periodMonth,
          payoutStatus: 'PAID',
          paymentMethod: method,
          referenceNo:
            (body.referenceNo || '').trim() ||
            `SAL-${freshItem.payrollRun.periodMonth}-${randomBytes(3).toString('hex').toUpperCase()}`,
          remarks: (body.remarks || '').trim() || null,
          paidAt: freshSnap.paidAt ?? paidAtIso,
          paidBy: req.user.username || req.user.userId,
          paidAmount: effectiveNet.toFixed(2),
          ...(wasAdjusted
            ? {
                originalBasicSalary: freshItem.basicSalary.toFixed(2),
                originalNetPayable: originalNet.toFixed(2),
                amountAdjusted: true,
                customBonus: nextCustomBonus.toFixed(2),
                customBonusTitle: nextCustomBonusTitle,
                customDeduction: nextCustomDeduction.toFixed(2),
                customDeductionTitle: nextCustomDeductionTitle,
              }
            : {}),
        };

        const saved = await tx.payrollItem.update({
          where: { id: freshItem.id },
          data: {
            basicSalary: nextBasicSalary,
            performanceAllowance: nextPerformanceAllowance,
            advanceDeduction: nextAdvanceDeduction,
            netPayable: effectiveNet,
            policySnapshot: nextSnap as unknown as Prisma.InputJsonValue,
          },
          include: { payrollRun: true },
        });

        const agg = await tx.payrollItem.aggregate({
          where: { payrollRunId: freshItem.payrollRunId },
          _sum: { netPayable: true },
        });
        const newRunTotal = agg._sum.netPayable ?? effectiveNet;

        const updatedRun = await tx.payrollRun.update({
          where: { id: freshItem.payrollRunId },
          data: { totalNetPay: newRunTotal },
        });

        // Atomically post balanced Double-Entry GL Expense inside the same transaction
        let createdJournal: { id: string; entryNumber: string } | null = null;
        if (firstTime && effectiveNet.gt(0)) {
          const branchTag = formatJournalBranchTag(empBranch?.code);
          const entryNumber = `JE-${Date.now()}-${randomBytes(2).toString('hex').toUpperCase()}`;
          createdJournal = await tx.journalEntry.create({
            data: {
              tenantId: req.user.tenantId,
              companyId,
              entryNumber,
              entryDate: new Date(paidAtIso.slice(0, 10)),
              description: `[EXPENSE] ${branchTag}Staff Salary Payout (For ${freshItem.payrollRun.periodMonth}) — ${emp?.fullName ?? 'Employee'} [${method}]${!effectiveNet.equals(originalNet) ? ` (Adjusted from ${originalNet.toFixed(2)})` : ''}`,
              status: 'POSTED',
              createdById: req.user.userId,
              lines: {
                create: [
                  {
                    accountId: salAcc.id,
                    debit: effectiveNet,
                    credit: new Prisma.Decimal(0),
                    currency: 'BDT',
                    exchangeRate: new Prisma.Decimal(1),
                  },
                  {
                    accountId: cashAcc.id,
                    debit: new Prisma.Decimal(0),
                    credit: effectiveNet,
                    currency: 'BDT',
                    exchangeRate: new Prisma.Decimal(1),
                  },
                ],
              },
            },
            select: { id: true, entryNumber: true },
          });
        }

        return {
          updated: { ...saved, payrollRun: updatedRun },
          wasFirstPayout: firstTime,
          nextSnap,
          paidNetAmount: effectiveNet,
          originalNetAmount: originalNet,
          updatedRunTotal: newRunTotal,
          journalEntry: createdJournal,
        };
      });

    const netAmt = Number(paidNetAmount ?? 0);
    if (wasFirstPayout && journalEntry) {
      await this.auditService.log({
        tenantId: req.user.tenantId,
        actorId: req.user.userId,
        action: 'JOURNAL_POSTED',
        entityType: 'JournalEntry',
        entityId: journalEntry.id,
        afterJson: {
          entryNumber: journalEntry.entryNumber,
          totalDebit: paidNetAmount.toFixed(4),
        },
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
        originalNetPayable: Number(originalNetAmount),
        netPayable: netAmt,
        updatedRunTotalNetPay: Number(updatedRunTotal),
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
    const ownIds = scope.ownUserIdOnly
      ? await resolveOwnStaffIds(this.prisma, req.user.tenantId, scope.ownUserIdOnly)
      : undefined;

    const [list, employees, branches, branchContacts] = await Promise.all([
      this.prisma.commissionSnapshot.findMany({
        where: {
          tenantId: req.user.tenantId,
          status: { notIn: ['VOIDED', 'REVERSED'] },
          ...(scope.enforcedBranchId
            ? { serviceCase: { branchId: scope.enforcedBranchId } }
            : {}),
          ...(ownIds ? { beneficiaryId: { in: ownIds } } : {}),
        },
        include: {
          serviceCase: {
            include: {
              customer: {
                select: {
                  fullName: true,
                  customerCode: true,
                },
              },
              invoices: {
                where: { isCancelled: false },
                select: { status: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 2000,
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
        select: {
          id: true,
          name: true,
          code: true,
          address: true,
          city: true,
          country: true,
        },
      }),
      getBranchContactMap(this.prisma, req.user.tenantId),
    ]);
    const empMap = new Map(employees.map((e) => [e.id, e]));
    const branchMap = new Map(
      branches.map((b) => {
        const contact = branchContacts.get(b.id);
        return [
          b.id,
          {
            ...b,
            phone: contact?.phone ?? null,
            email: contact?.email ?? null,
          },
        ];
      }),
    );
    return list
      .filter((c) => {
        const scStatus = String(c.serviceCase?.status ?? '').toUpperCase();
        if ((scStatus === 'CANCELLED' || scStatus === 'REFUNDED') && c.status !== 'SETTLED') {
          return false;
        }
        const invs = c.serviceCase?.invoices ?? [];
        const allRefunded =
          invs.length > 0 && invs.every((i) => i.status === 'REFUNDED');
        return !(allRefunded && c.status !== 'SETTLED');
      })
      .map((c) => {
        const emp = empMap.get(c.beneficiaryId) ?? null;
        const resolvedBranchId = c.serviceCase?.branchId ?? emp?.branchId ?? null;
        const branch = resolvedBranchId ? branchMap.get(resolvedBranchId) ?? null : null;
        return {
          ...c,
          employee: emp,
          branch,
        };
      });
  }

  @Patch('commissions/:id/settle')
  @RequirePermission('commissions', PermissionAction.EDIT)
  async settleCommission(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body?: { paymentMethod?: string },
  ) {
    const snap = await this.prisma.commissionSnapshot.findFirst({
      where: { id, tenantId: req.user.tenantId },
      include: {
        serviceCase: {
          select: {
            caseCode: true,
            status: true,
            companyId: true,
            branchId: true,
            assignedStaffId: true,
            invoices: { where: { isCancelled: false }, select: { status: true } },
          },
        },
      },
    });
    if (!snap) throw new NotFoundException('Commission record not found');
    await this.assertCaseScope(req.user, 'commissions', snap.serviceCase);
    if (snap.status === 'VOIDED' || snap.status === 'REVERSED') {
      throw new BadRequestException('Cannot settle a voided or reversed commission.');
    }
    const scStatus = String(snap.serviceCase?.status ?? '').toUpperCase();
    if (scStatus === 'CANCELLED' || scStatus === 'REFUNDED') {
      throw new BadRequestException(
        'Cannot settle commission for a cancelled or refunded service case.',
      );
    }
    const scInvs = snap.serviceCase?.invoices ?? [];
    if (scInvs.length > 0 && scInvs.every((i) => i.status === 'REFUNDED')) {
      throw new BadRequestException(
        'Cannot settle commission for a refunded service case.',
      );
    }

    const amt = Number(snap.commissionAmt ?? 0);
    const { code: cashCode, label: method } = normalizeCashAccountCode(body?.paymentMethod || 'CASH');
    const emp = await this.prisma.employeeProfile.findFirst({
      where: {
        tenantId: req.user.tenantId,
        OR: [{ id: snap.beneficiaryId }, { userId: snap.beneficiaryId }],
      },
      select: { fullName: true, employeeCode: true, branchId: true, userId: true },
    });
    if (
      !req.user.isOwnership &&
      (snap.beneficiaryId === req.user.userId || emp?.userId === req.user.userId)
    ) {
      throw new ForbiddenException(
        'Segregation of duties violation: you cannot settle your own commission payout.',
      );
    }
    const resolvedBranchId = snap.serviceCase?.branchId ?? emp?.branchId ?? null;
    const branchRow = resolvedBranchId
      ? await this.prisma.branch.findUnique({
          where: { id: resolvedBranchId },
          select: { code: true },
        })
      : null;

    let cashAcc: { id: string } | null = null;
    let commAcc: { id: string } | null = null;
    if (amt > 0 && snap.serviceCase?.companyId) {
      const companyId = snap.serviceCase.companyId;
      [cashAcc, commAcc] = await Promise.all([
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
          select: { id: true },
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
          select: { id: true },
        }),
      ]);
    }

    const { updated, journalEntry } = await this.prisma.$transaction(async (tx) => {
      const settled = await tx.commissionSnapshot.updateMany({
        where: {
          id: snap.id,
          tenantId: req.user.tenantId,
          status: { notIn: ['SETTLED', 'VOIDED', 'REVERSED'] },
        },
        data: { status: 'SETTLED' },
      });
      const fresh =
        (await tx.commissionSnapshot.findUnique({ where: { id: snap.id } })) ?? snap;

      let createdJournal: { id: string; entryNumber: string } | null = null;
      if (settled.count === 1 && amt > 0 && snap.serviceCase?.companyId && cashAcc && commAcc) {
        const branchTag = formatJournalBranchTag(branchRow?.code);
        const entryNumber = `JE-${Date.now()}-${randomBytes(2).toString('hex').toUpperCase()}`;
        const decAmt = new Prisma.Decimal(amt.toFixed(2));
        createdJournal = await tx.journalEntry.create({
          data: {
            tenantId: req.user.tenantId,
            companyId: snap.serviceCase.companyId,
            entryNumber,
            entryDate: new Date(new Date().toISOString().slice(0, 10)),
            description: `[EXPENSE] ${branchTag}Commission Payout — ${emp?.fullName ?? 'Staff'} (${snap.serviceCase.caseCode}) [${method}]`,
            status: 'POSTED',
            createdById: req.user.userId,
            lines: {
              create: [
                {
                  accountId: commAcc.id,
                  debit: decAmt,
                  credit: new Prisma.Decimal(0),
                  currency: 'BDT',
                  exchangeRate: new Prisma.Decimal(1),
                },
                {
                  accountId: cashAcc.id,
                  debit: new Prisma.Decimal(0),
                  credit: decAmt,
                  currency: 'BDT',
                  exchangeRate: new Prisma.Decimal(1),
                },
              ],
            },
          },
          select: { id: true, entryNumber: true },
        });
      }
      return { updated: fresh, journalEntry: createdJournal };
    });

    if (journalEntry) {
      await this.auditService.log({
        tenantId: req.user.tenantId,
        actorId: req.user.userId,
        action: 'JOURNAL_POSTED',
        entityType: 'JournalEntry',
        entityId: journalEntry.id,
        afterJson: {
          entryNumber: journalEntry.entryNumber,
          totalDebit: amt.toFixed(4),
        },
      });
    }
    return updated;
  }

  @Post('commissions/split')
  @RequirePermission('commissions', PermissionAction.CREATE)
  async recordCommissionSplit(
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
    const sc = await this.prisma.serviceCase.findFirst({
      where: { id: body.serviceCaseId, tenantId: req.user.tenantId },
      select: { branchId: true, assignedStaffId: true },
    });
    if (!sc) throw new NotFoundException('Service case not found');
    await this.assertCaseScope(req.user, 'commissions', sc);
    return this.financeService.recordCommissionSplit(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }

  @Get('credit-notes')
  @RequirePermission('invoices', PermissionAction.VIEW)
  async listCreditNotes(@Req() req: Request & { user: AuthenticatedUser }) {
    const scope = resolveResourceScope(req.user, 'invoices');
    if (scope.ownUserIdOnly) {
      const ownIds = await resolveOwnStaffIds(
        this.prisma,
        req.user.tenantId,
        scope.ownUserIdOnly,
      );
      const ownInvoices = await this.prisma.invoice.findMany({
        where: {
          tenantId: req.user.tenantId,
          serviceCase: { assignedStaffId: { in: ownIds } },
        },
        select: { id: true },
      });
      if (ownInvoices.length === 0) return [];
      return this.prisma.creditNote.findMany({
        where: {
          tenantId: req.user.tenantId,
          invoiceId: { in: ownInvoices.map((i) => i.id) },
          ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
    }
    return this.prisma.creditNote.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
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
      include: { serviceCase: { select: { branchId: true, assignedStaffId: true } } },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    await this.assertCaseScope(req.user, 'invoices', {
      branchId: invoice.branchId ?? invoice.serviceCase?.branchId,
      assignedStaffId: invoice.serviceCase?.assignedStaffId,
    });
    if (invoice.isCancelled || invoice.status === 'REFUNDED') {
      throw new BadRequestException(
        'This invoice is already refunded or cancelled.',
      );
    }

    const kind = body.kind ?? 'REFUND';
    const { code: cashCode, label: method } = normalizeCashAccountCode(body.method || 'CASH');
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

    const [refundAcc, cashAcc, invBranch] = await Promise.all([
      this.prisma.account.upsert({
        where: { companyId_code: { companyId: invoice.companyId, code: '4900-REFUNDS' } },
        update: { type: 'REVENUE' },
        create: {
          tenantId: req.user.tenantId,
          companyId: invoice.companyId,
          code: '4900-REFUNDS',
          name: 'Sales Refunds & Credit Notes',
          // Contra-revenue account (reduces revenue, NOT an operating expense)
          type: 'REVENUE',
        },
      }),
      this.prisma.account.upsert({
        where: { companyId_code: { companyId: invoice.companyId, code: cashCode } },
        update: {},
        create: {
          tenantId: req.user.tenantId,
          companyId: invoice.companyId,
          code: cashCode,
          name: `${method} Account`,
          type: 'ASSET',
        },
      }),
      invoice.branchId
        ? this.prisma.branch.findUnique({
            where: { id: invoice.branchId },
            select: { code: true },
          })
        : Promise.resolve(null),
    ]);
    // A cash refund reduces cash; a credit note/adjustment reduces the receivable instead.
    const creditAcc =
      kind === 'REFUND'
        ? cashAcc
        : await this.prisma.account.upsert({
            where: { companyId_code: { companyId: invoice.companyId, code: '1020-AR' } },
            update: {},
            create: {
              tenantId: req.user.tenantId,
              companyId: invoice.companyId,
              code: '1020-AR',
              name: 'Accounts Receivable',
              type: 'ASSET',
            },
          });

    const result = await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${id}::uuid FOR UPDATE`;
      }
      const freshInvoice = await tx.invoice.findFirst({
        where: { id, tenantId: req.user.tenantId },
      });
      if (!freshInvoice) throw new NotFoundException('Invoice not found');
      if (freshInvoice.isCancelled || freshInvoice.status === 'REFUNDED') {
        throw new BadRequestException('This invoice is already refunded or cancelled.');
      }
      if (kind === 'REFUND' && amt.gt(freshInvoice.paidAmount)) {
        throw new BadRequestException(
          `Refund amount (${amt.toFixed(2)}) cannot exceed confirmed paid amount (${freshInvoice.paidAmount.toFixed(2)}).`,
        );
      }
      if (kind !== 'REFUND' && amt.gt(freshInvoice.totalAmount)) {
        throw new BadRequestException(
          `Credit note amount (${amt.toFixed(2)}) cannot exceed invoice total (${freshInvoice.totalAmount.toFixed(2)}).`,
        );
      }
      if (kind !== 'REFUND' && freshInvoice.totalAmount.sub(amt).lt(freshInvoice.paidAmount)) {
        const maxAdjustable = Prisma.Decimal.max(
          new Prisma.Decimal(0),
          freshInvoice.totalAmount.sub(freshInvoice.paidAmount),
        );
        throw new BadRequestException(
          `Credit note / adjustment (${amt.toFixed(2)}) cannot reduce invoice total below confirmed paid amount (${freshInvoice.paidAmount.toFixed(2)}). Max credit note is ${maxAdjustable.toFixed(2)}; use Cash Refund to return paid funds.`,
        );
      }

      // Guard against accidental double-clicks creating duplicate partial refunds/credit notes.
      const recentDuplicate = await tx.creditNote.findFirst({
        where: {
          tenantId: req.user.tenantId,
          invoiceId: freshInvoice.id,
          kind,
          amount: amt,
          reason: body.reason.trim(),
          createdAt: { gte: new Date(Date.now() - 10_000) },
        },
        select: { creditNoteNumber: true },
      });
      if (recentDuplicate) {
        throw new ConflictException(
          `Duplicate ${kind} detected (${recentDuplicate.creditNoteNumber}). Please wait a moment and refresh before retrying.`,
        );
      }

      const cn = await tx.creditNote.create({
        data: {
          tenantId: req.user.tenantId,
          companyId: freshInvoice.companyId,
          branchId: freshInvoice.branchId,
          creditNoteNumber: cnNum,
          invoiceId: freshInvoice.id,
          kind,
          method,
          amount: amt,
          reason: body.reason.trim(),
          createdById: req.user.userId,
        },
      });

      const nextPaid =
        kind === 'REFUND'
          ? Prisma.Decimal.max(new Prisma.Decimal(0), freshInvoice.paidAmount.sub(amt))
          : freshInvoice.paidAmount;
      const nextTotal =
        kind === 'REFUND'
          ? freshInvoice.totalAmount
          : Prisma.Decimal.max(new Prisma.Decimal(0), freshInvoice.totalAmount.sub(amt));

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

      if (invoice.serviceCaseId) {
        if (kind === 'REFUND') {
          await this.syncServiceCaseFromInvoices(tx, req.user.tenantId, invoice.serviceCaseId);
          if (nextStatus === 'REFUNDED') {
            await tx.commissionSnapshot.updateMany({
              where: {
                tenantId: req.user.tenantId,
                serviceCaseId: invoice.serviceCaseId,
                status: { not: 'SETTLED' },
              },
              data: { status: 'VOIDED' },
            });
          }
        } else {
          // Charge adjustment / credit note directly reduces active invoice total & ServiceCase sellingPrice
          await this.syncServiceCaseFromInvoices(tx, req.user.tenantId, invoice.serviceCaseId);
        }
      }

      const branchTag = formatJournalBranchTag(invBranch?.code);
      const entryNumber = `JE-${Date.now()}-${randomBytes(2).toString('hex').toUpperCase()}`;
      const journalEntry = await tx.journalEntry.create({
        data: {
          tenantId: req.user.tenantId,
          companyId: freshInvoice.companyId,
          entryNumber,
          entryDate: new Date(new Date().toISOString().slice(0, 10)),
          description: `[${kind}] ${branchTag}${cnNum} on ${freshInvoice.invoiceNumber} — ${body.reason.trim()}`,
          status: 'POSTED',
          createdById: req.user.userId,
          lines: {
            create: [
              {
                accountId: refundAcc.id,
                debit: amt,
                credit: new Prisma.Decimal(0),
                currency: 'BDT',
                exchangeRate: new Prisma.Decimal(1),
              },
              {
                accountId: creditAcc.id,
                debit: new Prisma.Decimal(0),
                credit: amt,
                currency: 'BDT',
                exchangeRate: new Prisma.Decimal(1),
              },
            ],
          },
        },
        include: { lines: true },
      });

      return { creditNote: cn, invoice: updatedInvoice, journalEntry };
    });

    await this.auditService.log({
      tenantId: req.user.tenantId,
      actorId: req.user.userId,
      action: 'JOURNAL_POSTED',
      entityType: 'JournalEntry',
      entityId: result.journalEntry.id,
      afterJson: {
        entryNumber: result.journalEntry.entryNumber,
        totalDebit: amt.toFixed(4),
      },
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

    const [allTenantBranches, cases, invoices, payments, rawCreditNotes, cancelledInvoices, allJournals, commissions] =
      await Promise.all([
        this.prisma.branch.findMany({
          where: { tenantId: req.user.tenantId },
        }),
        this.prisma.serviceCase.findMany({
          where: {
            tenantId: req.user.tenantId,
            // Preserve recognized revenue & genuine non-recoverable supplier costs
            // for refunded cases so refunds are deducted once as contra-revenue.
            status: { notIn: ['CANCELLED'] },
            ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
            ...(ownIds ? { assignedStaffId: { in: ownIds } } : {}),
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
        }),
        this.prisma.invoice.findMany({
          where: {
            tenantId: req.user.tenantId,
            isCancelled: false,
            status: { notIn: ['REFUNDED', 'CANCELLED'] },
            serviceCase: {
              status: { notIn: ['CANCELLED'] },
              ...(ownIds ? { assignedStaffId: { in: ownIds } } : {}),
            },
            ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
        }),
        this.prisma.payment.findMany({
          where: {
            tenantId: req.user.tenantId,
            invoice: {
              isCancelled: false,
              // Keep payments from REFUNDED invoices so cash refunds subtract once
              // below (avoiding negative method totals and fake unlogged collections).
              ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
              serviceCase: {
                status: { notIn: ['CANCELLED'] },
                ...(ownIds ? { assignedStaffId: { in: ownIds } } : {}),
              },
            },
            ...(dateFilter ? { receivedAt: dateFilter } : {}),
          },
        }),
        ownIds
          ? this.prisma.invoice
              .findMany({
                where: {
                  tenantId: req.user.tenantId,
                  serviceCase: { assignedStaffId: { in: ownIds } },
                },
                select: { id: true },
              })
              .then((invs) =>
                invs.length === 0
                  ? []
                  : this.prisma.creditNote.findMany({
                      where: {
                        tenantId: req.user.tenantId,
                        invoiceId: { in: invs.map((i) => i.id) },
                        ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
                        ...(dateFilter ? { createdAt: dateFilter } : {}),
                      },
                    }),
              )
          : this.prisma.creditNote.findMany({
              where: {
                tenantId: req.user.tenantId,
                ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
                ...(dateFilter ? { createdAt: dateFilter } : {}),
              },
            }),
        this.prisma.invoice.findMany({
          where: {
            tenantId: req.user.tenantId,
            serviceCase: { status: 'CANCELLED' },
          },
          select: { id: true },
        }),
        scope.ownUserIdOnly
          ? Promise.resolve([])
          : this.prisma.journalEntry.findMany({
              where: {
                tenantId: req.user.tenantId,
                // Include both POSTED and REVERSED entries because reversals post a contra-entry
                // (status = POSTED); summing both ensures reversed journals net cleanly to 0.00.
                status: { in: ['POSTED', 'REVERSED'] },
                ...(dateFilter ? { entryDate: dateFilter } : {}),
              },
              include: { lines: { include: { account: true } } },
            }),
        this.prisma.commissionSnapshot.findMany({
          where: {
            tenantId: req.user.tenantId,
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
                  ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
                  ...(ownIds ? { assignedStaffId: { in: ownIds } } : {}),
                },
              },
            ],
          },
          include: { serviceCase: { select: { branchId: true } } },
        }),
      ]);

    const branches = scope.enforcedBranchId
      ? allTenantBranches.filter((b) => b.id === scope.enforcedBranchId)
      : allTenantBranches;
    const knownBranchCodes = new Set(
      allTenantBranches.map((b) => String(b.code || '').trim().toUpperCase()).filter(Boolean),
    );
    const targetBranchCode = scope.enforcedBranchId
      ? allTenantBranches.find((b) => b.id === scope.enforcedBranchId)?.code ?? null
      : null;
    const journals = scope.enforcedBranchId
      ? targetBranchCode
        ? allJournals.filter((j) =>
            matchesJournalBranch(j.description, targetBranchCode, knownBranchCodes),
          )
        : []
      : allJournals;

    // Exclude credit notes/refunds belonging to CANCELLED cases (whose revenue is excluded).
    const cancelledInvoiceIds = new Set(cancelledInvoices.map((i) => i.id));
    const creditNotes = rawCreditNotes.filter(
      (cn) => !cancelledInvoiceIds.has(cn.invoiceId),
    );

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
      if (m === 'CASH') methodTotals.CASH += val;
      else if (m === 'BANK' || m === 'BANK_TRANSFER') methodTotals.BANK += val;
      else if (
        m === 'MOBILE_BANKING' ||
        m === 'BKASH' ||
        m === 'NAGAD' ||
        m === 'ROCKET' ||
        m === 'UPAY'
      ) {
        methodTotals.MOBILE_BANKING += val;
      } else if (m === 'CARD') methodTotals.CARD += val;
      else methodTotals.OTHER += val;
      if (new Date(p.receivedAt).toISOString().slice(0, 10) === todayStr) {
        dailyCollections += val;
      }
    }
    // Cash refunds reduce the channel totals (credit notes only reduce invoice/revenue).
    for (const cn of creditNotes) {
      if (cn.kind !== 'REFUND') continue;
      const val = Number(cn.amount || 0);
      const m = (cn.method || 'CASH').toUpperCase();
      if (m === 'CASH') methodTotals.CASH -= val;
      else if (m === 'BANK' || m === 'BANK_TRANSFER') methodTotals.BANK -= val;
      else if (
        m === 'MOBILE_BANKING' ||
        m === 'BKASH' ||
        m === 'NAGAD' ||
        m === 'ROCKET' ||
        m === 'UPAY'
      ) {
        methodTotals.MOBILE_BANKING -= val;
      } else if (m === 'CARD') methodTotals.CARD -= val;
      else methodTotals.OTHER -= val;
      if (new Date(cn.createdAt).toISOString().slice(0, 10) === todayStr) {
        dailyCollections -= val;
      }
    }

    const pnl = computeProfitAndLossSummary({
      cases,
      creditNotes,
      journals,
      commissions,
    });

    const totalInvoiced = invoices.reduce(
      (s, i) => s + Number(i.totalAmount || 0),
      0,
    );
    const totalCollected = invoices.reduce(
      (s, i) => s + Number(i.paidAmount || 0),
      0,
    );
    const totalOutstandingReceivables = invoices.reduce(
      (s, i) => s + Math.max(0, Number(i.totalAmount || 0) - Number(i.paidAmount || 0)),
      0,
    );

    const paymentTableTotal =
      methodTotals.CASH +
      methodTotals.BANK +
      methodTotals.MOBILE_BANKING +
      methodTotals.CARD +
      methodTotals.OTHER;
    const unloggedAdvanceCollection = Math.max(0, totalCollected - paymentTableTotal);

    const branchIdSet = new Set(branches.map((b) => b.id));
    const allBranchReports = branches.map((b) => {
      const bCases = cases.filter((c) => c.branchId === b.id);
      const bInvs = invoices.filter((i) => i.branchId === b.id);
      const bComms = commissions.filter((c) => c.serviceCase?.branchId === b.id);
      const bRefunds = creditNotes.filter(
        (cn) => cn.branchId === b.id && cn.kind === 'REFUND',
      );

      const rev = bCases.reduce((s, c) => s + Number(c.sellingPrice || 0), 0);
      const sup = bCases.reduce((s, c) => s + Number(c.supplierCost || 0), 0);
      const invTot = bInvs.reduce((s, i) => s + Number(i.totalAmount || 0), 0);
      const invPaid = bInvs.reduce((s, i) => s + Number(i.paidAmount || 0), 0);
      const commTot = bComms.reduce((s, c) => s + Number(c.commissionAmt || 0), 0);
      const refTot = bRefunds.reduce((s, r) => s + Number(r.amount || 0), 0);
      const netRev = rev - refTot;
      const isArchived = !b.isActive || Boolean(b.deletedAt);

      return {
        branchId: b.id,
        branchCode: b.code,
        branchName: b.name,
        city: b.city,
        isActive: b.isActive && !b.deletedAt,
        isArchived,
        caseCount: bCases.length,
        revenue: netRev,
        grossRevenue: rev,
        supplierCost: sup,
        grossProfit: netRev - sup,
        invoiced: invTot,
        collected: invPaid,
        outstandingDue: Math.max(0, invTot - invPaid),
        commissions: commTot,
        refunds: refTot,
        netBranchContribution: netRev - sup - commTot,
      };
    });

    // Keep all active branches, plus archived/deleted branches ONLY when they
    // carry legitimate historical transactions (hiding empty deleted test branches).
    const branchReports = allBranchReports.filter(
      (b) =>
        !b.isArchived ||
        b.caseCount > 0 ||
        b.invoiced > 0 ||
        b.collected > 0 ||
        b.commissions > 0 ||
        b.refunds > 0,
    );

    // Report orphaned/missing Branch IDs separately instead of inventing a branch.
    const orphanCases = cases.filter((c) => !c.branchId || !branchIdSet.has(c.branchId));
    const orphanInvs = invoices.filter((i) => !i.branchId || !branchIdSet.has(i.branchId));
    const orphanComms = commissions.filter(
      (c) => !c.serviceCase?.branchId || !branchIdSet.has(c.serviceCase.branchId),
    );
    const orphanRefunds = creditNotes.filter(
      (cn) => cn.kind === 'REFUND' && (!cn.branchId || !branchIdSet.has(cn.branchId)),
    );
    if (
      !scope.enforcedBranchId &&
      (orphanCases.length > 0 ||
        orphanInvs.length > 0 ||
        orphanComms.length > 0 ||
        orphanRefunds.length > 0)
    ) {
      const rev = orphanCases.reduce((s, c) => s + Number(c.sellingPrice || 0), 0);
      const sup = orphanCases.reduce((s, c) => s + Number(c.supplierCost || 0), 0);
      const invTot = orphanInvs.reduce((s, i) => s + Number(i.totalAmount || 0), 0);
      const invPaid = orphanInvs.reduce((s, i) => s + Number(i.paidAmount || 0), 0);
      const commTot = orphanComms.reduce((s, c) => s + Number(c.commissionAmt || 0), 0);
      const refTot = orphanRefunds.reduce((s, r) => s + Number(r.amount || 0), 0);
      const netRev = rev - refTot;
      branchReports.push({
        branchId: '__UNASSIGNED__',
        branchCode: 'UNASSIGNED',
        branchName: 'Unassigned / Orphaned Records',
        city: '',
        isActive: false,
        isArchived: true,
        caseCount: orphanCases.length,
        revenue: netRev,
        grossRevenue: rev,
        supplierCost: sup,
        grossProfit: netRev - sup,
        invoiced: invTot,
        collected: invPaid,
        outstandingDue: Math.max(0, invTot - invPaid),
        commissions: commTot,
        refunds: refTot,
        netBranchContribution: netRev - sup - commTot,
      });
    }

    return {
      profitAndLoss: pnl,
      cashAndBank: {
        cashCollection: methodTotals.CASH,
        bankCollection: methodTotals.BANK,
        mobileBankingCollection: methodTotals.MOBILE_BANKING,
        cardCollection: methodTotals.CARD,
        otherCollection: methodTotals.OTHER + unloggedAdvanceCollection,
        dailyCollections,
        totalInvoiced,
        totalCollected,
        outstandingReceivables: totalOutstandingReceivables,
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
    const scope = resolveResourceScope(req.user, 'invoices');
    return this.prisma.auditLog.findMany({
      where: {
        tenantId: req.user.tenantId,
        action: 'DOCUMENT_PRINTED',
        ...(!scope.isGlobal ? { actorId: req.user.userId } : {}),
      },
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
