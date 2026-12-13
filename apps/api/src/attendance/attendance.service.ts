import { Injectable } from '@nestjs/common';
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
  const dayOfWeek = dayNames[checkInAt.getUTCDay()];

  const [startH, startM] = policy.officeStartTime.split(':').map(Number);
  const [endH, endM] = policy.officeEndTime.split(':').map(Number);

  const scheduledStart = new Date(checkInAt);
  scheduledStart.setUTCHours(startH, startM, 0, 0);

  const scheduledEnd = new Date(checkInAt);
  scheduledEnd.setUTCHours(endH, endM, 0, 0);

  const rawLateMinutes = Math.max(
    0,
    Math.floor((checkInAt.getTime() - scheduledStart.getTime()) / 60000),
  );
  const lateMinutes = rawLateMinutes > policy.graceMinutes ? rawLateMinutes : 0;

  let workedMinutes = 0;
  let earlyLeaveMinutes = 0;
  let overtimeMinutes = 0;

  if (checkOutAt) {
    const grossMinutes = Math.max(
      0,
      Math.floor((checkOutAt.getTime() - checkInAt.getTime()) / 60000),
    );
    workedMinutes = Math.max(0, grossMinutes - policy.breakMinutes);
    earlyLeaveMinutes = Math.max(
      0,
      Math.floor((scheduledEnd.getTime() - checkOutAt.getTime()) / 60000),
    );
    overtimeMinutes = Math.max(
      0,
      Math.floor((checkOutAt.getTime() - scheduledEnd.getTime()) / 60000),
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

  async recordCheckIn(
    tenantId: string,
    companyId: string,
    branchId: string,
    employeeId: string,
    checkInAt: Date,
    meta?: { ipAddress?: string; geoLocation?: string },
  ) {
    const policy = await this.prisma.attendancePolicy.findFirst({
      where: { tenantId, companyId, isActive: true },
      orderBy: { effectiveFrom: 'desc' },
    });

    const evalResult = evaluateAttendance(checkInAt, null, {
      officeStartTime: policy?.officeStartTime ?? '10:00',
      officeEndTime: policy?.officeEndTime ?? '20:00',
      breakMinutes: policy?.breakMinutes ?? 60,
      weeklyHoliday: policy?.weeklyHoliday ?? 'FRIDAY',
      graceMinutes: policy?.graceMinutes ?? 0,
    });

    const workDate = new Date(checkInAt.toISOString().slice(0, 10));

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
    const workDate = new Date(checkOutAt.toISOString().slice(0, 10));
    const existing = await this.prisma.attendanceRecord.findUnique({
      where: { employeeId_workDate: { employeeId, workDate } },
    });
    if (!existing || existing.tenantId !== tenantId) {
      return this.prisma.attendanceRecord.create({
        data: {
          tenantId,
          companyId,
          branchId: existing?.branchId ?? companyId,
          employeeId,
          workDate,
          checkOutAt,
          status: 'HALF_DAY',
        },
      });
    }

    const policy = await this.prisma.attendancePolicy.findFirst({
      where: { tenantId, companyId: existing.companyId, isActive: true },
      orderBy: { effectiveFrom: 'desc' },
    });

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
