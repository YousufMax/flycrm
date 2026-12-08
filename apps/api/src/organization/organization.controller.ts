import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PermissionAction, updateBranchSchema } from '@fly-foreign/shared';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { OrganizationService } from './organization.service';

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
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.VIEW)
  listBranches(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('companyId') companyId?: string,
  ) {
    return this.orgService.listBranches(req.user.tenantId, companyId);
  }

  @Patch('branches/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('organization', PermissionAction.EDIT)
  updateBranch(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateBranchSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.orgService.updateBranch(req.user.tenantId, req.user.userId, id, parsed.data);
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
}
