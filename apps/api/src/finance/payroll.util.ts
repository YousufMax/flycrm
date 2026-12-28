import { Prisma } from '@prisma/client';

export interface PayrollScheduleCfg {
  payDayOfMonth: number;
  payTiming: 'NEXT_MONTH' | 'SAME_MONTH';
  cycleStartDay: number;
  proRataEnabled: boolean;
  autoAttendanceSummary: boolean;
  customNote: string;
}

export interface PayrollAttendanceSummary {
  present: number;
  late: number;
  absent: number;
  leave: number;
}

export interface PayrollEligibleEmployee {
  id: string;
  joiningDate: Date | null;
  resignedAt: Date | null;
  basicSalary: Prisma.Decimal | null;
  allowancesTotal: Prisma.Decimal | null;
}

export function parsePayrollSchedule(raw: unknown): PayrollScheduleCfg {
  const data = (raw ?? {}) as Record<string, unknown>;
  return {
    payDayOfMonth: Math.min(31, Math.max(1, Number(data.payDayOfMonth || 5))),
    payTiming: data.payTiming === 'SAME_MONTH' ? 'SAME_MONTH' : 'NEXT_MONTH',
    cycleStartDay: Math.min(28, Math.max(1, Number(data.cycleStartDay || 1))),
    proRataEnabled: data.proRataEnabled !== false,
    autoAttendanceSummary: data.autoAttendanceSummary !== false,
    customNote: typeof data.customNote === 'string' ? data.customNote : '',
  };
}

export function computeScheduledPayDate(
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

export function isEmployeeEligibleForPayrollMonth(
  employee: Pick<PayrollEligibleEmployee, 'joiningDate' | 'resignedAt'>,
  periodMonth: string,
): boolean {
  const [yrStr, moStr] = periodMonth.split('-');
  const yr = Number(yrStr);
  const mo = Number(moStr);
  const monthStart = new Date(Date.UTC(yr, mo - 1, 1));
  const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  const monthEnd = new Date(Date.UTC(yr, mo - 1, daysInMonth, 23, 59, 59, 999));
  if (employee.joiningDate && employee.joiningDate > monthEnd) return false;
  if (employee.resignedAt && employee.resignedAt < monthStart) return false;
  return true;
}

/**
 * Single source of truth for a payroll line item.
 * Basic salary = employee's approved basic salary (pro-rated for new joiners
 * when enabled). Allowances/Bonus column = personal allowances + sheet bonus.
 */
export function buildPayrollItemPayload(params: {
  employee: PayrollEligibleEmployee;
  periodMonth: string;
  scheduleCfg: PayrollScheduleCfg;
  attendance?: PayrollAttendanceSummary;
  customBonus: Prisma.Decimal;
  customDeduction: Prisma.Decimal;
  customBonusTitle?: string | null;
  customDeductionTitle?: string | null;
}) {
  const { employee: emp, periodMonth: month, scheduleCfg } = params;
  const bonus = params.customBonus;
  const deduct = params.customDeduction;

  const [yrStr, moStr] = month.split('-');
  const yr = Number(yrStr);
  const mo = Number(moStr);
  const monthStart = new Date(Date.UTC(yr, mo - 1, 1));
  const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  const monthEnd = new Date(Date.UTC(yr, mo - 1, daysInMonth, 23, 59, 59, 999));

  let basic = emp.basicSalary ?? new Prisma.Decimal(0);
  // Keep monthly payroll clean: Net Payable defaults strictly to Basic Salary
  // (no automatic legacy profile allowance injection).
  const baseAllow = new Prisma.Decimal(0);
  let isProRata = false;
  let workedDays = daysInMonth;

  if (
    scheduleCfg.proRataEnabled &&
    emp.joiningDate &&
    emp.joiningDate > monthStart &&
    emp.joiningDate <= monthEnd
  ) {
    const joinDay = emp.joiningDate.getUTCDate();
    workedDays = Math.max(1, daysInMonth - joinDay + 1);
    const ratio = workedDays / daysInMonth;
    basic = new Prisma.Decimal(Math.round(Number(basic) * ratio));
    isProRata = true;
  }

  const allow = baseAllow.add(bonus);
  const net = Prisma.Decimal.max(
    new Prisma.Decimal(0),
    basic.add(allow).sub(deduct),
  );

  return {
    employeeId: emp.id,
    basicSalary: basic,
    performanceAllowance: allow,
    advanceDeduction: deduct,
    netPayable: net,
    policySnapshot: {
      salaryForMonth: month,
      scheduledPayDate: computeScheduledPayDate(month, scheduleCfg),
      isProRata,
      workedDays,
      daysInMonth,
      attendanceSummary: params.attendance ?? {
        present: 0,
        late: 0,
        absent: 0,
        leave: 0,
      },
      customBonusTitle: params.customBonusTitle || null,
      customBonus: bonus.toString(),
      customDeductionTitle: params.customDeductionTitle || null,
      customDeduction: deduct.toString(),
    } as unknown as Prisma.InputJsonValue,
  };
}

/**
 * Removes ONLY UNPAID PayrollItems for an employee across all PayrollRuns of a tenant
 * and recalculates PayrollRun.totalNetPay for each affected run.
 * Already-PAID historical payroll records are NEVER modified or deleted.
 */
export async function removeUnpaidPayrollItemsForEmployee(
  tx: Prisma.TransactionClient,
  tenantId: string,
  employeeId: string,
): Promise<{ removedCount: number; affectedRunIds: string[] }> {
  const existingItems = await tx.payrollItem.findMany({
    where: {
      employeeId,
      payrollRun: { tenantId },
    },
    select: {
      id: true,
      payrollRunId: true,
      policySnapshot: true,
    },
  });

  const unpaidIds: string[] = [];
  const affectedRunIds = new Set<string>();
  for (const item of existingItems) {
    const snap = (item.policySnapshot ?? {}) as Record<string, unknown>;
    if (snap.payoutStatus === 'PAID') continue;
    unpaidIds.push(item.id);
    affectedRunIds.add(item.payrollRunId);
  }

  if (unpaidIds.length === 0) {
    return { removedCount: 0, affectedRunIds: [] };
  }

  await tx.payrollItem.deleteMany({
    where: { id: { in: unpaidIds } },
  });

  for (const runId of affectedRunIds) {
    const agg = await tx.payrollItem.aggregate({
      where: { payrollRunId: runId },
      _sum: { netPayable: true },
    });
    await tx.payrollRun.update({
      where: { id: runId },
      data: { totalNetPay: agg._sum.netPayable ?? new Prisma.Decimal(0) },
    });
  }

  return {
    removedCount: unpaidIds.length,
    affectedRunIds: Array.from(affectedRunIds),
  };
}
