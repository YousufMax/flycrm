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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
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

  @Patch('documents/:templateId')
  @RequirePermission('documents', PermissionAction.MANAGE)
  updateDocumentTemplate(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('templateId') templateId: string,
    @Body()
    body: {
      name?: string;
      isRequired?: boolean;
      isEnabled?: boolean;
      maxSizeMb?: number;
      country?: string | null;
    },
  ) {
    return this.configService.updateDocumentTemplate(
      req.user.tenantId,
      req.user.userId,
      templateId,
      body,
    );
  }

  @Delete('documents/:templateId')
  @RequirePermission('documents', PermissionAction.MANAGE)
  deleteDocumentTemplate(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('templateId') templateId: string,
  ) {
    return this.configService.deleteDocumentTemplate(
      req.user.tenantId,
      req.user.userId,
      templateId,
    );
  }

  @Patch('categories/:id')
  @RequirePermission('organization', PermissionAction.MANAGE)
  updateCategoryDetails(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      description?: string;
      sortOrder?: number;
      subcategories?: string[];
    },
  ) {
    return this.configService.updateCategoryDetails(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Patch('fields/:fieldId')
  @RequirePermission('organization', PermissionAction.MANAGE)
  updateCustomField(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('fieldId') fieldId: string,
    @Body()
    body: {
      label?: string;
      fieldType?: string;
      isRequired?: boolean;
      isEnabled?: boolean;
      conditionFieldKey?: string;
      conditionEqualsValue?: string;
    },
  ) {
    return this.configService.updateCustomField(
      req.user.tenantId,
      req.user.userId,
      fieldId,
      body,
    );
  }

  @Delete('fields/:fieldId')
  @RequirePermission('organization', PermissionAction.MANAGE)
  deleteCustomField(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('fieldId') fieldId: string,
  ) {
    return this.configService.deleteCustomField(req.user.tenantId, req.user.userId, fieldId);
  }

  @Get('partners')
  @RequirePermission('organization', PermissionAction.VIEW)
  listPartners(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.configService.listPartners(req.user.tenantId);
  }

  @Post('partners')
  @RequirePermission('organization', PermissionAction.MANAGE)
  createPartner(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      name: string;
      companyName?: string;
      contactPerson?: string;
      country?: string;
      phone?: string;
      email?: string;
      partnerCategory?: string;
      commissionAgreement?: string;
      serviceAgreement?: string;
      notes?: string;
    },
  ) {
    return this.configService.createPartner(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }

  @Patch('partners/:id/toggle')
  @RequirePermission('organization', PermissionAction.MANAGE)
  togglePartner(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { isActive: boolean },
  ) {
    return this.configService.togglePartner(
      req.user.tenantId,
      req.user.userId,
      id,
      body.isActive,
    );
  }

  @Patch('partners/:id')
  @RequirePermission('organization', PermissionAction.MANAGE)
  updatePartner(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      companyName?: string;
      country?: string;
      phone?: string;
      partnerCategory?: string;
      commissionAgreement?: string;
    },
  ) {
    return this.configService.updatePartner(req.user.tenantId, req.user.userId, id, body);
  }

  @Delete('partners/:id')
  @RequirePermission('organization', PermissionAction.MANAGE)
  deletePartner(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.configService.deletePartner(req.user.tenantId, req.user.userId, id);
  }

  @Get('company-settings')
  getCompanySettings(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.configService.getCompanySettings(req.user.tenantId);
  }

  @Put('company-settings')
  @RequirePermission('organization', PermissionAction.MANAGE)
  updateCompanySettings(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyName?: string;
      email?: string;
      phone?: string;
      website?: string;
      address?: string;
      footerText?: string;
      termsEnabled?: boolean;
      termsText?: string;
      logoUrl?: string | null;
    },
  ) {
    return this.configService.updateCompanySettings(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }

  @Post('company-settings/logo')
  @RequirePermission('organization', PermissionAction.MANAGE)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 500 * 1024 },
    }),
  )
  uploadCompanyLogo(
    @Req() req: Request & { user: AuthenticatedUser },
    @UploadedFile()
    file?: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  ) {
    if (!file) {
      throw new BadRequestException('Logo file is required.');
    }
    return this.configService.uploadCompanyLogo(
      req.user.tenantId,
      req.user.userId,
      file,
    );
  }

  @Delete('company-settings/logo')
  @RequirePermission('organization', PermissionAction.MANAGE)
  removeCompanyLogo(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.configService.removeCompanyLogo(
      req.user.tenantId,
      req.user.userId,
    );
  }

  @Get('settings')
  @RequirePermission('system_config', PermissionAction.VIEW)
  listSystemSettings(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.configService.listSystemSettings(req.user.tenantId);
  }

  @Put('settings/:key')
  @RequirePermission('system_config', PermissionAction.MANAGE)
  upsertSystemSetting(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('key') key: string,
    @Body() body: { value: unknown },
  ) {
    return this.configService.upsertSystemSetting(
      req.user.tenantId,
      req.user.userId,
      key,
      body.value,
    );
  }

  @Get('backup/export')
  @RequirePermission('system_config', PermissionAction.MANAGE)
  exportBackup(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.configService.exportDatabaseSnapshot(
      req.user.tenantId,
      req.user.userId,
    );
  }

  @Post('backup/verify')
  @RequirePermission('system_config', PermissionAction.MANAGE)
  verifyBackup(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      format?: string;
      checksumSha256?: string;
      counts?: Record<string, number>;
      data?: Record<string, unknown[]>;
    },
  ) {
    return this.configService.verifyBackupSnapshot(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }

  // ---------------------------------------------------------------------------
  // Air Ticket Route-Based Pricing
  // ---------------------------------------------------------------------------
  @Get('air-ticket-routes')
  listAirTicketRoutes(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    return this.configService.listAirTicketRoutes(req.user.tenantId, { search, status });
  }

  @Get('air-ticket-routes/lookup')
  lookupAirTicketPrice(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('fromCountry') fromCountry: string,
    @Query('toCountry') toCountry: string,
    @Query('ticketType') ticketType?: string,
  ) {
    return this.configService.lookupAirTicketPrice(req.user.tenantId, {
      fromCountry,
      toCountry,
      ticketType,
    });
  }

  @Post('air-ticket-routes')
  @RequirePermission('organization', PermissionAction.MANAGE)
  createAirTicketRoute(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      fromCountry: string;
      toCountry: string;
      oneWayPrice: number | string;
      returnPrice: number | string;
    },
  ) {
    return this.configService.createAirTicketRoute(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }

  @Patch('air-ticket-routes/:id')
  @RequirePermission('organization', PermissionAction.MANAGE)
  updateAirTicketRoute(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      oneWayPrice?: number | string;
      returnPrice?: number | string;
      isActive?: boolean;
    },
  ) {
    return this.configService.updateAirTicketRoute(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Patch('air-ticket-routes/:id/toggle')
  @RequirePermission('organization', PermissionAction.MANAGE)
  toggleAirTicketRoute(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { isActive: boolean },
  ) {
    return this.configService.updateAirTicketRoute(
      req.user.tenantId,
      req.user.userId,
      id,
      { isActive: Boolean(body.isActive) },
    );
  }
}

@ApiTags('Admin Configuration Center')
@Controller('config-center')
export class PublicConfigCenterController {
  constructor(private readonly configService: ConfigCenterService) {}

  @Get('company-settings/public')
  getPublicCompanySettings() {
    return this.configService.getPublicCompanySettings();
  }
}
