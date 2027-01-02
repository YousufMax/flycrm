import { BadRequestException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { calculateNetPayrollItem, FinanceService } from './finance.service';
import { computeProfitAndLossSummary } from './pnl.util';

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

describe('computeProfitAndLossSummary (Refund Accounting Scenarios A-E)', () => {
  it('Scenario A: full refund of recognized revenue with zero cost gives 0 profit', () => {
    const res = computeProfitAndLossSummary({
      cases: [{ sellingPrice: 45000, supplierCost: 0 }],
      creditNotes: [{ kind: 'REFUND', amount: 45000 }],
      journals: [
        {
          lines: [
            { debit: 45000, credit: 0, account: { code: '4900-REFUNDS', type: 'EXPENSE' } },
            { debit: 0, credit: 45000, account: { code: '1010-CASH', type: 'ASSET' } },
          ],
        },
      ],
      commissions: [],
    });

    expect(res.grossRevenue).toBe(45000);
    expect(res.totalRefunds).toBe(45000);
    expect(res.netRevenue).toBe(0);
    expect(res.totalCost).toBe(0);
    expect(res.netProfit).toBe(0);
  });

  it('Scenario B: full refund with actual business cost preserves loss of -15,000', () => {
    const res = computeProfitAndLossSummary({
      cases: [{ sellingPrice: 45000, supplierCost: 15000 }],
      creditNotes: [{ kind: 'REFUND', amount: 45000 }],
      journals: [],
      commissions: [],
    });

    expect(res.netRevenue).toBe(0);
    expect(res.totalCost).toBe(15000);
    expect(res.netProfit).toBe(-15000);
  });

  it('Scenario C: customer advance refund (no recognized revenue) creates zero operating expense', () => {
    const res = computeProfitAndLossSummary({
      cases: [],
      creditNotes: [],
      journals: [
        {
          lines: [
            { debit: 45000, credit: 0, account: { code: '4900-REFUNDS', type: 'REVENUE' } },
            { debit: 0, credit: 45000, account: { code: '1010-CASH', type: 'ASSET' } },
          ],
        },
      ],
      commissions: [],
    });

    expect(res.totalSalesRevenue).toBe(0);
    expect(res.glOtherIncome).toBe(0);
    expect(res.totalCost).toBe(0);
    expect(res.netProfit).toBe(0);
  });

  it('Scenario D: partial refund leaves net revenue 25,000 and profit 15,000', () => {
    const res = computeProfitAndLossSummary({
      cases: [{ sellingPrice: 45000, supplierCost: 10000 }],
      creditNotes: [{ kind: 'REFUND', amount: 20000 }],
      journals: [],
      commissions: [],
    });

    expect(res.grossRevenue).toBe(45000);
    expect(res.totalRefunds).toBe(20000);
    expect(res.netRevenue).toBe(25000);
    expect(res.totalCost).toBe(10000);
    expect(res.netProfit).toBe(15000);
  });

  it('Scenario E: full refund with non-recoverable cost 45,000 yields loss -45,000', () => {
    const res = computeProfitAndLossSummary({
      cases: [{ sellingPrice: 45000, supplierCost: 45000 }],
      creditNotes: [{ kind: 'REFUND', amount: 45000 }],
      journals: [],
      commissions: [],
    });

    expect(res.grossRevenue).toBe(45000);
    expect(res.totalRefunds).toBe(45000);
    expect(res.netRevenue).toBe(0);
    expect(res.totalCost).toBe(45000);
    expect(res.netProfit).toBe(-45000);
  });

  it('ignores non-REFUND credit notes and excludes 4900-REFUNDS & 5000-COMMISSION from GL totals', () => {
    const res = computeProfitAndLossSummary({
      cases: [{ sellingPrice: 50000, supplierCost: 10000 }],
      creditNotes: [
        { kind: 'CREDIT_NOTE', amount: 5000 },
        { kind: 'REFUND', amount: 8000 },
      ],
      journals: [
        {
          lines: [
            { debit: 0, credit: 2000, account: { code: '4000-FEE', type: 'REVENUE' } },
            { debit: 3000, credit: 0, account: { code: '5000-RENT', type: 'EXPENSE' } },
            { debit: 12000, credit: 0, account: { code: '5000-SALARY', type: 'EXPENSE' } },
            { debit: 4000, credit: 0, account: { code: '5000-COMMISSION', type: 'EXPENSE' } },
            { debit: 8000, credit: 0, account: { code: '4900-REFUNDS', type: 'EXPENSE' } },
          ],
        },
      ],
      commissions: [{ commissionAmt: 4000 }],
    });

    expect(res.grossRevenue).toBe(52000);
    expect(res.totalRefunds).toBe(8000);
    expect(res.netRevenue).toBe(44000);
    expect(res.glOperatingExpenses).toBe(3000);
    expect(res.glSalaryExpenses).toBe(12000);
    expect(res.totalCommissions).toBe(4000);
    expect(res.totalCost).toBe(29000);
    expect(res.netProfit).toBe(15000);
  });

  it('Scenario F: deleting 1 of 2 client service files with settled commission reversal keeps P&L 100% exact', () => {
    const before = computeProfitAndLossSummary({
      cases: [
        { sellingPrice: 20000, supplierCost: 10000 }, // FF-APP-AF557D
        { sellingPrice: 10000, supplierCost: 1000 },  // FF-APP-71AC8F
      ],
      creditNotes: [],
      journals: [
        {
          lines: [
            { debit: 2000, credit: 0, account: { code: '5000-COMMISSION', type: 'EXPENSE' } },
            { debit: 0, credit: 2000, account: { code: '1010-CASH', type: 'ASSET' } },
          ],
        },
      ],
      commissions: [{ commissionAmt: 2000 }, { commissionAmt: 1000 }],
    });

    expect(before.totalSalesRevenue).toBe(30000);
    expect(before.totalSupplierCost).toBe(11000);
    expect(before.grossProfit).toBe(19000);
    expect(before.totalCommissions).toBe(3000);
    expect(before.netProfit).toBe(16000);

    // After deleting FF-APP-AF557D (20k selling, 10k cost, 2k settled commission reversed in GL)
    const after = computeProfitAndLossSummary({
      cases: [{ sellingPrice: 10000, supplierCost: 1000 }],
      creditNotes: [],
      journals: [
        {
          lines: [
            { debit: 0, credit: 2000, account: { code: '5000-COMMISSION', type: 'EXPENSE' } },
            { debit: 2000, credit: 0, account: { code: '1010-CASH', type: 'ASSET' } },
          ],
        },
      ],
      commissions: [{ commissionAmt: 1000 }],
    });

    expect(after.totalSalesRevenue).toBe(10000);
    expect(after.totalSupplierCost).toBe(1000);
    expect(after.grossProfit).toBe(9000);
    expect(after.glOperatingExpenses).toBe(0);
    expect(after.totalCommissions).toBe(1000);
    expect(after.netProfit).toBe(8000);
  });
});
