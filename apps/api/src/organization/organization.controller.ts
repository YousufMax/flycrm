import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PermissionAction, updateBranchSchema } from '@fly-foreign/shared';
import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { resolveResourceScope } from '../rbac/scope.util';
import { BranchCustomizationConfig, OrganizationService } from './organization.service';

class CreateCompanyDto {
  @IsString()
  @MinLength(2)
  code: string;

  @IsString()
  @MinLength(2)
  legalName: string;

  @IsString()
  @MinLength(2)
  brandName: string;

  @IsOptional()
  @IsString()
  baseCurrency?: string;

  @IsOptional()
  @IsString()
  taxRegistrationNo?: string;

  @IsOptional()
  @IsString()
  invoicePrefix?: string;

  @IsOptional()
  @IsString()
  primaryColor?: string;
}

class UpdateCompanyDto {
  @IsOptional()
  @IsString()
  legalName?: string;

  @IsOptional()
  @IsString()
  brandName?: string;

  @IsOptional()
  @IsString()
  baseCurrency?: string;

  @IsOptional()
  @IsString()
  taxRegistrationNo?: string | null;

  @IsOptional()
  @IsString()
  invoicePrefix?: string;

  @IsOptional()
  @IsString()
  primaryColor?: string;

  @IsOptional()
  @IsString()
  logoUrl?: string | null;
}

class CreateBranchDto {
  @IsString()
  companyId: string;

  @IsString()
  @MinLength(2)
  code: string;

  @IsString()
  @MinLength(2)
  name: string;

  @IsString()
  country: string;

  @IsString()
  city: string;

  @IsString()
  address: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsObject()
  customization?: Partial<BranchCustomizationConfig>;
}

class UpdateBranchCustomizationDto {
  @IsOptional()
  @IsString()
  branchType?: string;

  @IsOptional()
  @IsString()
  managerEmployeeId?: string | null;

  @IsOptional()
  @IsString()
  managerName?: string | null;

  @IsOptional()
  @IsString()
  contactPhone?: string;

  @IsOptional()
  @IsString()
  whatsappNumber?: string;

  @IsOptional()
  @IsString()
  contactEmail?: string;

  @IsOptional()
  @IsString()
  customInvoicePrefix?: string;

  @IsOptional()
  @IsString()
  receiptFooterNote?: string;

  @IsOptional()
  @IsNumber()
  monthlyRevenueTarget?: number;

  @IsOptional()
  @IsString()
  officeStartTime?: string;

  @IsOptional()
  @IsString()
  officeEndTime?: string;

  @IsOptional()
  @IsNumber()
  breakMinutes?: number;

  @IsOptional()
  @IsNumber()
  graceMinutes?: number;

  @IsOptional()
  @IsString()
  weeklyHoliday?: string;

  @IsOptional()
  @IsArray()
  enabledCategories?: string[];

  @IsOptional()
  @IsBoolean()
  allowWalkInQueue?: boolean;

  @IsOptional()
  @IsBoolean()
  autoAssignRoundRobin?: boolean;

  @IsOptional()
  @IsBoolean()
  allowBranchDiscountOverride?: boolean;

  @IsOptional()
  @IsBoolean()
  requirePassportCustodyPhoto?: boolean;
}

class SetBranchStatusDto {
  @IsBoolean()
  isActive: boolean;
}

class CreateDepartmentDto {
  @IsString()
  companyId: string;

  @IsString()
  @MinLength(2)
  code: string;

  @IsString()
  @MinLength(2)
  name: string;
}

class UpdateDepartmentDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

class CreateDesignationDto {
  @IsString()
  companyId: string;

  @IsString()
  @MinLength(2)
  code: string;

  @IsString()
  @MinLength(2)
  title: string;

  @IsOptional()
  @IsNumber()
  level?: number;
}

class UpdateDesignationDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsNumber()
  level?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@ApiTags('Organization')
@Controller('organization')
export class OrganizationController {
  constructor(private readonly orgService: OrganizationService) {}

  @Get('branches/public')
  listBranchesPublic(@Query('companyId') companyId?: string) {
    return this.orgService.listBranchesPublic(companyId);
  }

  @Get('branches')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  listBranches(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('companyId') companyId?: string,
  ) {
    return this.orgService.listBranches(req.user.tenantId, companyId, req.user);
  }

  @Post('branches')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.CREATE)
  createBranch(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() body: CreateBranchDto,
  ) {
    return this.orgService.createBranch(req.user.tenantId, req.user.userId, body);
  }

  @Patch('branches/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.EDIT)
  updateBranch(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: Record<string, unknown>,
  ) {
    resolveResourceScope(req.user, 'organization', id);
    const { code, ...rest } = rawBody ?? {};
    const parsed = updateBranchSchema.safeParse(rest);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.orgService.updateBranch(req.user.tenantId, req.user.userId, id, {
      ...parsed.data,
      ...(typeof code === 'string' && code.trim().length >= 2 ? { code: code.trim() } : {}),
    });
  }

  @Patch('branches/:id/status')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.EDIT)
  setBranchStatus(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: SetBranchStatusDto,
  ) {
    resolveResourceScope(req.user, 'organization', id);
    return this.orgService.setBranchStatus(
      req.user.tenantId,
      req.user.userId,
      id,
      Boolean(body?.isActive),
    );
  }

  @Put('branches/:id/customization')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.EDIT)
  updateBranchCustomization(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: UpdateBranchCustomizationDto,
  ) {
    resolveResourceScope(req.user, 'organization', id);
    return this.orgService.updateBranchCustomization(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Delete('branches/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.DELETE)
  deleteBranch(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Query('reassignToBranchId') reassignToBranchId?: string,
  ) {
    resolveResourceScope(req.user, 'organization', id);
    return this.orgService.deleteBranch(
      req.user.tenantId,
      req.user.userId,
      id,
      reassignToBranchId,
    );
  }

  @Get('companies')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.VIEW)
  listCompanies(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.orgService.listCompanies(req.user.tenantId);
  }

  @Post('companies')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.CREATE)
  createCompany(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() body: CreateCompanyDto,
  ) {
    return this.orgService.createCompany(req.user.tenantId, req.user.userId, body);
  }

  @Patch('companies/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.EDIT)
  updateCompany(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: UpdateCompanyDto,
  ) {
    return this.orgService.updateCompany(req.user.tenantId, req.user.userId, id, body);
  }

  @Get('companies/:companyId/departments')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.VIEW)
  listDepartments(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('companyId') companyId: string,
  ) {
    return this.orgService.listDepartments(req.user.tenantId, companyId);
  }

  @Post('departments')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.CREATE)
  createDepartment(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() body: CreateDepartmentDto,
  ) {
    return this.orgService.createDepartment(req.user.tenantId, req.user.userId, body);
  }

  @Patch('departments/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.EDIT)
  updateDepartment(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: UpdateDepartmentDto,
  ) {
    return this.orgService.updateDepartment(req.user.tenantId, req.user.userId, id, body);
  }

  @Delete('departments/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.DELETE)
  deleteDepartment(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.orgService.deleteDepartment(req.user.tenantId, req.user.userId, id);
  }

  @Get('companies/:companyId/designations')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.VIEW)
  listDesignations(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('companyId') companyId: string,
  ) {
    return this.orgService.listDesignations(req.user.tenantId, companyId);
  }

  @Post('designations')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.CREATE)
  createDesignation(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() body: CreateDesignationDto,
  ) {
    return this.orgService.createDesignation(req.user.tenantId, req.user.userId, body);
  }

  @Patch('designations/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.EDIT)
  updateDesignation(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: UpdateDesignationDto,
  ) {
    return this.orgService.updateDesignation(req.user.tenantId, req.user.userId, id, body);
  }

  @Delete('designations/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.DELETE)
  deleteDesignation(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.orgService.deleteDesignation(req.user.tenantId, req.user.userId, id);
  }
}
