import { Prisma } from '@prisma/client';
import {
  buildPayrollItemPayload,
  isEmployeeEligibleForPayrollMonth,
  removeUnpaidPayrollItemsForEmployee,
} from './payroll.util';

describe('payroll.util', () => {
  describe('removeUnpaidPayrollItemsForEmployee', () => {
    it('deletes ONLY unpaid payroll items, preserves PAID items, and recalculates affected run totals', async () => {
      const deletedIds: string[] = [];
      const updatedRuns: Array<{ id: string; totalNetPay: Prisma.Decimal }> = [];

      const mockTx = {
        payrollItem: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'item-paid-nov',
              payrollRunId: 'run-2026-11',
              policySnapshot: { payoutStatus: 'PAID' },
            },
            {
              id: 'item-unpaid-dec',
              payrollRunId: 'run-2026-12',
              policySnapshot: { salaryForMonth: '2026-12' },
            },
            {
              id: 'item-unpaid-jan',
              payrollRunId: 'run-2027-01',
              policySnapshot: null,
            },
          ]),
          deleteMany: jest.fn().mockImplementation(async ({ where }) => {
            deletedIds.push(...where.id.in);
            return { count: where.id.in.length };
          }),
          aggregate: jest.fn().mockImplementation(async ({ where }) => {
            if (where.payrollRunId === 'run-2026-12') {
              return { _sum: { netPayable: new Prisma.Decimal('1684455') } };
            }
            return { _sum: { netPayable: new Prisma.Decimal('1714200') } };
          }),
        },
        payrollRun: {
          update: jest.fn().mockImplementation(async ({ where, data }) => {
            updatedRuns.push({ id: where.id, totalNetPay: data.totalNetPay });
            return { id: where.id, ...data };
          }),
        },
      } as unknown as Prisma.TransactionClient;

      const result = await removeUnpaidPayrollItemsForEmployee(
        mockTx,
        'tenant-1',
        'emp-1',
      );

      expect(result.removedCount).toBe(2);
      expect(result.affectedRunIds).toEqual(['run-2026-12', 'run-2027-01']);
      expect(deletedIds).toEqual(['item-unpaid-dec', 'item-unpaid-jan']);
      expect(deletedIds).not.toContain('item-paid-nov');
      expect(updatedRuns).toEqual([
        { id: 'run-2026-12', totalNetPay: new Prisma.Decimal('1684455') },
        { id: 'run-2027-01', totalNetPay: new Prisma.Decimal('1714200') },
      ]);
    });

    it('is a safe no-op when all items for the employee are already PAID', async () => {
      const mockTx = {
        payrollItem: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'item-paid-only',
              payrollRunId: 'run-2026-12',
              policySnapshot: { payoutStatus: 'PAID' },
            },
          ]),
          deleteMany: jest.fn(),
          aggregate: jest.fn(),
        },
        payrollRun: {
          update: jest.fn(),
        },
      } as unknown as Prisma.TransactionClient;

      const result = await removeUnpaidPayrollItemsForEmployee(
        mockTx,
        'tenant-1',
        'emp-paid',
      );

      expect(result).toEqual({ removedCount: 0, affectedRunIds: [] });
      expect(mockTx.payrollItem.deleteMany).not.toHaveBeenCalled();
      expect(mockTx.payrollRun.update).not.toHaveBeenCalled();
    });
  });

  describe('isEmployeeEligibleForPayrollMonth', () => {
    it('excludes resigned employees for months starting after resignation date', () => {
      expect(
        isEmployeeEligibleForPayrollMonth(
          {
            joiningDate: new Date('2026-01-01T00:00:00Z'),
            resignedAt: new Date('2026-11-30T23:59:59Z'),
          },
          '2026-12',
        ),
      ).toBe(false);
    });
  });

  describe('buildPayrollItemPayload', () => {
    it('sets netPayable strictly to basicSalary without legacy profile allowance injection', () => {
      const item = buildPayrollItemPayload({
        employee: {
          id: 'emp-1',
          joiningDate: new Date('2026-01-01T00:00:00Z'),
          resignedAt: null,
          basicSalary: new Prisma.Decimal('26000'),
          allowancesTotal: new Prisma.Decimal('3500'),
        },
        periodMonth: '2026-12',
        scheduleCfg: {
          payDayOfMonth: 5,
          payTiming: 'NEXT_MONTH',
          cycleStartDay: 1,
          proRataEnabled: true,
          autoAttendanceSummary: true,
          customNote: '',
        },
        customBonus: new Prisma.Decimal('0'),
        customDeduction: new Prisma.Decimal('0'),
      });
      expect(item.basicSalary.toString()).toBe('26000');
      expect(item.performanceAllowance.toString()).toBe('0');
      expect(item.netPayable.toString()).toBe('26000');
    });
  });
});
