import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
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
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { resolveResourceScope } from '../rbac/scope.util';
import { getDhakaDateStr } from '../common/dhaka-time.util';
import { AttendanceService } from './attendance.service';

export type BreakCategory = 'PRAYER' | 'LUNCH' | 'TEA' | 'OTHER';

export interface AttendanceBreakEntry {
  id: string;
  type: BreakCategory;
  note: string;
  plannedMinutes: number;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
}

const VALID_BREAK_TYPES: readonly BreakCategory[] = ['PRAYER', 'LUNCH', 'TEA', 'OTHER'];

function parseBreaksJson(raw: unknown): AttendanceBreakEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is AttendanceBreakEntry =>
      Boolean(item) && typeof item === 'object' && typeof (item as AttendanceBreakEntry).startedAt === 'string',
  );
}

@ApiTags('Attendance & Leave')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('attendance')
export class AttendanceController {
  constructor(
    private readonly attendanceService: AttendanceService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('check-in')
  @RequirePermission('attendance', PermissionAction.CREATE)
  async checkIn(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId?: string;
      branchId?: string;
      employeeId?: string;
      geoLocation?: string;
    },
  ) {
    const scope = resolveResourceScope(req.user, 'attendance');
    const ownEmp = await this.prisma.employeeProfile.findFirst({
      where: { tenantId: req.user.tenantId, userId: req.user.userId },
    });

    if (scope.ownUserIdOnly && body.employeeId && (!ownEmp || body.employeeId !== ownEmp.id)) {
      throw new ForbiddenException('You can only check in for your own employee account.');
    }

    let companyId = scope.ownUserIdOnly ? ownEmp?.companyId : body.companyId;
    let branchId = scope.ownUserIdOnly ? ownEmp?.branchId : body.branchId;
    let employeeId = scope.ownUserIdOnly ? ownEmp?.id : body.employeeId;

    if (employeeId && !scope.ownUserIdOnly) {
      const targetEmp = await this.prisma.employeeProfile.findFirst({
        where: { id: employeeId, tenantId: req.user.tenantId },
        select: { id: true, companyId: true, branchId: true },
      });
      if (!targetEmp) {
        throw new NotFoundException('Target employee not found in this organization.');
      }
      companyId = targetEmp.companyId;
      branchId = targetEmp.branchId;
    }

    if (!employeeId || !companyId || !branchId) {
      if (!ownEmp) {
        throw new NotFoundException('Employee profile not found for this account.');
      }
      employeeId = employeeId || ownEmp.id;
      companyId = companyId || ownEmp.companyId;
      branchId = branchId || ownEmp.branchId;
    }

    if (scope.enforcedBranchId && branchId !== scope.enforcedBranchId) {
      throw new ForbiddenException('Access denied: you cannot check in an employee from another branch.');
    }

    return this.attendanceService.recordCheckIn(
      req.user.tenantId,
      companyId,
      branchId,
      employeeId,
      new Date(),
      { ipAddress: req.ip, geoLocation: body.geoLocation || 'Office' },
    );
  }

  @Post('check-out')
  @RequirePermission('attendance', PermissionAction.CREATE)
  async checkOut(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId?: string;
      employeeId?: string;
      breakMinutes?: number;
    },
  ) {
    const scope = resolveResourceScope(req.user, 'attendance');
    const ownEmp = await this.prisma.employeeProfile.findFirst({
      where: { tenantId: req.user.tenantId, userId: req.user.userId },
    });

    if (scope.ownUserIdOnly && body.employeeId && (!ownEmp || body.employeeId !== ownEmp.id)) {
      throw new ForbiddenException('You can only check out for your own employee account.');
    }

    let companyId = scope.ownUserIdOnly ? ownEmp?.companyId : body.companyId;
    let employeeId = scope.ownUserIdOnly ? ownEmp?.id : body.employeeId;
    if (!employeeId || !companyId) {
      if (!ownEmp) {
        throw new NotFoundException('Employee profile not found for this account.');
      }
      employeeId = employeeId || ownEmp.id;
      companyId = companyId || ownEmp.companyId;
    }

    if (scope.enforcedBranchId) {
      const targetEmp = await this.prisma.employeeProfile.findFirst({
        where: { id: employeeId, tenantId: req.user.tenantId },
        select: { branchId: true },
      });
      if (!targetEmp || targetEmp.branchId !== scope.enforcedBranchId) {
        throw new ForbiddenException('Access denied: you cannot check out an employee from another branch.');
      }
    }

    const updated = await this.attendanceService.recordCheckOut(
      req.user.tenantId,
      companyId,
      employeeId,
      new Date(),
    );
    if (updated?.id) {
      const existingBreaks = parseBreaksJson((updated as { breaksJson?: unknown }).breaksJson);
      const nowIso = new Date().toISOString();
      let closedActiveBreak = false;
      const finalizedBreaks = existingBreaks.map((b) => {
        if (!b.endedAt) {
          closedActiveBreak = true;
          const durSec = Math.max(0, Math.floor((Date.now() - new Date(b.startedAt).getTime()) / 1000));
          return { ...b, endedAt: nowIso, durationSeconds: durSec };
        }
        return b;
      });
      const totalLoggedSec = finalizedBreaks.reduce((s, b) => s + (Number(b.durationSeconds) || 0), 0);
      const totalLoggedMins = Math.round(totalLoggedSec / 60);
      const incomingMins =
        typeof body.breakMinutes === 'number' && Number.isFinite(body.breakMinutes) && body.breakMinutes > 0
          ? Math.round(body.breakMinutes)
          : 0;
      const finalBreakMinutes = Math.max(
        Number(updated.breakMinutes ?? 0),
        totalLoggedMins,
        incomingMins,
      );
      if (closedActiveBreak || finalBreakMinutes !== Number(updated.breakMinutes ?? 0)) {
        return this.prisma.attendanceRecord.update({
          where: { id: updated.id },
          data: {
            breakMinutes: finalBreakMinutes,
            ...(closedActiveBreak ? { breaksJson: finalizedBreaks as unknown as object } : {}),
          },
        });
      }
    }
    return updated;
  }

  @Post('break/start')
  @RequirePermission('attendance', PermissionAction.CREATE)
  async startBreak(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      employeeId?: string;
      type?: string;
      note?: string;
      plannedMinutes?: number;
    },
  ) {
    const scope = resolveResourceScope(req.user, 'attendance');
    const ownEmp = await this.prisma.employeeProfile.findFirst({
      where: { tenantId: req.user.tenantId, userId: req.user.userId },
    });

    if (scope.ownUserIdOnly && body.employeeId && (!ownEmp || body.employeeId !== ownEmp.id)) {
      throw new ForbiddenException('You can only start a break for your own employee account.');
    }

    const employeeId = scope.ownUserIdOnly ? ownEmp?.id : body.employeeId || ownEmp?.id;
    if (!employeeId) {
      throw new NotFoundException('Employee profile not found for this account.');
    }

    if (scope.enforcedBranchId) {
      const targetEmp = await this.prisma.employeeProfile.findFirst({
        where: { id: employeeId, tenantId: req.user.tenantId },
        select: { branchId: true },
      });
      if (!targetEmp || targetEmp.branchId !== scope.enforcedBranchId) {
        throw new ForbiddenException('Access denied: you cannot update attendance for another branch.');
      }
    }

    const rawType = String(body.type ?? '').trim().toUpperCase() as BreakCategory;
    if (!VALID_BREAK_TYPES.includes(rawType)) {
      throw new BadRequestException('Break type must be one of: PRAYER, LUNCH, TEA, OTHER.');
    }

    const note = String(body.note ?? '').trim().slice(0, 160);
    if (rawType === 'OTHER' && !note) {
      throw new BadRequestException('Please enter a short reason for your break.');
    }

    const plannedRaw = Number(body.plannedMinutes ?? 15);
    if (!Number.isFinite(plannedRaw) || plannedRaw < 1 || plannedRaw > 240) {
      throw new BadRequestException('Break duration must be between 1 and 240 minutes.');
    }
    const plannedMinutes = Math.round(plannedRaw);

    const todayStr = getDhakaDateStr();
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);
    const record = await this.prisma.attendanceRecord.findFirst({
      where: {
        tenantId: req.user.tenantId,
        employeeId,
        workDate: { gte: todayDate },
      },
      orderBy: { checkInAt: 'desc' },
    });

    if (!record || !record.checkInAt) {
      throw new BadRequestException('Please check in before starting a break.');
    }
    if (record.checkOutAt && record.checkOutAt.getTime() >= record.checkInAt.getTime()) {
      throw new BadRequestException('Cannot start a break after duty has ended.');
    }

    const existingBreaks = parseBreaksJson((record as { breaksJson?: unknown }).breaksJson);
    if (existingBreaks.some((b) => !b.endedAt)) {
      throw new ConflictException('A break is already active. Please resume duty first.');
    }

    const newBreak: AttendanceBreakEntry = {
      id: `brk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: rawType,
      note,
      plannedMinutes,
      startedAt: new Date().toISOString(),
      endedAt: null,
      durationSeconds: 0,
    };

    const nextBreaks = [...existingBreaks, newBreak];
    const updated = await this.prisma.attendanceRecord.update({
      where: { id: record.id },
      data: { breaksJson: nextBreaks as unknown as object },
    });

    return {
      activeBreak: newBreak,
      breaks: nextBreaks,
      breakMinutes: updated.breakMinutes,
    };
  }

  @Post('break/end')
  @RequirePermission('attendance', PermissionAction.CREATE)
  async endBreak(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() body: { employeeId?: string },
  ) {
    const scope = resolveResourceScope(req.user, 'attendance');
    const ownEmp = await this.prisma.employeeProfile.findFirst({
      where: { tenantId: req.user.tenantId, userId: req.user.userId },
    });

    if (scope.ownUserIdOnly && body.employeeId && (!ownEmp || body.employeeId !== ownEmp.id)) {
      throw new ForbiddenException('You can only end a break for your own employee account.');
    }

    const employeeId = scope.ownUserIdOnly ? ownEmp?.id : body.employeeId || ownEmp?.id;
    if (!employeeId) {
      throw new NotFoundException('Employee profile not found for this account.');
    }

    if (scope.enforcedBranchId) {
      const targetEmp = await this.prisma.employeeProfile.findFirst({
        where: { id: employeeId, tenantId: req.user.tenantId },
        select: { branchId: true },
      });
      if (!targetEmp || targetEmp.branchId !== scope.enforcedBranchId) {
        throw new ForbiddenException('Access denied: you cannot update attendance for another branch.');
      }
    }

    const todayStr = getDhakaDateStr();
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);
    const record = await this.prisma.attendanceRecord.findFirst({
      where: {
        tenantId: req.user.tenantId,
        employeeId,
        workDate: { gte: todayDate },
      },
      orderBy: { checkInAt: 'desc' },
    });

    if (!record) {
      throw new NotFoundException('No attendance record found for today.');
    }

    const existingBreaks = parseBreaksJson((record as { breaksJson?: unknown }).breaksJson);
    const activeIdx = existingBreaks.findIndex((b) => !b.endedAt);
    if (activeIdx === -1) {
      throw new BadRequestException('No active break found to end.');
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const nextBreaks = existingBreaks.map((b, idx) => {
      if (idx !== activeIdx) return b;
      const durSec = Math.max(0, Math.floor((nowMs - new Date(b.startedAt).getTime()) / 1000));
      return { ...b, endedAt: nowIso, durationSeconds: durSec };
    });

    const totalLoggedSec = nextBreaks.reduce((s, b) => s + (Number(b.durationSeconds) || 0), 0);
    const totalBreakMinutes = Math.max(
      Number(record.breakMinutes ?? 0),
      Math.round(totalLoggedSec / 60),
    );

    await this.prisma.attendanceRecord.update({
      where: { id: record.id },
      data: {
        breaksJson: nextBreaks as unknown as object,
        breakMinutes: totalBreakMinutes,
      },
    });

    return {
      endedBreak: nextBreaks[activeIdx],
      breaks: nextBreaks,
      breakMinutes: totalBreakMinutes,
      activeBreak: null,
    };
  }

  @Get()
  @RequirePermission('attendance', PermissionAction.VIEW)
  async list(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('companyId') companyId?: string,
  ) {
    const scope = resolveResourceScope(req.user, 'attendance');
    let ownEmpId: string | undefined;
    if (scope.ownUserIdOnly) {
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { tenantId: req.user.tenantId, userId: scope.ownUserIdOnly },
        select: { id: true },
      });
      ownEmpId = emp?.id ?? '__NONE__';
    }
    return this.prisma.attendanceRecord.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(companyId ? { companyId } : {}),
        ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
        ...(ownEmpId ? { employeeId: ownEmpId } : {}),
      },
      include: {
        employee: {
          select: { id: true, fullName: true, employeeCode: true },
        },
      },
      orderBy: { workDate: 'desc' },
      take: 500,
    });
  }

  @Get('leaves')
  @RequirePermission('attendance', PermissionAction.VIEW)
  async listLeaves(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('companyId') companyId?: string,
  ) {
    const scope = resolveResourceScope(req.user, 'attendance');
    let ownEmpId: string | undefined;
    if (scope.ownUserIdOnly) {
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { tenantId: req.user.tenantId, userId: scope.ownUserIdOnly },
        select: { id: true },
      });
      ownEmpId = emp?.id ?? '__NONE__';
    }
    return this.prisma.leaveRequest.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(companyId ? { companyId } : {}),
        ...(scope.enforcedBranchId ? { employee: { branchId: scope.enforcedBranchId } } : {}),
        ...(ownEmpId ? { employeeId: ownEmpId } : {}),
      },
      include: {
        employee: {
          select: { id: true, fullName: true, employeeCode: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Post('leaves')
  @RequirePermission('attendance', PermissionAction.CREATE)
  async requestLeave(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId?: string;
      employeeId?: string;
      leaveType: string;
      startDate: string;
      endDate: string;
      daysCount: number;
      reason: string;
    },
  ) {
    const scope = resolveResourceScope(req.user, 'attendance');
    const ownEmp = await this.prisma.employeeProfile.findFirst({
      where: { tenantId: req.user.tenantId, userId: req.user.userId },
    });

    if (scope.ownUserIdOnly && body.employeeId && (!ownEmp || body.employeeId !== ownEmp.id)) {
      throw new ForbiddenException('You can only submit leave requests for your own employee account.');
    }

    let companyId = scope.ownUserIdOnly ? ownEmp?.companyId : body.companyId;
    let employeeId = scope.ownUserIdOnly ? ownEmp?.id : body.employeeId;
    if (!employeeId || !companyId) {
      if (!ownEmp) {
        throw new NotFoundException('Employee profile not found for this account.');
      }
      employeeId = employeeId || ownEmp.id;
      companyId = companyId || ownEmp.companyId;
    }

    if (scope.enforcedBranchId) {
      const targetEmp = await this.prisma.employeeProfile.findFirst({
        where: { id: employeeId, tenantId: req.user.tenantId },
        select: { branchId: true },
      });
      if (!targetEmp || targetEmp.branchId !== scope.enforcedBranchId) {
        throw new ForbiddenException('Access denied: you cannot submit leave for an employee from another branch.');
      }
    }
    const start = new Date(body.startDate);
    const end = new Date(body.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new BadRequestException('Invalid start or end date.');
    }
    if (end.getTime() < start.getTime()) {
      throw new BadRequestException('End date cannot be earlier than start date.');
    }
    const overlapping = await this.prisma.leaveRequest.findFirst({
      where: {
        tenantId: req.user.tenantId,
        employeeId,
        status: { in: ['PENDING', 'APPROVED'] },
        startDate: { lte: end },
        endDate: { gte: start },
      },
      select: { id: true, status: true },
    });
    if (overlapping) {
      throw new ConflictException(
        `An overlapping ${overlapping.status.toLowerCase()} leave request already exists for these dates.`,
      );
    }
    return this.prisma.leaveRequest.create({
      data: {
        tenantId: req.user.tenantId,
        companyId,
        employeeId,
        leaveType: body.leaveType,
        startDate: start,
        endDate: end,
        daysCount: body.daysCount,
        reason: body.reason,
      },
    });
  }

  @Patch('leaves/:id')
  @RequirePermission('leave_management', PermissionAction.APPROVE)
  async updateLeaveStatus(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { status: 'APPROVED' | 'REJECTED' | 'PENDING' },
  ) {
    const allowedStatuses = new Set(['APPROVED', 'REJECTED', 'PENDING']);
    if (!body?.status || !allowedStatuses.has(body.status)) {
      throw new BadRequestException('Invalid leave status. Must be APPROVED, REJECTED, or PENDING.');
    }
    const scope = resolveResourceScope(req.user, 'leave_management');
    const existing = await this.prisma.leaveRequest.findFirst({
      where: { id, tenantId: req.user.tenantId },
      include: { employee: { select: { id: true, userId: true, branchId: true } } },
    });
    if (!existing) throw new NotFoundException('Leave request not found');
    if (
      scope.enforcedBranchId &&
      existing.employee?.branchId &&
      existing.employee.branchId !== scope.enforcedBranchId
    ) {
      throw new ForbiddenException(
        'Access denied: you cannot review leave requests for employees in another branch.',
      );
    }
    if (
      body.status === 'APPROVED' &&
      !req.user.isOwnership &&
      existing.employee?.userId === req.user.userId
    ) {
      throw new ForbiddenException('You cannot approve your own leave request.');
    }
    return this.prisma.leaveRequest.update({
      where: { id },
      data: {
        status: body.status,
        approvedBy:
          body.status === 'APPROVED' || body.status === 'REJECTED'
            ? req.user.userId
            : null,
      },
    });
  }
}
