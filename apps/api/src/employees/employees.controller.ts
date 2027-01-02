import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { getDhakaDateStr, getDhakaMonthStr } from '../common/dhaka-time.util';
import {
  assignAllowanceSchema,
  assignCommissionSchema,
  assignContractSchema,
  assignSalarySchema,
  createBenefitClaimSchema,
  createContractTypeSchema,
  PermissionAction,
  updateBenefitClaimStatusSchema,
  updateContractTypeSchema,
  verifyNomineeSchema,
} from '@fly-foreign/shared';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { resolveResourceScope } from '../rbac/scope.util';
import { EmployeesService } from './employees.service';

@ApiTags('Employees')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('employees')
export class EmployeesController {
  constructor(
    private readonly employeesService: EmployeesService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @RequirePermission('onboarding', PermissionAction.VIEW)
  list(@Req() req: Request & { user: AuthenticatedUser }) {
    const scope = resolveResourceScope(req.user, 'onboarding');
    return this.employeesService.listEmployees(req.user.tenantId, scope);
  }

  @Get('me')
  me(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.employeesService.getMyProfile(req.user.tenantId, req.user);
  }

  @Get('assignable')
  async listAssignableStaff(@Req() req: Request & { user: AuthenticatedUser }) {
    const user = req.user;
    const isPrivileged = Boolean(user.isOwnership) || user.category === 'SUPER_ADMIN';
    const hasAccess =
      isPrivileged ||
      (user.permissions ?? []).some(
        (p) =>
          ['crm', 'customers', 'leads', 'travel_ops', 'sales', 'employees', 'onboarding', 'hr', 'organization', 'branches', '*'].includes(
            p.resource,
          ) && p.action === PermissionAction.VIEW,
      );
    if (!hasAccess) {
      throw new ForbiddenException('Insufficient permission: VIEW on employees or crm');
    }

    const crmScope = resolveResourceScope(user, 'crm');
    const empScope = resolveResourceScope(user, 'onboarding');
    const isGlobal = crmScope.isGlobal || empScope.isGlobal;
    const enforcedBranchId = isGlobal
      ? undefined
      : (crmScope.enforcedBranchId ?? empScope.enforcedBranchId);
    const ownUserIdOnly =
      !isGlobal && !enforcedBranchId
        ? (crmScope.ownUserIdOnly ?? empScope.ownUserIdOnly)
        : undefined;

    return this.prisma.employeeProfile.findMany({
      where: {
        tenantId: user.tenantId,
        isActive: true,
        ...(enforcedBranchId ? { branchId: enforcedBranchId } : {}),
        ...(ownUserIdOnly ? { userId: ownUserIdOnly } : {}),
      },
      select: {
        id: true,
        userId: true,
        employeeCode: true,
        fullName: true,
        position: true,
        branchId: true,
      },
      orderBy: { fullName: 'asc' },
      take: 500,
    });
  }

  @Get('team-performance')
  @RequirePermission('reports', PermissionAction.VIEW)
  async teamPerformance(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('branchId') branchId?: string,
  ) {
    const tenantId = req.user.tenantId;
    const cleanBranch = branchId && branchId !== 'ALL' ? branchId : undefined;
    const scope = resolveResourceScope(req.user, 'reports', cleanBranch);
    const todayStr = getDhakaDateStr();
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);
    const curMonthStr = todayStr.slice(0, 7);
    const monthStart = new Date(`${curMonthStr}-01T00:00:00.000Z`);

    const [employees, branches, monthAtt, commissions] = await Promise.all([
      this.prisma.employeeProfile.findMany({
        where: {
          tenantId,
          isActive: true,
          ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
          ...(scope.ownUserIdOnly ? { userId: scope.ownUserIdOnly } : {}),
        },
        orderBy: { fullName: 'asc' },
        take: 500,
      }),
      this.prisma.branch.findMany({
        where: { tenantId },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.attendanceRecord.findMany({
        where: { tenantId, workDate: { gte: monthStart } },
        orderBy: { workDate: 'desc' },
      }),
      this.prisma.commissionSnapshot.findMany({
        where: {
          tenantId,
          status: { notIn: ['VOIDED', 'REVERSED'] },
        },
        include: { serviceCase: { select: { status: true } } },
      }),
    ]);

    const branchMap = new Map(branches.map((b) => [b.id, `${b.name} (${b.code})`]));
    const calcMins = (a: {
      workDate?: Date;
      checkInAt?: Date | null;
      checkOutAt?: Date | null;
      breakMinutes?: number | null;
    }) => {
      if (!a.checkInAt) return 0;
      const isToday = a.workDate ? a.workDate >= todayDate : false;
      // Cap forgotten past-day check-ins at 8h so open legacy rows don't inflate monthly hours
      const fallbackEnd = isToday
        ? Math.min(Date.now(), a.checkInAt.getTime() + 12 * 3600_000)
        : a.checkInAt.getTime() + 8 * 3600_000;
      const end = a.checkOutAt ? a.checkOutAt.getTime() : fallbackEnd;
      return Math.max(
        0,
        Math.floor((end - a.checkInAt.getTime()) / 60000) - Number(a.breakMinutes ?? 0),
      );
    };

    const rows = employees.map((emp) => {
      const empAtt = monthAtt.filter((a) => a.employeeId === emp.id);
      const todayRec = empAtt.find((a) => a.workDate >= todayDate);
      const presentDays = empAtt.filter((a) => a.status !== 'ABSENT').length;
      const lateDays = empAtt.filter((a) => a.status === 'LATE').length;
      const totalWorkHours =
        Math.round((empAtt.reduce((s, a) => s + calcMins(a), 0) / 60) * 10) / 10;
      const punctualityPct =
        presentDays > 0 ? Math.round(((presentDays - lateDays) / presentDays) * 100) : 100;

      const empComms = commissions.filter(
        (c) => c.beneficiaryId === emp.id || c.beneficiaryId === emp.userId,
      );
      const totalCases = empComms.length;
      const completedCases = empComms.filter((c) =>
        ['APPROVED', 'COMPLETED', 'DELIVERED'].includes(c.serviceCase?.status ?? ''),
      ).length;
      const totalCommissionEarned = empComms.reduce(
        (s, c) => s + Number(c.commissionAmt ?? 0),
        0,
      );
      const casePct = totalCases > 0 ? Math.round((completedCases / totalCases) * 100) : 100;
      const scorePct = Math.min(100, Math.round(punctualityPct * 0.55 + casePct * 0.45));
      const grade =
        scorePct >= 90 ? 'A+' : scorePct >= 80 ? 'A' : scorePct >= 70 ? 'B+' : 'B';

      const todayStatus = !todayRec
        ? 'NOT_CHECKED_IN'
        : todayRec.checkOutAt
          ? 'COMPLETED'
          : todayRec.status === 'LATE'
            ? 'LATE'
            : 'ON_DUTY';

      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        position: emp.position,
        branchName: branchMap.get(emp.branchId) ?? 'Head Office',
        todayStatus,
        todayCheckInAt: todayRec?.checkInAt ? todayRec.checkInAt.toISOString() : null,
        todayCheckOutAt: todayRec?.checkOutAt ? todayRec.checkOutAt.toISOString() : null,
        presentDays,
        lateDays,
        punctualityPct,
        totalWorkHours,
        totalCases,
        completedCases,
        totalCommissionEarned,
        scorePct,
        grade,
      };
    });

    rows.sort((a, b) => b.scorePct - a.scorePct || b.totalCommissionEarned - a.totalCommissionEarned);
    return {
      totalStaff: rows.length,
      checkedInToday: rows.filter((r) => r.todayStatus !== 'NOT_CHECKED_IN').length,
      onDutyNow: rows.filter((r) => r.todayStatus === 'ON_DUTY' || r.todayStatus === 'LATE').length,
      avgPerformancePct:
        rows.length > 0
          ? Math.round(rows.reduce((s, r) => s + r.scorePct, 0) / rows.length)
          : 0,
      rows,
    };
  }

  @Get('my-dashboard')
  async myDashboard(@Req() req: Request & { user: AuthenticatedUser }) {
    const tenantId = req.user.tenantId;
    const userId = req.user.userId;

    const emp = await this.prisma.employeeProfile.findFirst({
      where: { tenantId, userId },
    });

    const todayStr = getDhakaDateStr();
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);
    const curMonthStr = todayStr.slice(0, 7);
    const monthStart = new Date(`${curMonthStr}-01T00:00:00.000Z`);

    const [
      branch,
      todayAttendance,
      monthAttendance,
      policy,
      commissions,
      lifetimeCommGroups,
      payrollItems,
      scheduleSetting,
    ] = await Promise.all([
      emp?.branchId
        ? this.prisma.branch.findUnique({
            where: { id: emp.branchId },
            select: { id: true, name: true, code: true, city: true },
          })
        : null,
      emp
        ? this.prisma.attendanceRecord.findFirst({
            where: {
              tenantId,
              employeeId: emp.id,
              workDate: { gte: todayDate },
            },
            orderBy: { checkInAt: 'desc' },
          })
        : null,
      emp
        ? this.prisma.attendanceRecord.findMany({
            where: {
              tenantId,
              employeeId: emp.id,
              workDate: { gte: monthStart },
            },
            orderBy: { workDate: 'desc' },
          })
        : [],
      emp?.branchId
        ? this.prisma.attendancePolicy
            .findMany({
              where: {
                tenantId,
                isActive: true,
                OR: [{ branchId: emp.branchId }, { branchId: null }],
              },
              orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
            })
            .then(
              (rows) =>
                rows.find((p) => p.branchId === emp.branchId) ??
                rows.find((p) => p.branchId === null) ??
                rows[0] ??
                null,
            )
        : null,
      this.prisma.commissionSnapshot.findMany({
        where: {
          tenantId,
          OR: [
            ...(emp ? [{ beneficiaryId: emp.id }] : []),
            { beneficiaryId: userId },
          ],
        },
        include: {
          serviceCase: {
            include: {
              customer: { select: { fullName: true, customerCode: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      this.prisma.commissionSnapshot.groupBy({
        by: ['status'],
        where: {
          tenantId,
          status: { notIn: ['VOIDED', 'REVERSED'] },
          OR: [
            ...(emp ? [{ beneficiaryId: emp.id }] : []),
            { beneficiaryId: userId },
          ],
          AND: [
            {
              OR: [
                { status: 'SETTLED' },
                {
                  serviceCase: {
                    status: { notIn: ['CANCELLED', 'REFUNDED'] },
                    NOT: {
                      invoices: {
                        some: { status: 'REFUNDED' },
                        none: { status: { not: 'REFUNDED' }, isCancelled: false },
                      },
                    },
                  },
                },
              ],
            },
          ],
        },
        _sum: { commissionAmt: true },
      }),
      emp
        ? this.prisma.payrollItem.findMany({
            where: { employeeId: emp.id },
            include: {
              payrollRun: {
                select: { periodMonth: true, status: true, approvedAt: true, createdAt: true },
              },
            },
            orderBy: { payrollRun: { periodMonth: 'desc' } },
            take: 240,
          })
        : [],
      this.prisma.systemSetting.findUnique({
        where: {
          tenantId_settingKey: {
            tenantId,
            settingKey: 'FINANCE_PAYROLL_SCHEDULE',
          },
        },
      }),
    ]);

    const myCases = commissions
      .map((c) => c.serviceCase)
      .filter((sc): sc is NonNullable<typeof sc> => Boolean(sc));

    const baseSalary = Number(
      (emp as unknown as { basicSalary?: unknown; monthlySalary?: unknown })?.basicSalary ??
        (emp as unknown as { monthlySalary?: unknown })?.monthlySalary ??
        payrollItems[0]?.basicSalary ??
        0,
    );
    const totalCommissionEarned = lifetimeCommGroups.reduce(
      (s, g) => s + Number(g._sum.commissionAmt ?? 0),
      0,
    );
    const paidCommission = lifetimeCommGroups
      .filter((g) => g.status === 'PAID' || g.status === 'SETTLED')
      .reduce((s, g) => s + Number(g._sum.commissionAmt ?? 0), 0);
    const pendingCommission = Math.max(0, totalCommissionEarned - paidCommission);
    const totalSalaryPaid = payrollItems
      .filter((i) => {
        const snap = (i.policySnapshot ?? {}) as Record<string, unknown>;
        return snap.payoutStatus === 'PAID' || i.payrollRun?.status === 'PAID';
      })
      .reduce((s, i) => s + Number(i.netPayable ?? 0), 0);

    const schRaw = (scheduleSetting?.valueJson ?? {}) as Record<string, unknown>;
    const payDayOfMonth = Math.min(31, Math.max(1, Number(schRaw.payDayOfMonth || 5)));
    const payTiming: 'NEXT_MONTH' | 'SAME_MONTH' =
      schRaw.payTiming === 'SAME_MONTH' ? 'SAME_MONTH' : 'NEXT_MONTH';
    const currentMonth = getDhakaMonthStr();
    const [cYrStr, cMoStr] = currentMonth.split('-');
    let pYr = Number(cYrStr);
    let pMo = Number(cMoStr);
    if (payTiming === 'NEXT_MONTH') {
      pMo += 1;
      if (pMo > 12) {
        pMo = 1;
        pYr += 1;
      }
    }
    const pLastDay = new Date(Date.UTC(pYr, pMo, 0)).getUTCDate();
    const nextScheduledPayDate = `${pYr}-${String(pMo).padStart(2, '0')}-${String(
      Math.min(payDayOfMonth, pLastDay),
    ).padStart(2, '0')}`;

    const todayDateStr = getDhakaDateStr();
    const shiftEndStr = policy?.officeEndTime ?? '19:00';
    const [shiftEndH, shiftEndM] = shiftEndStr.split(':').map((n) => Number(n) || 0);

    const parseBreaks = (raw: unknown): Array<{
      id: string;
      type: string;
      note: string;
      plannedMinutes: number;
      startedAt: string;
      endedAt: string | null;
      durationSeconds: number;
    }> => (Array.isArray(raw) ? raw : []);

    const getRecordBreakMinutes = (a: { breakMinutes?: number | null; breaksJson?: unknown }) => {
      const breaks = parseBreaks(a.breaksJson);
      const fromJsonSec = breaks.reduce((s, b) => {
        if (b.endedAt) return s + (Number(b.durationSeconds) || 0);
        const liveSec = Math.max(0, Math.floor((Date.now() - new Date(b.startedAt).getTime()) / 1000));
        return s + liveSec;
      }, 0);
      return Math.max(Number(a.breakMinutes ?? 0), Math.round(fromJsonSec / 60));
    };

    const presentDays = monthAttendance.filter((a) => a.status !== 'ABSENT').length;
    const lateDays = monthAttendance.filter((a) => a.status === 'LATE').length;
    let autoClosedDays = 0;

    const calcMins = (a: {
      workDate?: Date;
      checkInAt?: Date | null;
      checkOutAt?: Date | null;
      breakMinutes?: number | null;
      breaksJson?: unknown;
    }) => {
      if (!a.checkInAt) return 0;
      const inMs = a.checkInAt.getTime();
      const recDateStr = a.workDate ? a.workDate.toISOString().slice(0, 10) : todayDateStr;
      let endMs: number;
      if (a.checkOutAt && a.checkOutAt.getTime() >= inMs) {
        endMs = a.checkOutAt.getTime();
      } else if (recDateStr === todayDateStr) {
        endMs = Date.now();
      } else {
        // Guard against forgotten previous-day check-outs inflating monthly hours (e.g. 501 hrs)
        autoClosedDays += 1;
        const shiftEndUtcMs =
          Date.parse(`${recDateStr}T${String(shiftEndH).padStart(2, '0')}:${String(shiftEndM).padStart(2, '0')}:00Z`) -
          6 * 3600000;
        const maxCapMs = inMs + 10 * 3600000; // max 10h cap for auto-closed records
        endMs = Math.min(Math.max(inMs, shiftEndUtcMs), maxCapMs);
      }
      const brkMins = getRecordBreakMinutes(a);
      return Math.max(0, Math.floor((endMs - inMs) / 60000) - brkMins);
    };

    const totalWorkMinutes = monthAttendance.reduce((s, a) => s + calcMins(a), 0);
    const totalBreakMinutes = monthAttendance.reduce((s, a) => s + getRecordBreakMinutes(a), 0);
    const todayBreaks = todayAttendance ? parseBreaks((todayAttendance as { breaksJson?: unknown }).breaksJson) : [];
    const activeBreak = todayBreaks.find((b) => !b.endedAt) ?? null;
    const todayBreakMinutes = todayAttendance ? getRecordBreakMinutes(todayAttendance) : 0;
    const punctualityPct =
      presentDays > 0 ? Math.round(((presentDays - lateDays) / presentDays) * 100) : 100;

    const completedCases = myCases.filter((c) =>
      ['APPROVED', 'COMPLETED', 'DELIVERED'].includes(c.status),
    ).length;
    const caseCompletionPct =
      myCases.length > 0 ? Math.round((completedCases / myCases.length) * 100) : 100;
    const scorePct = Math.min(
      100,
      Math.round(punctualityPct * 0.55 + caseCompletionPct * 0.45),
    );
    const grade =
      scorePct >= 90 ? 'A+ Outstanding' : scorePct >= 80 ? 'A Excellent' : scorePct >= 70 ? 'B+ Good' : 'B Needs Focus';

    const tips: string[] = [];
    if (lateDays > 0) {
      tips.push(`You had ${lateDays} late check-in(s) this month — arriving before ${policy?.officeStartTime ?? '10:00'} boosts your score.`);
    } else {
      tips.push('Perfect on-time attendance this month! Keep up the consistency.');
    }
    if (myCases.length > completedCases) {
      tips.push(`You have ${myCases.length - completedCases} active file(s) in progress — closing them unlocks more commission.`);
    }
    if (pendingCommission > 0) {
      tips.push(`${pendingCommission.toLocaleString()} commission is pending payout approval.`);
    }

    const history = [
      ...commissions.map((c) => ({
        id: `comm-${c.id}`,
        type: 'COMMISSION' as const,
        title: `Commission • ${c.serviceCase?.category?.replace(/_/g, ' ') ?? 'Service File'}`,
        source: c.serviceCase
          ? `${c.serviceCase.caseCode} — ${c.serviceCase.customer?.fullName ?? 'Client'}`
          : 'Referral / Bonus',
        amount: Number(c.commissionAmt ?? 0),
        status: c.status,
        earnedAt: c.createdAt.toISOString(),
        paidAt: c.status === 'PAID' || c.status === 'SETTLED' ? c.createdAt.toISOString() : null,
      })),
      ...payrollItems.map((p) => {
        const snap = (p.policySnapshot ?? {}) as Record<string, unknown>;
        const isPaidOut = snap.payoutStatus === 'PAID';
        const effectiveStatus = isPaidOut ? 'PAID' : (p.payrollRun?.status ?? 'DRAFT');
        return {
          id: `pay-${p.id}`,
          type: 'SALARY' as const,
          title: `Monthly Salary • ${p.payrollRun?.periodMonth ?? ''}`,
          source: isPaidOut
            ? `Paid via ${String(snap.paymentMethod ?? 'BANK').replace(/_/g, ' ')} • Ref: ${String(snap.referenceNo ?? '—')}`
            : `Payroll Run (${p.payrollRun?.status ?? 'DRAFT'})`,
          amount: Number(p.netPayable ?? 0),
          status: effectiveStatus,
          earnedAt: (p.payrollRun?.createdAt ?? new Date()).toISOString(),
          paidAt:
            typeof snap.paidAt === 'string'
              ? snap.paidAt
              : p.payrollRun?.approvedAt
                ? p.payrollRun.approvedAt.toISOString()
                : null,
          payslip: {
            itemId: p.id,
            periodMonth: p.payrollRun?.periodMonth ?? '',
            employeeName: emp?.fullName ?? req.user.username ?? 'Employee',
            employeeCode: emp?.employeeCode ?? 'STAFF',
            position: emp?.position ?? 'Employee',
            branchName: branch ? `${branch.name} (${branch.code})` : 'Head Office',
            basicSalary: Number(p.basicSalary ?? 0),
            performanceAllowance: Number(p.performanceAllowance ?? 0),
            advanceDeduction: Number(p.advanceDeduction ?? 0),
            customBonus: Number(snap.customBonus ?? 0),
            customBonusTitle: typeof snap.customBonusTitle === 'string' ? snap.customBonusTitle : null,
            customDeduction: Number(snap.customDeduction ?? 0),
            customDeductionTitle: typeof snap.customDeductionTitle === 'string' ? snap.customDeductionTitle : null,
            netPayable: Number(p.netPayable ?? 0),
            status: effectiveStatus,
            paymentMethod: typeof snap.paymentMethod === 'string' ? snap.paymentMethod : null,
            referenceNo: typeof snap.referenceNo === 'string' ? snap.referenceNo : null,
            paidAt:
              typeof snap.paidAt === 'string'
                ? snap.paidAt
                : p.payrollRun?.approvedAt
                  ? p.payrollRun.approvedAt.toISOString()
                  : null,
            paidBy: typeof snap.paidBy === 'string' ? snap.paidBy : null,
          },
        };
      }),
    ].sort((a, b) => new Date(b.earnedAt).getTime() - new Date(a.earnedAt).getTime());

    return {
      profile: {
        fullName: emp?.fullName ?? req.user.username ?? 'Team Member',
        employeeCode: emp?.employeeCode ?? 'STAFF',
        position: emp?.position ?? req.user.category?.replace(/_/g, ' ') ?? 'Employee',
        department: (emp as unknown as { departmentName?: string })?.departmentName ?? 'Operations',
        branchName: branch ? `${branch.name} (${branch.code})` : 'Head Office',
        baseSalary,
      },
      todayDuty: {
        checkInAt: todayAttendance?.checkInAt ? todayAttendance.checkInAt.toISOString() : null,
        checkOutAt: todayAttendance?.checkOutAt ? todayAttendance.checkOutAt.toISOString() : null,
        status: todayAttendance?.status ?? 'NOT_CHECKED_IN',
        workedMinutes: todayAttendance ? calcMins(todayAttendance) : 0,
        todayBreakMinutes,
        breaks: todayBreaks,
        activeBreak,
        shiftStart: policy?.officeStartTime ?? '10:00',
        shiftEnd: policy?.officeEndTime ?? '19:00',
      },
      performance: {
        scorePct,
        grade,
        punctualityPct,
        presentDays,
        lateDays,
        completedCases,
        activeCases: myCases.length,
        totalWorkHours: Math.round((totalWorkMinutes / 60) * 10) / 10,
        totalBreakMinutes,
        totalBreakHours: Math.round((totalBreakMinutes / 60) * 10) / 10,
        autoClosedDays,
        tips,
      },
      earnings: {
        monthlySalary: baseSalary,
        totalCommissionEarned,
        paidCommission,
        pendingCommission,
        totalSalaryPaid,
        myIncome: totalSalaryPaid + paidCommission,
        pendingIncome: pendingCommission,
      },
      salarySchedule: {
        payDayOfMonth,
        payTiming,
        currentMonth,
        nextScheduledPayDate,
        customNote: typeof schRaw.customNote === 'string' ? schRaw.customNote.trim() : '',
        joiningDate: emp?.joiningDate ? emp.joiningDate.toISOString().slice(0, 10) : null,
      },
      history,
    };
  }

  @Get('managers')
  @RequirePermission('onboarding', PermissionAction.VIEW)
  managers(@Req() req: Request & { user: AuthenticatedUser }) {
    const scope = resolveResourceScope(req.user, 'onboarding');
    return this.employeesService.listManagers(req.user.tenantId, scope);
  }

  @Get('contracts/expiring')
  @RequirePermission('onboarding', PermissionAction.VIEW)
  expiringContracts(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('days') days?: string,
  ) {
    const scope = resolveResourceScope(req.user, 'onboarding');
    return this.employeesService.listExpiringContracts(
      req.user.tenantId,
      days ? Number(days) : 30,
      scope,
    );
  }

  @Get('contract-types')
  @RequirePermission('onboarding', PermissionAction.VIEW)
  listContractTypes(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.employeesService.listContractTypes(req.user.tenantId);
  }

  @Post('contract-types')
  @RequirePermission('onboarding', PermissionAction.MANAGE)
  createContractType(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() rawBody: unknown,
  ) {
    const parsed = createContractTypeSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.employeesService.createContractType(
      req.user.tenantId,
      req.user.userId,
      parsed.data,
    );
  }

  @Patch('contract-types/:id')
  @RequirePermission('onboarding', PermissionAction.MANAGE)
  updateContractType(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateContractTypeSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.employeesService.updateContractType(
      req.user.tenantId,
      req.user.userId,
      id,
      parsed.data,
    );
  }

  @Get(':id')
  getById(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.employeesService.getEmployeeById(req.user.tenantId, req.user, id);
  }

  @Patch(':id')
  @RequirePermission('onboarding', PermissionAction.EDIT)
  updateProfile(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.employeesService.updateEmployeeProfile(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
      req.user,
    );
  }

  @Patch(':id/status')
  @RequirePermission('onboarding', PermissionAction.MANAGE)
  updateStatus(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      action: 'ACTIVATE' | 'DEACTIVATE' | 'RESIGN' | 'TERMINATE';
      notes?: string;
      renewMonths?: number;
      renewStartDate?: string;
    },
  ) {
    if (!body?.action) throw new BadRequestException('action is required');
    return this.employeesService.updateEmployeeStatus(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
      req.user,
    );
  }

  @Delete(':id')
  @RequirePermission('onboarding', PermissionAction.DELETE)
  deleteEmployee(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.employeesService.deleteEmployee(
      req.user.tenantId,
      req.user.userId,
      id,
      req.user,
    );
  }

  @Patch(':id/branch')
  @RequirePermission('onboarding', PermissionAction.EDIT)
  assignBranch(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body('branchId') branchId: string,
  ) {
    if (!branchId) throw new BadRequestException('branchId is required');
    return this.employeesService.assignBranch(
      req.user.tenantId,
      req.user.userId,
      id,
      branchId,
      req.user,
    );
  }

  @Patch(':id/manager')
  @RequirePermission('onboarding', PermissionAction.EDIT)
  assignManager(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body('managerId') managerId: string | null,
  ) {
    return this.employeesService.assignManager(
      req.user.tenantId,
      req.user.userId,
      id,
      managerId ?? null,
      req.user,
    );
  }

  @Patch(':id/salary')
  @RequirePermission('onboarding', PermissionAction.MANAGE)
  assignSalary(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = assignSalarySchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.employeesService.assignSalary(
      req.user.tenantId,
      req.user.userId,
      id,
      parsed.data,
      req.user,
    );
  }

  @Patch(':id/commission')
  @RequirePermission('onboarding', PermissionAction.MANAGE)
  assignCommission(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = assignCommissionSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.employeesService.assignCommission(
      req.user.tenantId,
      req.user.userId,
      id,
      parsed.data,
      req.user,
    );
  }

  @Post(':id/allowances')
  @RequirePermission('onboarding', PermissionAction.MANAGE)
  addAllowance(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = assignAllowanceSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.employeesService.addAllowance(
      req.user.tenantId,
      req.user.userId,
      id,
      parsed.data,
      req.user,
    );
  }

  @Delete(':id/allowances/:allowanceId')
  @RequirePermission('onboarding', PermissionAction.MANAGE)
  removeAllowance(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Param('allowanceId') allowanceId: string,
  ) {
    return this.employeesService.removeAllowance(
      req.user.tenantId,
      req.user.userId,
      id,
      allowanceId,
      req.user,
    );
  }

  @Post(':id/contracts')
  @RequirePermission('onboarding', PermissionAction.MANAGE)
  assignContract(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = assignContractSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.employeesService.assignContract(
      req.user.tenantId,
      req.user.userId,
      id,
      parsed.data,
      req.user,
    );
  }

  @Patch(':id/nominee-verification')
  @RequirePermission('onboarding', PermissionAction.APPROVE)
  verifyNominee(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = verifyNomineeSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.employeesService.verifyNominee(
      req.user.tenantId,
      req.user.userId,
      id,
      parsed.data.status,
      parsed.data.notes,
      req.user,
    );
  }

  @Post(':id/claims')
  submitClaim(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = createBenefitClaimSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.employeesService.submitBenefitClaim(
      req.user.tenantId,
      req.user,
      id,
      parsed.data,
    );
  }

  @Patch('claims/:claimId')
  @RequirePermission('onboarding', PermissionAction.APPROVE)
  updateClaimStatus(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('claimId') claimId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateBenefitClaimStatusSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.employeesService.updateBenefitClaimStatus(
      req.user.tenantId,
      req.user.userId,
      claimId,
      parsed.data.status,
      parsed.data.notes,
      req.user,
    );
  }
}
