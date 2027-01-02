import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { validateBinaryFileSignature } from '../rbac/scope.util';

export interface JournalLineInput {
  accountId: string;
  debit: string;
  credit: string;
  currency?: string;
  exchangeRate?: string;
}

export interface PayrollCalcInput {
  basicSalary: string;
  performanceAllowanceMax: string;
  kpiScorePercent: number; // e.g., >= 60 unlocks performance allowance
  overtimePay: string;
  holidayPay: string;
  lateFine: string;
  absentDeduction: string;
  advanceDeduction: string;
  taxDeduction: string;
}

export function calculateNetPayrollItem(input: PayrollCalcInput) {
  const basic = new Prisma.Decimal(input.basicSalary);
  const perfAllowance =
    input.kpiScorePercent >= 60
      ? new Prisma.Decimal(input.performanceAllowanceMax)
      : new Prisma.Decimal(0);
  const overtime = new Prisma.Decimal(input.overtimePay);
  const holiday = new Prisma.Decimal(input.holidayPay);

  const gross = basic.add(perfAllowance).add(overtime).add(holiday);

  const totalDeductions = new Prisma.Decimal(input.lateFine)
    .add(input.absentDeduction)
    .add(input.advanceDeduction)
    .add(input.taxDeduction);

  const netPayable = gross.sub(totalDeductions);

  return {
    basicSalary: basic,
    performanceAllowance: perfAllowance,
    overtimePay: overtime,
    holidayPay: holiday,
    totalDeductions,
    netPayable: netPayable.isNegative() ? new Prisma.Decimal(0) : netPayable,
  };
}

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async postJournalEntry(
    tenantId: string,
    actorId: string,
    input: {
      companyId: string;
      entryDate: string;
      description: string;
      lines: JournalLineInput[];
    },
  ) {
    if (!input.lines || input.lines.length < 2) {
      throw new BadRequestException(
        'Double-entry journal requires at least 2 lines.',
      );
    }

    let totalDebit = new Prisma.Decimal(0);
    let totalCredit = new Prisma.Decimal(0);

    for (const line of input.lines) {
      const d = new Prisma.Decimal(line.debit);
      const c = new Prisma.Decimal(line.credit);
      if (d.isNegative() || c.isNegative()) {
        throw new BadRequestException('Debit and credit amounts must be non-negative.');
      }
      totalDebit = totalDebit.add(d);
      totalCredit = totalCredit.add(c);
    }

    if (!totalDebit.equals(totalCredit) || totalDebit.isZero()) {
      throw new BadRequestException(
        `Unbalanced journal entry: debit (${totalDebit.toFixed(4)}) != credit (${totalCredit.toFixed(4)})`,
      );
    }

    const entryNumber = `JE-${Date.now()}-${randomBytes(2).toString('hex').toUpperCase()}`;
    const entry = await this.prisma.journalEntry.create({
      data: {
        tenantId,
        companyId: input.companyId,
        entryNumber,
        entryDate: new Date(input.entryDate),
        description: input.description,
        status: 'POSTED',
        createdById: actorId,
        lines: {
          create: input.lines.map((l) => ({
            accountId: l.accountId,
            debit: new Prisma.Decimal(l.debit),
            credit: new Prisma.Decimal(l.credit),
            currency: l.currency ?? 'BDT',
            exchangeRate: new Prisma.Decimal(l.exchangeRate ?? '1'),
          })),
        },
      },
      include: { lines: true },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'JOURNAL_POSTED',
      entityType: 'JournalEntry',
      entityId: entry.id,
      afterJson: { entryNumber, totalDebit: totalDebit.toFixed(4) },
    });

    return entry;
  }

  async reverseJournalEntry(
    tenantId: string,
    actorId: string,
    entryId: string,
    reason: string,
  ) {
    const original = await this.prisma.journalEntry.findFirst({
      where: { id: entryId, tenantId },
      include: { lines: true },
    });
    if (!original) {
      throw new NotFoundException('Journal entry not found');
    }
    if (original.status === 'REVERSED') {
      throw new ConflictException('Journal entry is already reversed');
    }

    const reversal = await this.prisma.$transaction(async (tx) => {
      await tx.journalEntry.update({
        where: { id: original.id },
        data: { status: 'REVERSED' },
      });

      return tx.journalEntry.create({
        data: {
          tenantId,
          companyId: original.companyId,
          entryNumber: `REV-${original.entryNumber}`,
          entryDate: new Date(),
          description: `Reversal of ${original.entryNumber}: ${reason}`,
          status: 'POSTED',
          reversalOfId: original.id,
          createdById: actorId,
          lines: {
            create: original.lines.map((l) => ({
              accountId: l.accountId,
              debit: l.credit,
              credit: l.debit,
              currency: l.currency,
              exchangeRate: l.exchangeRate,
            })),
          },
        },
        include: { lines: true },
      });
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'JOURNAL_REVERSED',
      entityType: 'JournalEntry',
      entityId: reversal.id,
      afterJson: { originalId: original.id, reason },
    });

    return reversal;
  }

  async recordIdempotentPayment(
    tenantId: string,
    actorId: string,
    input: {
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
    const existingPayment = await this.prisma.payment.findUnique({
      where: {
        tenantId_idempotencyKey: {
          tenantId,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });
    if (existingPayment) {
      return { payment: existingPayment, deduplicated: true };
    }

    const payAmount = new Prisma.Decimal(input.amount);
    if (payAmount.lte(0)) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }

    let payment;
    try {
      payment = await this.prisma.$transaction(async (tx) => {
        // Acquire a row-level lock on the target Invoice to prevent concurrent
        // double-payment race conditions / lost updates under READ COMMITTED.
        if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === 'function') {
          await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${input.invoiceId}::uuid FOR UPDATE`;
        }
        const invoice = await tx.invoice.findFirst({
          where: { id: input.invoiceId, tenantId, companyId: input.companyId },
        });
        if (!invoice) {
          throw new NotFoundException('Invoice not found');
        }
        if (invoice.isCancelled || invoice.status === 'REFUNDED' || invoice.status === 'CANCELLED') {
          throw new BadRequestException('Cannot record payment on a cancelled or refunded invoice');
        }

        const nextPaid = invoice.paidAmount.add(payAmount);
        if (nextPaid.gt(invoice.totalAmount)) {
          const due = Prisma.Decimal.max(
            new Prisma.Decimal(0),
            invoice.totalAmount.sub(invoice.paidAmount),
          );
          throw new BadRequestException(
            `Payment amount (${payAmount.toFixed(2)}) exceeds remaining due (${due.toFixed(2)}).`,
          );
        }
        const nextStatus = nextPaid.gte(invoice.totalAmount) ? 'PAID' : 'PARTIALLY_PAID';

        const created = await tx.payment.create({
          data: {
            tenantId,
            companyId: input.companyId,
            invoiceId: invoice.id,
            idempotencyKey: input.idempotencyKey,
            method: input.method,
            amount: payAmount,
            currency: input.currency ?? invoice.currency,
            exchangeRate: new Prisma.Decimal(input.exchangeRate ?? '1'),
            referenceNo: input.referenceNo,
            receivedById: actorId,
          },
        });

        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            paidAmount: nextPaid,
            status: nextStatus,
          },
        });

        const cleanPayCat = (input.paymentCategory ?? '').trim().slice(0, 200);
        if (invoice.serviceCaseId) {
          const activeCaseInvoices = tx.invoice?.findMany
            ? await tx.invoice.findMany({
                where: {
                  tenantId,
                  serviceCaseId: invoice.serviceCaseId,
                  isCancelled: false,
                  status: { notIn: ['CANCELLED', 'REFUNDED'] },
                },
                select: { paidAmount: true },
              })
            : [{ paidAmount: nextPaid }];
          const totalCasePaid = activeCaseInvoices.reduce(
            (sum, i) => sum.add(i.paidAmount),
            new Prisma.Decimal(0),
          );

          const sc = tx.serviceCase?.findUnique
            ? await tx.serviceCase.findUnique({
                where: { id: invoice.serviceCaseId },
                select: { id: true, subCategory: true, details: true },
              })
            : null;
          if (sc) {
            const prevDetails =
              sc.details && typeof sc.details === 'object' && !Array.isArray(sc.details)
                ? ({ ...(sc.details as Record<string, unknown>) })
                : {};
            if (cleanPayCat) {
              const prevMap =
                prevDetails.paymentCategories &&
                typeof prevDetails.paymentCategories === 'object' &&
                !Array.isArray(prevDetails.paymentCategories)
                  ? { ...(prevDetails.paymentCategories as Record<string, string>) }
                  : {};
              prevMap[created.id] = cleanPayCat;
              prevDetails.paymentCategories = prevMap;
              if (!prevDetails.paymentCategory) {
                prevDetails.paymentCategory = cleanPayCat;
              }
            }
            await tx.serviceCase.update({
              where: { id: sc.id },
              data: {
                advancePayment: totalCasePaid,
                ...(cleanPayCat
                  ? {
                      details: prevDetails as Prisma.InputJsonValue,
                      ...(!sc.subCategory ? { subCategory: cleanPayCat.slice(0, 80) } : {}),
                    }
                  : {}),
              },
            });
          }
        }

        return created;
      });
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === 'P2002') {
        const raced = await this.prisma.payment.findUnique({
          where: {
            tenantId_idempotencyKey: {
              tenantId,
              idempotencyKey: input.idempotencyKey,
            },
          },
        });
        if (raced) {
          return { payment: raced, deduplicated: true };
        }
      }
      throw err;
    }

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'PAYMENT_RECORDED',
      entityType: 'Payment',
      entityId: payment.id,
      afterJson: {
        amount: payAmount.toFixed(4),
        method: input.method,
        ...(input.paymentCategory?.trim()
          ? { paymentCategory: input.paymentCategory.trim().slice(0, 200) }
          : {}),
      },
    });

    return { payment, deduplicated: false };
  }

  async verifyInvoiceQrToken(token: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { qrVerifyToken: token },
      include: {
        serviceCase: {
          include: {
            customer: {
              select: {
                customerCode: true,
                fullName: true,
              },
            },
          },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException('Verification token not found');
    }

    const branch = invoice.branchId
      ? await this.prisma.branch.findUnique({
          where: { id: invoice.branchId },
          select: { name: true },
        })
      : null;

    const total = invoice.totalAmount;
    const paid = invoice.paidAmount;
    const isCancelled = invoice.isCancelled || invoice.status === 'CANCELLED';
    const isRefunded = invoice.status === 'REFUNDED';
    const authenticityStatus: 'VALID' | 'CANCELLED' | 'REFUNDED' = isCancelled
      ? 'CANCELLED'
      : isRefunded
        ? 'REFUNDED'
        : 'VALID';
    const rawDue = total.sub(paid);
    const due = isCancelled || isRefunded || rawDue.lt(0) ? new Prisma.Decimal(0) : rawDue;
    const fullName = invoice.serviceCase?.customer?.fullName ?? 'Valued Customer';
    const maskedCustomerName = fullName
      .split(' ')
      .filter(Boolean)
      .map((part: string) =>
        part.length <= 2
          ? `${part[0] ?? '*'}*`
          : `${part.slice(0, 2)}${'*'.repeat(Math.min(4, part.length - 2))}`,
      )
      .join(' ');

    try {
      await this.auditService.log({
        tenantId: invoice.tenantId,
        actorId: undefined,
        action: 'QR_VERIFIED',
        entityType: 'Invoice',
        entityId: invoice.id,
        afterJson: {
          source: 'PUBLIC_QR_SCANNER',
          invoiceNumber: invoice.invoiceNumber,
          authenticityStatus,
        },
      });
    } catch {
      // Never block public invoice verification if audit logging fails
    }

    const scDetails =
      invoice.serviceCase?.details &&
      typeof invoice.serviceCase.details === 'object' &&
      !Array.isArray(invoice.serviceCase.details)
        ? (invoice.serviceCase.details as Record<string, unknown>)
        : null;
    const paymentCategory =
      (typeof scDetails?.paymentCategory === 'string' && scDetails.paymentCategory.trim()) ||
      invoice.serviceCase?.subCategory ||
      null;

    return {
      authenticityStatus,
      invoiceNumber: invoice.invoiceNumber,
      invoiceType: invoice.invoiceType,
      status: invoice.status,
      isCancelled,
      issuedAt: invoice.issuedAt,
      branchName: branch?.name ?? 'Fly Foreign',
      customerCode: invoice.serviceCase?.customer?.customerCode ?? null,
      maskedCustomerName,
      serviceCategory: invoice.serviceCase?.category ?? null,
      paymentCategory,
      applicationCode: invoice.serviceCase?.caseCode ?? null,
      currency: invoice.currency,
      totalAmount: total.toFixed(2),
      paidAmount: paid.toFixed(2),
      dueAmount: due.toFixed(2),
      verifiedAt: new Date().toISOString(),
    };
  }

  async recordCommissionSplit(
    tenantId: string,
    actorId: string,
    input: {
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
    if (!input.splits || input.splits.length === 0) {
      throw new BadRequestException('At least one employee commission split is required');
    }

    const serviceCase = await this.prisma.serviceCase.findFirst({
      where: { id: input.serviceCaseId, tenantId, companyId: input.companyId },
    });
    if (!serviceCase) {
      throw new NotFoundException('Service application not found');
    }

    const base = new Prisma.Decimal(input.baseAmount);
    if (base.lte(0)) {
      throw new BadRequestException('Base amount must be greater than zero');
    }

    const createdSnapshots = await this.prisma.$transaction(async (tx) => {
      const records = [];
      for (const split of input.splits) {
        const rate = new Prisma.Decimal(split.rateOrAmount);
        if (rate.lt(0)) {
          throw new BadRequestException('Commission rate/amount cannot be negative');
        }
        const computed =
          split.basisType === 'PERCENTAGE'
            ? base.mul(rate).div(100)
            : rate;

        const policy = await tx.commissionPolicy.create({
          data: {
            tenantId,
            companyId: input.companyId,
            serviceCategory: serviceCase.category,
            commissionType: split.basisType,
            rateValue: rate,
            version: 1,
            effectiveFrom: new Date(),
            isActive: true,
            rulesJson: { roleLabel: split.roleLabel ?? 'CONSULTANT' },
          },
        });

        const snapshot = await tx.commissionSnapshot.create({
          data: {
            tenantId,
            companyId: input.companyId,
            serviceCaseId: serviceCase.id,
            beneficiaryId: split.employeeId,
            policyVersion: policy.version,
            baseAmount: base,
            commissionAmt: computed,
            status: 'APPROVED',
          },
        });
        records.push(snapshot);
      }
      return records;
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'COMMISSION_SPLIT_RECORDED',
      entityType: 'ServiceCase',
      entityId: serviceCase.id,
      afterJson: {
        splitCount: createdSnapshots.length,
        totalCommission: createdSnapshots
          .reduce((acc, s) => acc.add(s.commissionAmt), new Prisma.Decimal(0))
          .toFixed(2),
      },
    });

    return {
      serviceCaseId: serviceCase.id,
      snapshots: createdSnapshots,
    };
  }

  async uploadInvoicePaymentSlip(
    tenantId: string,
    actorId: string,
    invoiceId: string,
    dataUrl: string,
  ) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, tenantId },
      include: { serviceCase: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const cat = await this.prisma.businessCategory.findUnique({
      where: {
        tenantId_code: { tenantId, code: invoice.serviceCase.category },
      },
    });
    if (cat && !cat.allowCustomerPaymentUpload) {
      throw new BadRequestException(
        `Customer payment upload is currently disabled for sector ${cat.name}.`,
      );
    }

    const match = /^data:(image\/(?:jpeg|jpg|png|webp)|application\/pdf);base64,(.+)$/i.exec(
      dataUrl.trim(),
    );
    if (!match) {
      throw new BadRequestException(
        'Payment slip must be PDF, JPEG, PNG, or WEBP.',
      );
    }
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 2 * 1024 * 1024) {
      throw new BadRequestException('Payment slip must be 2 MB or smaller.');
    }

    const fs = await import('fs');
    const path = await import('path');
    const baseDir = process.env.VERCEL ? '/tmp' : process.cwd();
    const dir = path.resolve(baseDir, 'uploads', 'payment-slips', tenantId);
    fs.mkdirSync(dir, { recursive: true });
    const { detectedExt } = validateBinaryFileSignature(
      buf,
      `slip.${match[1].includes('pdf') ? 'pdf' : match[1].includes('png') ? 'png' : match[1].includes('webp') ? 'webp' : 'jpg'}`,
      match[1],
      'PDF,JPG,JPEG,PNG,WEBP',
    );
    const ext = detectedExt.toLowerCase();
    const fname = `${invoice.invoiceNumber}-${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(dir, fname), buf);

    const slipUrl = `/api/v1/finance/invoices/${invoice.id}/payment-slip/${fname}`;
    const updated = await this.prisma.invoice.update({
      where: { id: invoice.id },
      data: { paymentSlipUrl: slipUrl },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'INVOICE_PAYMENT_SLIP_UPLOADED',
      entityType: 'Invoice',
      entityId: invoice.id,
      afterJson: { slipUrl },
    });

    return updated;
  }

  async getPaymentSlipFile(tenantId: string, invoiceId: string, fileName: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, tenantId },
      select: { id: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    const fs = await import('fs');
    const path = await import('path');
    const baseDir = process.env.VERCEL ? '/tmp' : process.cwd();
    const dir = path.resolve(baseDir, 'uploads', 'payment-slips', tenantId);
    const safeName = path.basename(fileName);
    const resolved = path.resolve(dir, safeName);
    if (!resolved.startsWith(dir + path.sep) || !fs.existsSync(resolved)) {
      throw new NotFoundException('Payment slip file not found');
    }
    return resolved;
  }

  async saveJournalReceipt(
    tenantId: string,
    companyId: string,
    actorId: string,
    entryId: string,
    entryNumber: string,
    dataUrl: string,
    originalFileName?: string,
  ) {
    if (!dataUrl || typeof dataUrl !== 'string') {
      throw new BadRequestException('Receipt file data is required.');
    }
    const match = /^data:(application\/pdf|image\/jpeg|image\/jpg|image\/png|image\/webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(
      dataUrl.trim(),
    );
    if (!match) {
      throw new BadRequestException('Receipt must be PDF, JPG, PNG, or WEBP.');
    }
    const rawMime = match[1].toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (buf.length === 0) {
      throw new BadRequestException('Receipt file is empty.');
    }
    if (buf.length > 10 * 1024 * 1024) {
      throw new BadRequestException('Receipt file must be 10 MB or smaller.');
    }

    const { detectedMime, detectedExt } = validateBinaryFileSignature(
      buf,
      originalFileName || `receipt.${mimeType.includes('pdf') ? 'pdf' : 'jpg'}`,
      mimeType,
      'PDF,JPG,JPEG,PNG,WEBP',
    );

    const fs = await import('fs');
    const path = await import('path');
    const baseDir = process.env.VERCEL ? '/tmp' : process.cwd();
    const dir = path.resolve(baseDir, 'uploads', 'journal-receipts', tenantId);
    fs.mkdirSync(dir, { recursive: true });

    const ext = detectedExt.toLowerCase();
    const verifiedMime = detectedMime;
    const safePrefix = (entryNumber || 'JE').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'JE';
    const storageFileName = `${safePrefix}-${Date.now()}.${ext}`;
    const fullPath = path.join(dir, storageFileName);
    fs.writeFileSync(fullPath, buf);

    const safeDisplayName = path.basename((originalFileName || storageFileName).trim()).slice(0, 180) || storageFileName;
    const storageKey = `journal-receipts/${tenantId}/${storageFileName}`;

    // Soft-replace any previous receipt on the same entry
    await this.prisma.documentRecord.updateMany({
      where: {
        tenantId,
        ownerType: 'JOURNAL_ENTRY',
        ownerId: entryId,
        isTrashed: false,
      },
      data: {
        isTrashed: true,
        trashedAt: new Date(),
        trashedById: actorId,
      },
    });

    const doc = await this.prisma.documentRecord.create({
      data: {
        tenantId,
        companyId,
        ownerType: 'JOURNAL_ENTRY',
        ownerId: entryId,
        documentType: 'RECEIPT',
        fileName: safeDisplayName,
        mimeType: verifiedMime,
        fileSizeBytes: buf.length,
        storageKey,
        uploadedById: actorId,
        reviewStatus: 'UPLOADED',
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'JOURNAL_RECEIPT_UPLOADED',
      entityType: 'JournalEntry',
      entityId: entryId,
      afterJson: {
        documentId: doc.id,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        fileSizeBytes: doc.fileSizeBytes,
        storageKey: doc.storageKey,
      },
    });

    return {
      id: doc.id,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      fileSizeBytes: doc.fileSizeBytes,
      url: `/api/v1/finance/journals/${entryId}/receipt`,
    };
  }

  async attachReceiptsToJournals<T extends { id: string }>(
    tenantId: string,
    entries: T[],
  ) {
    if (!entries.length) return entries.map((e) => ({ ...e, receipt: null }));
    const ids = entries.map((e) => e.id);
    const docs = await this.prisma.documentRecord.findMany({
      where: {
        tenantId,
        ownerType: 'JOURNAL_ENTRY',
        ownerId: { in: ids },
        isTrashed: false,
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        ownerId: true,
        fileName: true,
        mimeType: true,
        fileSizeBytes: true,
      },
    });
    const byEntry = new Map<
      string,
      { id: string; fileName: string; mimeType: string; fileSizeBytes: number; url: string }
    >();
    for (const d of docs) {
      if (!byEntry.has(d.ownerId)) {
        byEntry.set(d.ownerId, {
          id: d.id,
          fileName: d.fileName,
          mimeType: d.mimeType,
          fileSizeBytes: d.fileSizeBytes,
          url: `/api/v1/finance/journals/${d.ownerId}/receipt`,
        });
      }
    }
    return entries.map((e) => ({
      ...e,
      receipt: byEntry.get(e.id) ?? null,
    }));
  }

  async getJournalReceiptFile(tenantId: string, entryId: string) {
    const doc = await this.prisma.documentRecord.findFirst({
      where: {
        tenantId,
        ownerType: 'JOURNAL_ENTRY',
        ownerId: entryId,
        isTrashed: false,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!doc) {
      throw new NotFoundException('Receipt not found for this entry.');
    }
    const fs = await import('fs');
    const path = await import('path');
    const baseDir = process.env.VERCEL ? '/tmp' : process.cwd();
    const dir = path.resolve(baseDir, 'uploads', 'journal-receipts', tenantId);
    const safeName = path.basename(doc.storageKey);
    const resolved = path.resolve(dir, safeName);
    if (!resolved.startsWith(dir + path.sep) || !fs.existsSync(resolved)) {
      throw new NotFoundException('Receipt file is missing from storage.');
    }
    return {
      filePath: resolved,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
    };
  }
}
