import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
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
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { EmployeesService } from './employees.service';

@ApiTags('Employees')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  @RequirePermission('onboarding', PermissionAction.VIEW)
  list(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.employeesService.listEmployees(req.user.tenantId);
  }

  @Get('me')
  me(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.employeesService.getMyProfile(req.user.tenantId, req.user);
  }

  @Get('managers')
  @RequirePermission('onboarding', PermissionAction.VIEW)
  managers(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.employeesService.listManagers(req.user.tenantId);
  }

  @Get('contracts/expiring')
  @RequirePermission('onboarding', PermissionAction.VIEW)
  expiringContracts(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('days') days?: string,
  ) {
    return this.employeesService.listExpiringContracts(
      req.user.tenantId,
      days ? Number(days) : 30,
    );
  }

  @Get('contract-types')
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
    return this.employeesService.updateEmployeeProfile(req.user.tenantId, req.user.userId, id, body);
  }

  @Patch(':id/status')
  @RequirePermission('onboarding', PermissionAction.MANAGE)
  updateStatus(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { action: 'ACTIVATE' | 'DEACTIVATE' | 'RESIGN' | 'TERMINATE'; notes?: string },
  ) {
    if (!body?.action) throw new BadRequestException('action is required');
    return this.employeesService.updateEmployeeStatus(req.user.tenantId, req.user.userId, id, body);
  }

  @Delete(':id')
  @RequirePermission('onboarding', PermissionAction.DELETE)
  deleteEmployee(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.employeesService.deleteEmployee(req.user.tenantId, req.user.userId, id);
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
    );
  }
}
