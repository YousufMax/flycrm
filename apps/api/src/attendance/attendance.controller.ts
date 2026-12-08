import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PermissionAction } from '@fly-foreign/shared';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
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
  checkIn(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId: string;
      branchId: string;
      employeeId: string;
      geoLocation?: string;
    },
  ) {
    return this.attendanceService.recordCheckIn(
      req.user.tenantId,
      body.companyId,
      body.branchId,
      body.employeeId,
      new Date(),
      { ipAddress: req.ip, geoLocation: body.geoLocation },
    );
  }

  @Get()
  @RequirePermission('attendance', PermissionAction.VIEW)
  list(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('companyId') companyId?: string,
  ) {
    return this.prisma.attendanceRecord.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(companyId ? { companyId } : {}),
      },
      orderBy: { workDate: 'desc' },
      take: 100,
    });
  }

  @Post('leaves')
  @RequirePermission('attendance', PermissionAction.CREATE)
  requestLeave(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId: string;
      employeeId: string;
      leaveType: string;
      startDate: string;
      endDate: string;
      daysCount: number;
      reason: string;
    },
  ) {
    return this.prisma.leaveRequest.create({
      data: {
        tenantId: req.user.tenantId,
        companyId: body.companyId,
        employeeId: body.employeeId,
        leaveType: body.leaveType,
        startDate: new Date(body.startDate),
        endDate: new Date(body.endDate),
        daysCount: body.daysCount,
        reason: body.reason,
      },
    });
  }
}
