import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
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
import { AttendanceService } from './attendance.service';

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
    let companyId = body.companyId;
    let branchId = body.branchId;
    let employeeId = body.employeeId;
    if (!employeeId || !companyId || !branchId) {
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { tenantId: req.user.tenantId, userId: req.user.userId },
      });
      if (!emp) {
        throw new NotFoundException('Employee profile not found for this account.');
      }
      employeeId = employeeId || emp.id;
      companyId = companyId || emp.companyId;
      branchId = branchId || emp.branchId;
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
    let companyId = body.companyId;
    let employeeId = body.employeeId;
    if (!employeeId || !companyId) {
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { tenantId: req.user.tenantId, userId: req.user.userId },
      });
      if (!emp) {
        throw new NotFoundException('Employee profile not found for this account.');
      }
      employeeId = employeeId || emp.id;
      companyId = companyId || emp.companyId;
    }
    const updated = await this.attendanceService.recordCheckOut(
      req.user.tenantId,
      companyId,
      employeeId,
      new Date(),
    );
    if (typeof body.breakMinutes === 'number' && body.breakMinutes > 0 && updated?.id) {
      return this.prisma.attendanceRecord.update({
        where: { id: updated.id },
        data: { breakMinutes: Math.round(body.breakMinutes) },
      });
    }
    return updated;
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
    let companyId = body.companyId;
    let employeeId = body.employeeId;
    if (!employeeId || !companyId) {
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { tenantId: req.user.tenantId, userId: req.user.userId },
      });
      if (!emp) {
        throw new NotFoundException('Employee profile not found for this account.');
      }
      employeeId = employeeId || emp.id;
      companyId = companyId || emp.companyId;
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
    const existing = await this.prisma.leaveRequest.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!existing) throw new NotFoundException('Leave request not found');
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
