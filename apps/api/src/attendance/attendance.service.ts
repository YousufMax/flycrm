import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { getTimezoneOffsetMinutes } from '../common/dhaka-time.util';
import { PrismaService } from '../prisma/prisma.service';

export interface AttendancePolicyConfig {
  officeStartTime: string; // "10:00"
  officeEndTime: string; // "20:00"
  breakMinutes: number; // 60
  weeklyHoliday: string; // "FRIDAY"
  graceMinutes: number; // 0 or configurable
}

export interface AttendanceEvaluation {
  status: 'PRESENT' | 'LATE' | 'HALF_DAY' | 'HOLIDAY';
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  workedMinutes: number;
}

/**
 * Pure, independently testable attendance calculation engine.
 * Evaluates check-in/check-out against configurable shift & holiday rules.
 */
export function evaluateAttendance(
  checkInAt: Date,
  checkOutAt: Date | null,
  policy: AttendancePolicyConfig,
  isPublicHoliday = false,
  tzOffsetMinutes = 0,
): AttendanceEvaluation {
  const dayNames = [
    'SUNDAY',
    'MONDAY',
    'TUESDAY',
    'WEDNESDAY',
    'THURSDAY',
    'FRIDAY',
    'SATURDAY',
  ];
  const offsetMs = tzOffsetMinutes * 60000;
  const localIn = new Date(checkInAt.getTime() + offsetMs);
  const localOut = checkOutAt ? new Date(checkOutAt.getTime() + offsetMs) : null;

  const dayOfWeek = dayNames[localIn.getUTCDay()];

  const [startH, startM] = policy.officeStartTime.split(':').map(Number);
  const [endH, endM] = policy.officeEndTime.split(':').map(Number);

  const scheduledStart = new Date(localIn);
  scheduledStart.setUTCHours(startH, startM, 0, 0);

  const scheduledEnd = new Date(localIn);
  scheduledEnd.setUTCHours(endH, endM, 0, 0);

  const rawLateMinutes = Math.max(
    0,
    Math.floor((localIn.getTime() - scheduledStart.getTime()) / 60000),
  );
  const lateMinutes = rawLateMinutes > policy.graceMinutes ? rawLateMinutes : 0;

  let workedMinutes = 0;
  let earlyLeaveMinutes = 0;
  let overtimeMinutes = 0;

  if (localOut) {
    const grossMinutes = Math.max(
      0,
      Math.floor((localOut.getTime() - localIn.getTime()) / 60000),
    );
    workedMinutes = Math.max(0, grossMinutes - policy.breakMinutes);
    earlyLeaveMinutes = Math.max(
      0,
      Math.floor((scheduledEnd.getTime() - localOut.getTime()) / 60000),
    );
    overtimeMinutes = Math.max(
      0,
      Math.floor((localOut.getTime() - scheduledEnd.getTime()) / 60000),
    );
  }

  if (isPublicHoliday || dayOfWeek === policy.weeklyHoliday.toUpperCase()) {
    return {
      status: 'HOLIDAY',
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      overtimeMinutes: workedMinutes,
      workedMinutes,
    };
  }

  const scheduledNetMinutes =
    Math.floor((scheduledEnd.getTime() - scheduledStart.getTime()) / 60000) -
    policy.breakMinutes;

  let status: AttendanceEvaluation['status'] = 'PRESENT';
  if (checkOutAt && workedMinutes > 0 && workedMinutes < scheduledNetMinutes / 2) {
    status = 'HALF_DAY';
  } else if (lateMinutes > 0) {
    status = 'LATE';
  }

  return {
    status,
    lateMinutes,
    earlyLeaveMinutes,
    overtimeMinutes,
    workedMinutes,
  };
}

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  private async findEffectivePolicy(
    tenantId: string,
    companyId: string,
    branchId?: string | null,
  ) {
    const policies = await this.prisma.attendancePolicy.findMany({
      where: {
        tenantId,
        companyId,
        isActive: true,
        OR: [...(branchId ? [{ branchId }] : []), { branchId: null }],
      },
      orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    });
    if (branchId) {
      const branchSpecific = policies.find((p) => p.branchId === branchId);
      if (branchSpecific) return branchSpecific;
    }
    return policies.find((p) => p.branchId === null) ?? policies[0] ?? null;
  }

  async recordCheckIn(
    tenantId: string,
    companyId: string,
    branchId: string,
    employeeId: string,
    checkInAt: Date,
    meta?: { ipAddress?: string; geoLocation?: string },
  ) {
    const [branch, policy] = await Promise.all([
      branchId
        ? this.prisma.branch.findUnique({
            where: { id: branchId },
            select: { timezone: true },
          })
        : null,
      this.findEffectivePolicy(tenantId, companyId, branchId),
    ]);

    const tzOffsetMinutes = getTimezoneOffsetMinutes(branch?.timezone ?? 'Asia/Dhaka', checkInAt);

    const evalResult = evaluateAttendance(
      checkInAt,
      null,
      {
        officeStartTime: policy?.officeStartTime ?? '10:00',
        officeEndTime: policy?.officeEndTime ?? '20:00',
        breakMinutes: policy?.breakMinutes ?? 60,
        weeklyHoliday: policy?.weeklyHoliday ?? 'FRIDAY',
        graceMinutes: policy?.graceMinutes ?? 0,
      },
      false,
      tzOffsetMinutes,
    );

    const workDate = new Date(
      new Date(checkInAt.getTime() + tzOffsetMinutes * 60000).toISOString().slice(0, 10),
    );

    const existing = await this.prisma.attendanceRecord.findUnique({
      where: { employeeId_workDate: { employeeId, workDate } },
    });
    if (existing?.checkInAt) {
      throw new ConflictException('Employee is already checked in for today.');
    }

    return this.prisma.attendanceRecord.upsert({
      where: {
        employeeId_workDate: { employeeId, workDate },
      },
      update: {
        checkInAt,
        checkOutAt: null,
        lateMinutes: evalResult.lateMinutes,
        status: evalResult.status,
        ipAddress: meta?.ipAddress,
        geoLocation: meta?.geoLocation,
      },
      create: {
        tenantId,
        companyId,
        branchId,
        employeeId,
        workDate,
        checkInAt,
        lateMinutes: evalResult.lateMinutes,
        status: evalResult.status,
        ipAddress: meta?.ipAddress,
        geoLocation: meta?.geoLocation,
      },
    });
  }

  async recordCheckOut(
    tenantId: string,
    companyId: string,
    employeeId: string,
    checkOutAt: Date,
  ) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, tenantId },
      select: { branchId: true },
    });
    const branch = emp?.branchId
      ? await this.prisma.branch.findUnique({
          where: { id: emp.branchId },
          select: { timezone: true },
        })
      : null;
    const tzOffsetMinutes = getTimezoneOffsetMinutes(branch?.timezone ?? 'Asia/Dhaka', checkOutAt);
    const workDate = new Date(
      new Date(checkOutAt.getTime() + tzOffsetMinutes * 60000).toISOString().slice(0, 10),
    );
    let existing = await this.prisma.attendanceRecord.findUnique({
      where: { employeeId_workDate: { employeeId, workDate } },
    });
    // Support overnight / post-midnight shifts: if today has no open check-in,
    // look for an open check-in within the last 24 hours.
    if (!existing || !existing.checkInAt || existing.checkOutAt) {
      const openRecent = await this.prisma.attendanceRecord.findFirst({
        where: {
          tenantId,
          employeeId,
          checkInAt: { gte: new Date(checkOutAt.getTime() - 24 * 60 * 60 * 1000) },
          checkOutAt: null,
        },
        orderBy: { checkInAt: 'desc' },
      });
      if (openRecent) {
        existing = openRecent;
      }
    }
    if (!existing || existing.tenantId !== tenantId || !existing.checkInAt) {
      throw new BadRequestException(
        'No active check-in found for today. Please record check-in first.',
      );
    }
    if (existing.checkOutAt) {
      throw new ConflictException('Employee is already checked out for today.');
    }

    const policy = await this.findEffectivePolicy(
      tenantId,
      existing.companyId,
      existing.branchId,
    );

    const evalResult = evaluateAttendance(
      existing.checkInAt ?? checkOutAt,
      checkOutAt,
      {
        officeStartTime: policy?.officeStartTime ?? '10:00',
        officeEndTime: policy?.officeEndTime ?? '20:00',
        breakMinutes: policy?.breakMinutes ?? 60,
        weeklyHoliday: policy?.weeklyHoliday ?? 'FRIDAY',
        graceMinutes: policy?.graceMinutes ?? 0,
      },
      false,
      tzOffsetMinutes,
    );

    return this.prisma.attendanceRecord.update({
      where: { id: existing.id },
      data: {
        checkOutAt,
        earlyLeaveMins: evalResult.earlyLeaveMinutes,
        overtimeMinutes: evalResult.overtimeMinutes,
        status: evalResult.status,
      },
    });
  }
}
