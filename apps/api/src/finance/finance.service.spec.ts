import { BadRequestException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { calculateNetPayrollItem, FinanceService } from './finance.service';

describe('FinanceService & Payroll Calculation', () => {
  const mockPrisma = {
    journalEntry: {
      create: jest.fn(),
      findFirst: jest.fn(),
    },
    payment: {
      findUnique: jest.fn(),
    },
  } as unknown as PrismaService;

  const mockAudit = { log: jest.fn() } as unknown as AuditService;

  let service: FinanceService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new FinanceService(mockPrisma, mockAudit);
  });

  it('rejects unbalanced double-entry journal posting', async () => {
    await expect(
      service.postJournalEntry('t1', 'u1', {
        companyId: 'c1',
        entryDate: '2026-12-03',
        description: 'Unbalanced test',
        lines: [
          { accountId: 'a1', debit: '1000.00', credit: '0' },
          { accountId: 'a2', debit: '0', credit: '900.00' },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns existing payment on duplicate idempotency key', async () => {
    (mockPrisma.payment.findUnique as jest.Mock).mockResolvedValue({
      id: 'pay-1',
      idempotencyKey: 'idem-123',
      amount: '5000.0000',
    });

    const result = await service.recordIdempotentPayment('t1', 'u1', {
      companyId: 'c1',
      invoiceId: 'inv-1',
      idempotencyKey: 'idem-123',
      method: 'CARD',
      amount: '5000.00',
    });

    expect(result.deduplicated).toBe(true);
    expect(result.payment.id).toBe('pay-1');
  });

  it('unlocks 1000 BDT Performance Allowance only when KPI score >= 60%', () => {
    const qualified = calculateNetPayrollItem({
      basicSalary: '20000',
      performanceAllowanceMax: '1000',
      kpiScorePercent: 65,
      overtimePay: '500',
      holidayPay: '0',
      lateFine: '40',
      absentDeduction: '0',
      advanceDeduction: '0',
      taxDeduction: '0',
    });
    expect(qualified.performanceAllowance.toFixed(2)).toBe('1000.00');
    expect(qualified.netPayable.toFixed(2)).toBe('21460.00');

    const unqualified = calculateNetPayrollItem({
      basicSalary: '20000',
      performanceAllowanceMax: '1000',
      kpiScorePercent: 55,
      overtimePay: '0',
      holidayPay: '0',
      lateFine: '0',
      absentDeduction: '0',
      advanceDeduction: '0',
      taxDeduction: '0',
    });
    expect(unqualified.performanceAllowance.toFixed(2)).toBe('0.00');
    expect(unqualified.netPayable.toFixed(2)).toBe('20000.00');
  });
});
