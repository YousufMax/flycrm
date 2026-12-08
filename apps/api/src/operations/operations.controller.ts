import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PermissionAction } from '@fly-foreign/shared';
import { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { OperationsService } from './operations.service';

@ApiTags('CRM & Travel Operations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('operations')
export class OperationsController {
  constructor(
    private readonly opsService: OperationsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('relationships')
  @RequirePermission('crm', PermissionAction.VIEW)
  listRelationships(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.opsService.listRelationshipOptions(req.user.tenantId);
  }

  @Post('relationships')
  @RequirePermission('organization', PermissionAction.MANAGE)
  upsertRelationship(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() body: { name: string; isActive?: boolean; sortOrder?: number },
  ) {
    return this.opsService.upsertRelationshipOption(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }

  @Get('customers/dashboard')
  @RequirePermission('crm', PermissionAction.VIEW)
  getCustomerDashboard(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('customerType') customerType?: string,
    @Query('applicationType') applicationType?: string,
    @Query('status') status?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
  ) {
    return this.opsService.getCustomerDashboard(req.user.tenantId, {
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 15,
      search,
      customerType,
      applicationType,
      status,
      dateFrom,
      dateTo,
      sortBy,
      sortOrder,
    });
  }

  @Get('customers/barcode/:code')
  @RequirePermission('crm', PermissionAction.VIEW)
  findCustomerByBarcode(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('code') code: string,
  ) {
    return this.opsService.findCustomerByBarcode(req.user.tenantId, code);
  }

  @Get('customers')
  @RequirePermission('crm', PermissionAction.VIEW)
  listCustomers(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.prisma.customer.findMany({
      where: { tenantId: req.user.tenantId },
      include: {
        _count: { select: { serviceCases: true, applicants: true } },
        serviceCases: {
          select: {
            id: true,
            caseCode: true,
            orderCode: true,
            applicationType: true,
            category: true,
            status: true,
            sellingPrice: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 3,
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  @Get('customers/:id/photo')
  @RequirePermission('crm', PermissionAction.VIEW)
  async getCustomerPhoto(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { filePath, mimeType } = await this.opsService.getCustomerPhoto(
      req.user.tenantId,
      id,
      req.user,
    );
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.sendFile(filePath);
  }

  @Post('customers/:id/photo')
  @RequirePermission('crm', PermissionAction.EDIT)
  uploadCustomerPhoto(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { dataUrl: string },
  ) {
    return this.opsService.uploadCustomerPhoto(
      req.user.tenantId,
      req.user.userId,
      id,
      body.dataUrl,
    );
  }

  @Get('customers/:id')
  @RequirePermission('crm', PermissionAction.VIEW)
  getCustomerWorkspace(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.opsService.getCustomerWorkspace(req.user.tenantId, id);
  }

  @Patch('customers/:id')
  @RequirePermission('crm', PermissionAction.EDIT)
  updateCustomer(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      customerType?: string;
      status?: string;
      title?: string;
      firstName?: string;
      lastName?: string;
      fullName?: string;
      gender?: string;
      dateOfBirth?: string | null;
      nationality?: string;
      country?: string;
      city?: string;
      countryCode?: string;
      phone?: string;
      whatsappSameAsMobile?: boolean;
      whatsappCountryCode?: string;
      whatsappNumber?: string;
      email?: string;
      passportNumber?: string;
      emergencyContactName?: string;
      emergencyContactPerson?: string;
      emergencyCountryCode?: string;
      emergencyContactPhone?: string;
      emergencyContactRelation?: string;
      presentAddress?: string;
      permanentAddress?: string;
      internalNotes?: string;
      assignedEmployeeId?: string;
    },
  ) {
    return this.opsService.updateCustomer(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Patch('customers/:id/archive')
  @RequirePermission('crm', PermissionAction.DELETE)
  archiveCustomer(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' },
  ) {
    return this.opsService.setCustomerStatus(
      req.user.tenantId,
      req.user.userId,
      id,
      body.status ?? 'ARCHIVED',
    );
  }

  @Post('customers')
  @RequirePermission('crm', PermissionAction.CREATE)
  createCustomer(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId?: string;
      customerType?: string;
      title?: string;
      firstName?: string;
      lastName?: string;
      fullName: string;
      gender?: string;
      dateOfBirth?: string;
      nationality?: string;
      country?: string;
      city?: string;
      countryCode?: string;
      phone: string;
      whatsappSameAsMobile?: boolean;
      whatsappCountryCode?: string;
      whatsappNumber?: string;
      email?: string;
      passportNumber?: string;
      emergencyContactName?: string;
      emergencyContactPerson?: string;
      emergencyCountryCode?: string;
      emergencyContactPhone?: string;
      emergencyContactRelation?: string;
      presentAddress?: string;
      permanentAddress?: string;
      internalNotes?: string;
      forceCreate?: boolean;
      applicationMode?: 'SINGLE' | 'MULTIPLE';
      createOrder?: boolean;
      orderCategory?: string;
      orderDestination?: string;
      applicants?: Array<{
        title?: string;
        firstName?: string;
        lastName?: string;
        fullName: string;
        relationship: string;
        dateOfBirth?: string;
        gender?: string;
        nationality?: string;
        passportNumber?: string;
        passportExpiry?: string;
        countryCode?: string;
        phone?: string;
        email?: string;
      }>;
    },
  ) {
    return this.opsService.createOrFindCustomer(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }

  @Post('customers/:id/applicants')
  @RequirePermission('crm', PermissionAction.CREATE)
  addApplicant(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      title?: string;
      firstName?: string;
      lastName?: string;
      fullName: string;
      relationship: string;
      dateOfBirth?: string;
      gender?: string;
      nationality?: string;
      passportNumber?: string;
      passportExpiry?: string;
      countryCode?: string;
      phone?: string;
      email?: string;
    },
  ) {
    return this.opsService.addApplicant(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Patch('customers/:id/applicants/:applicantId')
  @RequirePermission('crm', PermissionAction.EDIT)
  updateApplicant(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Param('applicantId') applicantId: string,
    @Body()
    body: {
      title?: string;
      firstName?: string;
      lastName?: string;
      fullName?: string;
      relationship?: string;
      dateOfBirth?: string | null;
      gender?: string;
      nationality?: string;
      passportNumber?: string;
      passportExpiry?: string | null;
      countryCode?: string;
      phone?: string;
      email?: string;
    },
  ) {
    return this.opsService.updateApplicant(
      req.user.tenantId,
      req.user.userId,
      id,
      applicantId,
      body,
    );
  }

  @Delete('customers/:id/applicants/:applicantId')
  @RequirePermission('crm', PermissionAction.DELETE)
  deleteApplicant(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Param('applicantId') applicantId: string,
  ) {
    return this.opsService.deleteApplicant(
      req.user.tenantId,
      req.user.userId,
      id,
      applicantId,
    );
  }

  @Get('leads')
  @RequirePermission('crm', PermissionAction.VIEW)
  listLeads(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.prisma.lead.findMany({
      where: { tenantId: req.user.tenantId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Post('leads')
  @RequirePermission('crm', PermissionAction.CREATE)
  createLead(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId: string;
      branchId: string;
      source: string;
      fullName: string;
      phone: string;
      email?: string;
      serviceInterest: string;
    },
  ) {
    return this.prisma.lead.create({
      data: {
        tenantId: req.user.tenantId,
        ...body,
      },
    });
  }

  @Get('cases')
  @RequirePermission('travel_ops', PermissionAction.VIEW)
  listCases(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('category') category?: string,
  ) {
    return this.prisma.serviceCase.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(category ? { category } : {}),
      },
      include: {
        customer: true,
        supplier: true,
        applicants: { include: { applicant: true } },
        statusHistory: { orderBy: { createdAt: 'desc' }, take: 5 },
        passportCustody: { orderBy: { createdAt: 'desc' }, take: 2 },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Post('cases')
  @RequirePermission('travel_ops', PermissionAction.CREATE)
  createCase(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId?: string;
      branchId?: string;
      customerId: string;
      category: string;
      subCategory?: string;
      applicationType?: string;
      destination?: string;
      priority?: string;
      supplierId?: string;
      supplierCost: string;
      regularPrice?: string;
      discount?: string;
      sellingPrice: string;
      advancePayment?: string;
      currency?: string;
      assignedStaffId?: string;
      assignedAgentId?: string;
      applicantIds?: string[];
      internalNotes?: string;
      details?: Record<string, unknown>;
    },
  ) {
    return this.opsService.createServiceCase(
      req.user.tenantId,
      req.user.userId,
      body,
    );
  }

  @Patch('cases/:id/status')
  @RequirePermission('travel_ops', PermissionAction.EDIT)
  updateCaseStatus(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      newStatus: string;
      assignedEmployeeId?: string;
      description?: string;
      internalNotes?: string;
      customerVisibleNote?: string;
      nextFollowUpAt?: string;
    },
  ) {
    return this.opsService.updateCaseStatus(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Post('cases/:id/custody')
  @RequirePermission('documents', PermissionAction.CREATE)
  recordPassportCustody(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      applicantName: string;
      passportNumber?: string;
      passportReceived: boolean;
      docsReceivedInOffice: boolean;
      officeHoldsPassport: boolean;
      officeHoldsDocs: boolean;
      deliveryRequired: boolean;
      deliveryMethod?: string;
      deliveryAddress?: string;
      deliveryPhotoDataUrl?: string;
      receiverName?: string;
      receiverPhone?: string;
      internalRemarks?: string;
      markDelivered?: boolean;
    },
  ) {
    return this.opsService.upsertPassportCustody(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Get('cases/:id/custody-photo/:fileName')
  @RequirePermission('documents', PermissionAction.VIEW)
  async getCustodyPhoto(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('fileName') fileName: string,
    @Res() res: Response,
  ) {
    const filePath = await this.opsService.getCustodyPhotoFile(
      req.user.tenantId,
      fileName,
    );
    return res.sendFile(filePath);
  }

  @Get('cases/:id/documents')
  @RequirePermission('documents', PermissionAction.VIEW)
  listCaseDocuments(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.opsService.listCaseDocuments(req.user.tenantId, id);
  }

  @Post('cases/:id/documents')
  @RequirePermission('documents', PermissionAction.CREATE)
  uploadCaseDocument(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { documentType: string; fileName: string; dataUrl: string },
  ) {
    return this.opsService.uploadCaseDocument(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Get('tickets')
  @RequirePermission('support', PermissionAction.VIEW)
  listTickets(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.prisma.supportTicket.findMany({
      where: { tenantId: req.user.tenantId },
      include: { customer: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
