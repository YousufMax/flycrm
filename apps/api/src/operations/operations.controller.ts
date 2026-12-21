import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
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
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { resolveResourceScope } from '../rbac/scope.util';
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
    @Query('branchId') branchId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
  ) {
    return this.opsService.getCustomerDashboard(
      req.user.tenantId,
      {
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 15,
        search,
        customerType,
        applicationType,
        status,
        branchId,
        dateFrom,
        dateTo,
        sortBy,
        sortOrder,
      },
      req.user,
    );
  }

  @Post('customers/bulk-assign')
  @RequirePermission('crm', PermissionAction.ASSIGN)
  bulkAssignCustomers(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      customerIds: string[];
      assignedEmployeeId?: string;
      assignedBranchId?: string;
    },
  ) {
    return this.opsService.bulkAssignCustomers(
      req.user.tenantId,
      req.user.userId,
      body,
    );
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
  async listCustomers(@Req() req: Request & { user: AuthenticatedUser }) {
    const scope = resolveResourceScope(req.user, 'crm');
    let ownIds: string[] | undefined;
    if (scope.ownUserIdOnly) {
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { tenantId: req.user.tenantId, userId: scope.ownUserIdOnly },
        select: { id: true },
      });
      ownIds = [scope.ownUserIdOnly, ...(emp ? [emp.id] : [])];
    }
    return this.prisma.customer.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(scope.enforcedBranchId ? { assignedBranchId: scope.enforcedBranchId } : {}),
        ...(ownIds ? { assignedEmployeeId: { in: ownIds } } : {}),
      },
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
      take: 500,
    });
  }

  @Get('customers/:id/photo')
  @RequirePermission('crm', PermissionAction.VIEW)
  async getCustomerPhoto(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { buffer, filePath, mimeType } = await this.opsService.getCustomerPhoto(
      req.user.tenantId,
      id,
      req.user,
    );
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (buffer) {
      return res.send(buffer);
    }
    return res.sendFile(filePath!);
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
    return this.opsService.getCustomerWorkspace(req.user.tenantId, id, req.user);
  }

  @Post('customers/:id/merge')
  @RequirePermission('crm', PermissionAction.MANAGE)
  mergeDuplicateCustomers(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { sourceDuplicateCustomerId: string; reason?: string },
  ) {
    return this.opsService.mergeDuplicateCustomers(
      req.user.tenantId,
      req.user.userId,
      id,
      body.sourceDuplicateCustomerId,
      body.reason,
    );
  }

  @Post('customers/:id/communications')
  @RequirePermission('crm', PermissionAction.EDIT)
  addCustomerCommunication(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { channel: string; summary: string },
  ) {
    return this.opsService.addCommunicationLog(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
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
      assignedEmployeeId?: string;
      forceCreate?: boolean;
      applicationMode?: 'SINGLE' | 'MULTIPLE';
      createOrder?: boolean;
      orderCategory?: string;
      orderDestination?: string;
      regularPrice?: string;
      discount?: string;
      sellingPrice?: string;
      advancePayment?: string;
      supplierCost?: string;
      commissionType?: 'NONE' | 'FIXED' | 'PERCENT_SELLING' | 'PERCENT_MARGIN';
      commissionValue?: string;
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
  async listLeads(@Req() req: Request & { user: AuthenticatedUser }) {
    const scope = resolveResourceScope(req.user, 'crm');
    let ownIds: string[] | undefined;
    if (scope.ownUserIdOnly) {
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { tenantId: req.user.tenantId, userId: scope.ownUserIdOnly },
        select: { id: true },
      });
      ownIds = [scope.ownUserIdOnly, ...(emp ? [emp.id] : [])];
    }
    return this.prisma.lead.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
        ...(ownIds ? { assignedToId: { in: ownIds } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Post('leads')
  @RequirePermission('crm', PermissionAction.CREATE)
  async createLead(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId?: string;
      branchId?: string;
      source: string;
      fullName: string;
      phone: string;
      email?: string;
      serviceInterest: string;
      stage?: string;
      followUpAt?: string;
      lostReason?: string;
    },
  ) {
    let companyId = body.companyId;
    let branchId = body.branchId;
    if (!companyId || !branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: { tenantId: req.user.tenantId, deletedAt: null },
        orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
      });
      if (!branch) throw new Error('No branch found for tenant');
      companyId = companyId ?? branch.companyId;
      branchId = branchId ?? branch.id;
    }
    return this.prisma.lead.create({
      data: {
        tenantId: req.user.tenantId,
        companyId,
        branchId,
        source: body.source || 'WALK_IN',
        fullName: body.fullName.trim(),
        phone: body.phone.trim(),
        email: body.email?.trim() || undefined,
        serviceInterest: body.serviceInterest || 'TOURIST_VISA',
        stage: body.stage || 'NEW',
        followUpAt: body.followUpAt ? new Date(body.followUpAt) : undefined,
        lostReason: body.lostReason?.trim() || undefined,
      },
    });
  }

  @Patch('leads/:id')
  @RequirePermission('crm', PermissionAction.EDIT)
  async updateLead(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      stage?: string;
      source?: string;
      serviceInterest?: string;
      followUpAt?: string | null;
      lostReason?: string | null;
      customerId?: string;
    },
  ) {
    const existing = await this.prisma.lead.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!existing) throw new Error('Lead not found');
    return this.prisma.lead.update({
      where: { id: existing.id },
      data: {
        ...(body.stage ? { stage: body.stage } : {}),
        ...(body.source ? { source: body.source } : {}),
        ...(body.serviceInterest ? { serviceInterest: body.serviceInterest } : {}),
        ...(body.followUpAt !== undefined
          ? { followUpAt: body.followUpAt ? new Date(body.followUpAt) : null }
          : {}),
        ...(body.lostReason !== undefined ? { lostReason: body.lostReason } : {}),
        ...(body.customerId ? { customerId: body.customerId } : {}),
      },
    });
  }

  @Delete('leads/:id')
  @RequirePermission('crm', PermissionAction.DELETE)
  async deleteLead(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    const isSuperAdmin =
      Boolean(req.user.isOwnership) ||
      req.user.category === 'SUPER_ADMIN' ||
      Boolean(req.user.roleCodes?.includes('SUPER_ADMIN'));
    if (!isSuperAdmin) {
      throw new ForbiddenException('Only Super Admin can delete leads.');
    }
    const existing = await this.prisma.lead.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!existing) {
      return { ok: true, id };
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.lead.delete({ where: { id: existing.id } });
      await tx.auditLog.create({
        data: {
          tenantId: req.user.tenantId,
          actorId: req.user.userId,
          action: 'LEAD_DELETED',
          entityType: 'Lead',
          entityId: existing.id,
          beforeJson: {
            fullName: existing.fullName,
            phone: existing.phone,
            stage: existing.stage,
            source: existing.source,
          },
        },
      });
    });
    return { ok: true, id };
  }

  @Get('cases')
  @RequirePermission('travel_ops', PermissionAction.VIEW)
  async listCases(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('category') category?: string,
    @Query('branchId') branchId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const cleanBranch = branchId && branchId !== 'ALL' ? branchId : undefined;
    const scope = resolveResourceScope(req.user, 'travel_ops', cleanBranch);
    let ownIds: string[] | undefined;
    if (scope.ownUserIdOnly) {
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { tenantId: req.user.tenantId, userId: scope.ownUserIdOnly },
        select: { id: true },
      });
      ownIds = [scope.ownUserIdOnly, ...(emp ? [emp.id] : [])];
    }
    const [cases, branches] = await Promise.all([
      this.prisma.serviceCase.findMany({
        where: {
          tenantId: req.user.tenantId,
          ...(category ? { category } : {}),
          ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
          ...(ownIds ? { assignedStaffId: { in: ownIds } } : {}),
          ...(dateFrom || dateTo
            ? {
                createdAt: {
                  ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
                  ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
                },
              }
            : {}),
        },
        include: {
          customer: true,
          supplier: true,
          applicants: { include: { applicant: true } },
          statusHistory: { orderBy: { createdAt: 'desc' }, take: 5 },
          passportCustody: { orderBy: { createdAt: 'desc' }, take: 2 },
          invoices: {
            where: { isCancelled: false },
            select: {
              id: true,
              invoiceNumber: true,
              invoiceType: true,
              totalAmount: true,
              paidAmount: true,
              status: true,
            },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      this.prisma.branch.findMany({
        where: { tenantId: req.user.tenantId },
        select: { id: true, name: true, code: true, city: true, address: true },
      }),
    ]);

    const brMap = new Map(branches.map((b) => [b.id, b]));
    return cases.map((sc) => {
      const br = brMap.get(sc.branchId);
      return {
        ...sc,
        branchName: br?.name ?? null,
        branchCode: br?.code ?? null,
        branchAddress: br?.address ?? null,
        passportCustody: (sc.passportCustody ?? []).map((pc) => ({
          ...pc,
          receivedPhotoUrl: this.opsService.findReceivedPhotoUrl(
            req.user.tenantId,
            sc.id,
            pc.barcodeCode,
          ),
        })),
      };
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
      assignedEmployeeId?: string;
      assignedAgentId?: string;
      commissionType?: 'NONE' | 'FIXED' | 'PERCENT_SELLING' | 'PERCENT_MARGIN';
      commissionValue?: string;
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

  @Patch('cases/:id/pricing')
  @RequirePermission('travel_ops', PermissionAction.EDIT)
  updateCasePricing(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      regularPrice?: string;
      discount?: string;
      sellingPrice: string;
      advancePayment?: string;
      supplierCost?: string;
      assignedEmployeeId?: string;
      commissionType?: 'NONE' | 'FIXED' | 'PERCENT_SELLING' | 'PERCENT_MARGIN';
      commissionValue?: string;
    },
  ) {
    return this.opsService.updateCasePricing(
      req.user.tenantId,
      req.user.userId,
      id,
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
      receivedPhotoDataUrl?: string;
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
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    return res.sendFile(filePath);
  }

  @Patch('cases/:id/deadline')
  @RequirePermission('crm', PermissionAction.EDIT)
  async setCaseDeadline(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { expectedCompletionDate?: string | null },
  ) {
    const existing = await this.prisma.serviceCase.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!existing) {
      return { ok: false, message: 'Service case not found' };
    }
    const nextDate = body.expectedCompletionDate
      ? new Date(body.expectedCompletionDate)
      : null;
    const updated = await this.prisma.serviceCase.update({
      where: { id: existing.id },
      data: { expectedCompletionAt: nextDate },
      select: { id: true, caseCode: true, expectedCompletionAt: true },
    });
    return { ok: true, ...updated };
  }

  @Patch('cases/:id')
  @RequirePermission('travel_ops', PermissionAction.EDIT)
  async updateCase(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      category?: string;
      subCategory?: string | null;
      destination?: string | null;
      priority?: string;
      assignedStaffId?: string | null;
      branchId?: string;
      regularPrice?: string | number;
      discount?: string | number;
      sellingPrice?: string | number;
      internalNotes?: string | null;
      customFields?: Record<string, unknown>;
    },
  ) {
    const existing = await this.prisma.serviceCase.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Application case not found');
    }

    const regular =
      body.regularPrice !== undefined
        ? new Prisma.Decimal(body.regularPrice)
        : existing.regularPrice;
    const disc =
      body.discount !== undefined
        ? new Prisma.Decimal(body.discount)
        : existing.discount;
    const selling =
      body.sellingPrice !== undefined
        ? new Prisma.Decimal(body.sellingPrice)
        : regular.sub(disc);
    const existingDetails =
      existing.details && typeof existing.details === 'object' && !Array.isArray(existing.details)
        ? (existing.details as Record<string, unknown>)
        : {};
    const nextDetails = body.customFields
      ? { ...existingDetails, customFields: body.customFields }
      : existing.details;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.serviceCase.update({
        where: { id: existing.id },
        data: {
          category: body.category ?? existing.category,
          subCategory:
            body.subCategory !== undefined ? body.subCategory : existing.subCategory,
          destination:
            body.destination !== undefined ? body.destination : existing.destination,
          priority: body.priority ?? existing.priority,
          assignedStaffId:
            body.assignedStaffId !== undefined
              ? body.assignedStaffId
              : existing.assignedStaffId,
          branchId: body.branchId ?? existing.branchId,
          regularPrice: regular,
          discount: disc,
          sellingPrice: selling,
          profitAmount: selling.sub(existing.supplierCost),
          internalNotes:
            body.internalNotes !== undefined
              ? body.internalNotes
              : existing.internalNotes,
          details: (nextDetails ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        },
      });

      // Keep linked invoices in the same branch when a ServiceCase moves branch.
      if (body.branchId !== undefined && body.branchId !== existing.branchId) {
        await tx.invoice.updateMany({
          where: {
            serviceCaseId: existing.id,
            tenantId: req.user.tenantId,
            isCancelled: false,
          },
          data: { branchId: body.branchId },
        });
      }

      // Sync linked primary/MAIN invoice(s) whenever pricing changes so Overview, Dues & Finance always match
      if (
        body.regularPrice !== undefined ||
        body.discount !== undefined ||
        body.sellingPrice !== undefined
      ) {
        const linkedInvoices = await tx.invoice.findMany({
          where: {
            serviceCaseId: existing.id,
            tenantId: req.user.tenantId,
            isCancelled: false,
          },
          orderBy: { createdAt: 'asc' },
        });
        const targetInv =
          linkedInvoices.find((i) => i.invoiceType === 'MAIN' && i.status !== 'REFUNDED') ??
          (linkedInvoices.length === 1 && linkedInvoices[0].status !== 'REFUNDED'
            ? linkedInvoices[0]
            : null);
        if (targetInv) {
          const paid = targetInv.paidAmount;
          const totalWithTax = selling.add(targetInv.taxAmount);
          const nextInvStatus =
            paid.gte(totalWithTax) && totalWithTax.gt(0)
              ? 'PAID'
              : paid.gt(0)
                ? 'PARTIALLY_PAID'
                : 'ISSUED';
          await tx.invoice.update({
            where: { id: targetInv.id },
            data: {
              subtotal: regular,
              discount: disc,
              totalAmount: totalWithTax,
              status: nextInvStatus,
            },
          });
        }
      }
      await tx.auditLog.create({
        data: {
          tenantId: req.user.tenantId,
          actorId: req.user.userId,
          action: 'CASE_UPDATED',
          entityType: 'ServiceCase',
          entityId: existing.id,
          beforeJson: {
            category: existing.category,
            destination: existing.destination,
            sellingPrice: existing.sellingPrice.toString(),
          },
          afterJson: {
            category: updated.category,
            destination: updated.destination,
            sellingPrice: updated.sellingPrice.toString(),
          },
        },
      });
      return updated;
    });
  }

  @Patch('applicants/:id')
  @RequirePermission('crm', PermissionAction.EDIT)
  async updateApplicantById(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body()
    body: {
      title?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      fullName?: string;
      relationship?: string;
      passportNumber?: string | null;
      passportExpiry?: string | null;
      dateOfBirth?: string | null;
      gender?: string | null;
      nationality?: string | null;
      countryCode?: string | null;
      phone?: string | null;
      email?: string | null;
    },
  ) {
    const existing = await this.prisma.applicant.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Applicant not found');
    }

    const nextFirst =
      body.firstName !== undefined ? body.firstName : existing.firstName;
    const nextLast =
      body.lastName !== undefined ? body.lastName : existing.lastName;
    const nextFull =
      body.fullName?.trim() ||
      [nextFirst, nextLast].filter(Boolean).join(' ').trim() ||
      existing.fullName;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.applicant.update({
        where: { id: existing.id },
        data: {
          title: body.title !== undefined ? body.title : existing.title,
          firstName: nextFirst,
          lastName: nextLast,
          fullName: nextFull,
          relationship: body.relationship ?? existing.relationship,
          passportNumber:
            body.passportNumber !== undefined
              ? body.passportNumber
              : existing.passportNumber,
          passportExpiry:
            body.passportExpiry !== undefined
              ? body.passportExpiry
                ? new Date(body.passportExpiry)
                : null
              : existing.passportExpiry,
          dateOfBirth:
            body.dateOfBirth !== undefined
              ? body.dateOfBirth
                ? new Date(body.dateOfBirth)
                : null
              : existing.dateOfBirth,
          gender: body.gender !== undefined ? body.gender : existing.gender,
          nationality:
            body.nationality !== undefined ? body.nationality : existing.nationality,
          countryCode:
            body.countryCode !== undefined ? body.countryCode : existing.countryCode,
          phone: body.phone !== undefined ? body.phone : existing.phone,
          email: body.email !== undefined ? body.email : existing.email,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: req.user.tenantId,
          actorId: req.user.userId,
          action: 'APPLICANT_UPDATED',
          entityType: 'Applicant',
          entityId: existing.id,
          beforeJson: {
            fullName: existing.fullName,
            relationship: existing.relationship,
            passportNumber: existing.passportNumber,
          },
          afterJson: {
            fullName: updated.fullName,
            relationship: updated.relationship,
            passportNumber: updated.passportNumber,
          },
        },
      });
      return updated;
    });
  }

  @Delete('cases/:id')
  @RequirePermission('travel_ops', PermissionAction.DELETE)
  deleteCase(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.opsService.deleteCase(req.user.tenantId, req.user.userId, id);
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
    @Body()
    body: {
      documentType: string;
      fileName: string;
      dataUrl: string;
      applicantId?: string;
      changeReason?: string;
      expiresAt?: string;
      maxSizeMb?: number;
    },
  ) {
    return this.opsService.uploadCaseDocument(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Get('cases/:id/tasks')
  @RequirePermission('travel_ops', PermissionAction.VIEW)
  listCaseTasks(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.opsService.listCaseTasks(req.user.tenantId, id);
  }

  @Post('cases/:id/tasks')
  @RequirePermission('travel_ops', PermissionAction.EDIT)
  createCaseTask(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { title: string; assignedEmployeeId?: string; dueDate?: string },
  ) {
    return this.opsService.createCaseTask(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Patch('cases/:id/tasks/:taskId')
  @RequirePermission('travel_ops', PermissionAction.EDIT)
  toggleCaseTask(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Param('taskId') taskId: string,
  ) {
    return this.opsService.toggleCaseTask(req.user.tenantId, id, taskId);
  }

  @Delete('cases/:id/documents/:docId')
  @RequirePermission('documents', PermissionAction.DELETE)
  deleteCaseDocument(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Param('docId') docId: string,
  ) {
    return this.opsService.deleteCaseDocument(
      req.user.tenantId,
      req.user.userId,
      id,
      docId,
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

@ApiTags('Public Client Application Tracker')
@Controller('operations/public-track')
export class PublicOperationsTrackController {
  constructor(private readonly opsService: OperationsService) {}

  @Get()
  track(@Query('code') code: string, @Query('phone') phone?: string) {
    return this.opsService.publicTrackCase(code, phone);
  }
}
