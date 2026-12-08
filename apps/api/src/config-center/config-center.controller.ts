import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PermissionAction } from '@fly-foreign/shared';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { ConfigCenterService } from './config-center.service';

@ApiTags('Admin Configuration Center')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('config-center')
export class ConfigCenterController {
  constructor(private readonly configService: ConfigCenterService) {}

  @Get('categories')
  @RequirePermission('organization', PermissionAction.VIEW)
  listCategories(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.configService.listCategories(req.user.tenantId);
  }

  @Post('categories')
  @RequirePermission('organization', PermissionAction.MANAGE)
  createCategory(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() body: { code: string; name: string; description?: string; sortOrder?: number },
  ) {
    return this.configService.createCategory(req.user.tenantId, req.user.userId, body);
  }

  @Patch('categories/:id/toggle')
  @RequirePermission('organization', PermissionAction.MANAGE)
  toggleCategory(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { isEnabled: boolean },
  ) {
    return this.configService.toggleCategory(
      req.user.tenantId,
      req.user.userId,
      id,
      body.isEnabled,
    );
  }

  @Patch('categories/:id/payment-upload')
  @RequirePermission('organization', PermissionAction.MANAGE)
  toggleCategoryPaymentUpload(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { allowCustomerPaymentUpload: boolean },
  ) {
    return this.configService.toggleCategoryPaymentUpload(
      req.user.tenantId,
      req.user.userId,
      id,
      body.allowCustomerPaymentUpload,
    );
  }

  @Post('categories/:id/fields')
  @RequirePermission('organization', PermissionAction.MANAGE)
  addCustomField(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      fieldKey: string;
      label: string;
      fieldType: string;
      placeholder?: string;
      isRequired?: boolean;
      defaultValue?: string;
      options?: string[];
      employeeVisible?: boolean;
      customerVisible?: boolean;
      invoiceVisible?: boolean;
    },
  ) {
    return this.configService.addCustomField(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Post('categories/:id/documents')
  @RequirePermission('documents', PermissionAction.MANAGE)
  addDocumentTemplate(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      sectionName?: string;
      country?: string;
      name: string;
      instructions?: string;
      isRequired?: boolean;
      allowedFormats?: string;
      maxSizeMb?: number;
      hasExpiry?: boolean;
    },
  ) {
    return this.configService.addDocumentTemplate(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Patch('documents/:templateId/toggle')
  @RequirePermission('documents', PermissionAction.MANAGE)
  toggleDocumentTemplate(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('templateId') templateId: string,
    @Body() body: { isEnabled: boolean },
  ) {
    return this.configService.toggleDocumentTemplate(
      req.user.tenantId,
      req.user.userId,
      templateId,
      body.isEnabled,
    );
  }
}
