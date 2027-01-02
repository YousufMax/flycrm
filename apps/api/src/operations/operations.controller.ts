import {
  BadRequestException,
  Body,
  ConflictException,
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
import { Throttle } from '@nestjs/throttler';
import { PermissionAction } from '@fly-foreign/shared';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Request, Response } from 'express';
import { DOCUMENTS_UPLOAD_ROOT } from '../documents/documents.service';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { getBranchContactMap } from '../organization/branch-contact.util';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import {
  resolveResourceScope,
  validateBinaryFileSignature,
} from '../rbac/scope.util';
import { RecordPassportCustodyDto } from './dto/record-passport-custody.dto';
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

  private async resolveOwnIds(tenantId: string, userId: string): Promise<string[]> {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { tenantId, userId },
      select: { id: true },
    });
    return Array.from(new Set([userId, ...(emp ? [emp.id] : [])]));
  }

  private async assertLeadScope(
    user: AuthenticatedUser,
    lead: { branchId: string; assignedToId?: string | null },
  ) {
    const scope = resolveResourceScope(user, 'crm');
    if (scope.enforcedBranchId && lead.branchId !== scope.enforcedBranchId) {
      throw new ForbiddenException('Access denied: this lead belongs to a different branch.');
    }
    if (scope.ownUserIdOnly) {
      const ownIds = await this.resolveOwnIds(user.tenantId, scope.ownUserIdOnly);
      if (!lead.assignedToId || !ownIds.includes(lead.assignedToId)) {
        throw new ForbiddenException('Access denied: you are not assigned to this lead.');
      }
    }
  }

  private async assertCaseScope(
    user: AuthenticatedUser,
    serviceCase: {
      branchId: string;
      assignedStaffId?: string | null;
      assignedAgentId?: string | null;
    },
    resource: 'travel_ops' | 'crm' = 'travel_ops',
  ) {
    const scope = resolveResourceScope(user, resource);
    if (
      scope.enforcedBranchId &&
      serviceCase.branchId &&
      serviceCase.branchId !== scope.enforcedBranchId
    ) {
      throw new ForbiddenException(
        'Access denied: this application belongs to a different branch.',
      );
    }
    if (scope.ownUserIdOnly) {
      const ownIds = await this.resolveOwnIds(user.tenantId, scope.ownUserIdOnly);
      const isAssigned =
        (serviceCase.assignedStaffId && ownIds.includes(serviceCase.assignedStaffId)) ||
        (serviceCase.assignedAgentId && ownIds.includes(serviceCase.assignedAgentId));
      if (!isAssigned) {
        throw new ForbiddenException(
          'Access denied: you are not assigned to this application.',
        );
      }
    }
  }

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
      req.user,
    );
  }

  @Get('customers/barcode/:code')
  @RequirePermission('crm', PermissionAction.VIEW)
  findCustomerByBarcode(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('code') code: string,
  ) {
    return this.opsService.findCustomerByBarcode(req.user.tenantId, code, req.user);
  }

  @Get('customers')
  @RequirePermission('crm', PermissionAction.VIEW)
  async listCustomers(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('branchId') branchId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const scope = resolveResourceScope(req.user, 'crm', branchId);
    const ownIds = scope.ownUserIdOnly
      ? await this.resolveOwnIds(req.user.tenantId, scope.ownUserIdOnly)
      : undefined;
    const andClauses: Prisma.CustomerWhereInput[] = [];
    if (scope.enforcedBranchId) {
      andClauses.push({
        OR: [
          { assignedBranchId: scope.enforcedBranchId },
          { serviceCases: { some: { branchId: scope.enforcedBranchId } } },
        ],
      });
    }
    if (dateFrom || dateTo) {
      andClauses.push({
        createdAt: {
          ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
          ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
        },
      });
    }
    if (ownIds) {
      andClauses.push({
        OR: [
          { assignedEmployeeId: { in: ownIds } },
          {
            serviceCases: {
              some: {
                OR: [
                  { assignedStaffId: { in: ownIds } },
                  { assignedAgentId: { in: ownIds } },
                ],
              },
            },
          },
        ],
      });
    }
    return this.prisma.customer.findMany({
      where: {
        tenantId: req.user.tenantId,
        status: { not: 'MERGED_ARCHIVED' },
        ...(andClauses.length > 0 ? { AND: andClauses } : {}),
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
      req.user,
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
      req.user,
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
      req.user,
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
      profession?: string;
      country?: string;
      city?: string;
      districtState?: string;
      postalZipCode?: string;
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
      assignedBranchId?: string | null;
      assignedEmployeeId?: string | null;
    },
  ) {
    return this.opsService.updateCustomer(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
      req.user,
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
      req.user,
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
      profession?: string;
      country?: string;
      city?: string;
      districtState?: string;
      postalZipCode?: string;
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
      assignedBranchId?: string;
      assignedEmployeeId?: string;
      forceCreate?: boolean;
      applicationMode?: 'SINGLE' | 'MULTIPLE';
      createOrder?: boolean;
      orderCategory?: string;
      paymentCategory?: string;
      orderDestination?: string;
      regularPrice?: string;
      discount?: string;
      sellingPrice?: string;
      advancePayment?: string;
      supplierCost?: string;
      commissionType?: 'NONE' | 'FIXED' | 'PERCENT_SELLING' | 'PERCENT_MARGIN';
      commissionValue?: string;
      showBdt?: boolean;
      showAdditionalCurrency?: boolean;
      additionalCurrencyCode?: string | null;
      additionalCurrencyAmount?: string | number | null;
      airTicket?: {
        fromCountry: string;
        toCountry: string;
        ticketType: 'ONE_WAY' | 'RETURN';
        departureDate?: string;
        returnDate?: string;
        flightInfo?: string;
      };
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
      req.user,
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
      req.user,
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
      req.user,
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
      req.user,
    );
  }

  @Get('leads')
  @RequirePermission('crm', PermissionAction.VIEW)
  async listLeads(@Req() req: Request & { user: AuthenticatedUser }) {
    const scope = resolveResourceScope(req.user, 'crm');
    const ownIds = scope.ownUserIdOnly
      ? await this.resolveOwnIds(req.user.tenantId, scope.ownUserIdOnly)
      : undefined;

    const leads = await this.prisma.lead.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
        ...(ownIds ? { assignedToId: { in: ownIds } } : {}),
      },
      include: {
        customer: {
          select: {
            id: true,
            customerCode: true,
            fullName: true,
            photoUrl: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    const leadIds = leads.map((l) => l.id);
    const branchIds = Array.from(new Set(leads.map((l) => l.branchId).filter(Boolean)));
    const assignedIds = Array.from(
      new Set(leads.map((l) => l.assignedToId).filter((x): x is string => Boolean(x))),
    );
    const converterIds = Array.from(
      new Set(leads.map((l) => l.convertedById).filter((x): x is string => Boolean(x))),
    );
    const lookupUserOrEmpIds = Array.from(new Set([...assignedIds, ...converterIds]));

    const [leadDocs, branches, users, empProfiles] = await Promise.all([
      leadIds.length > 0
        ? this.prisma.documentRecord.findMany({
            where: {
              tenantId: req.user.tenantId,
              ownerType: 'LEAD',
              ownerId: { in: leadIds },
              isTrashed: false,
              isCurrentVersion: true,
            },
            select: {
              id: true,
              ownerId: true,
              documentType: true,
              fileName: true,
              mimeType: true,
              fileSizeBytes: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      branchIds.length > 0
        ? this.prisma.branch.findMany({
            where: { tenantId: req.user.tenantId, id: { in: branchIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      lookupUserOrEmpIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: lookupUserOrEmpIds } },
            select: { id: true, username: true, email: true },
          })
        : Promise.resolve([]),
      lookupUserOrEmpIds.length > 0
        ? this.prisma.employeeProfile.findMany({
            where: {
              tenantId: req.user.tenantId,
              OR: [
                { id: { in: lookupUserOrEmpIds } },
                { userId: { in: lookupUserOrEmpIds } },
              ],
            },
            select: { id: true, userId: true, fullName: true },
          })
        : Promise.resolve([]),
    ]);

    const nameMap = new Map<string, string>();
    for (const u of users) {
      nameMap.set(u.id, u.username || u.email);
    }
    for (const ep of empProfiles) {
      nameMap.set(ep.id, ep.fullName);
      if (ep.userId) nameMap.set(ep.userId, ep.fullName);
    }
    const branchMap = new Map(branches.map((b) => [b.id, b]));

    const docMap = new Map<string, typeof leadDocs>();
    for (const d of leadDocs) {
      const arr = docMap.get(d.ownerId) ?? [];
      arr.push(d);
      docMap.set(d.ownerId, arr);
    }

    return leads.map((l) => {
      const br = branchMap.get(l.branchId);
      return {
        ...l,
        branchName: br?.name ?? null,
        branchCode: br?.code ?? null,
        assignedToName: l.assignedToId ? nameMap.get(l.assignedToId) ?? null : null,
        convertedByName: l.convertedById ? nameMap.get(l.convertedById) ?? null : null,
        documents: docMap.get(l.id) ?? [],
      };
    });
  }

  @Get('leads/:id')
  @RequirePermission('crm', PermissionAction.VIEW)
  async getLeadById(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, tenantId: req.user.tenantId },
      include: {
        customer: {
          select: { id: true, customerCode: true, fullName: true, photoUrl: true },
        },
      },
    });
    if (!lead) throw new NotFoundException('Lead not found');
    await this.assertLeadScope(req.user, lead);
    const docs = await this.prisma.documentRecord.findMany({
      where: {
        tenantId: req.user.tenantId,
        ownerType: 'LEAD',
        ownerId: lead.id,
        isTrashed: false,
        isCurrentVersion: true,
      },
      select: {
        id: true,
        documentType: true,
        fileName: true,
        mimeType: true,
        fileSizeBytes: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return { ...lead, documents: docs };
  }

  @Post('leads/:id/photo')
  @RequirePermission('crm', PermissionAction.CREATE)
  async uploadLeadPhoto(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { dataUrl: string },
  ) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!lead) throw new NotFoundException('Lead not found');
    await this.assertLeadScope(req.user, lead);
    const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i.exec(
      String(body.dataUrl || '').trim(),
    );
    if (!match) {
      throw new BadRequestException('Invalid image format. Use PNG, JPG, or WEBP.');
    }
    const claimedMime =
      match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 4 * 1024 * 1024) {
      throw new BadRequestException('Lead photo must be smaller than 4 MB.');
    }
    const { detectedMime } = validateBinaryFileSignature(
      buffer,
      'lead-photo.jpg',
      claimedMime,
      'JPG,JPEG,PNG,WEBP',
    );
    const mimeType = detectedMime;
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const dir = path.join(process.cwd(), 'uploads', 'lead-photos');
    fs.mkdirSync(dir, { recursive: true });
    const fileName = `lead_${lead.id}_${Date.now()}.${ext}`;
    const fullPath = path.join(dir, fileName);
    fs.writeFileSync(fullPath, buffer);
    if (lead.photoStorageKey) {
      const oldPath = path.join(dir, path.basename(lead.photoStorageKey));
      if (fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup error
        }
      }
    }
    const photoUrl = `/api/v1/operations/leads/${lead.id}/photo`;
    await this.prisma.lead.update({
      where: { id: lead.id },
      data: {
        photoUrl,
        photoStorageKey: fileName,
        photoMimeType: mimeType,
        photoUpdatedAt: new Date(),
      },
    });
    return { ok: true, photoUrl };
  }

  @Get('leads/:id/photo')
  @RequirePermission('crm', PermissionAction.VIEW)
  async getLeadPhoto(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { branchId: true, assignedToId: true, photoStorageKey: true, photoMimeType: true },
    });
    if (!lead?.photoStorageKey) {
      throw new NotFoundException('Lead photo not found');
    }
    await this.assertLeadScope(req.user, lead);
    const safeName = path.basename(lead.photoStorageKey);
    const filePath = path.join(process.cwd(), 'uploads', 'lead-photos', safeName);
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Lead photo file missing');
    }
    res.setHeader('Content-Type', lead.photoMimeType || 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    return res.sendFile(filePath);
  }

  @Post('leads/:id/documents')
  @RequirePermission('crm', PermissionAction.CREATE)
  async uploadLeadDocument(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { documentName: string; fileName: string; dataUrl: string },
  ) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!lead) throw new NotFoundException('Lead not found');
    await this.assertLeadScope(req.user, lead);
    const docName = String(body.documentName || '').trim();
    if (!docName) {
      throw new BadRequestException('Document name is required.');
    }
    const match = /^data:([^;]+);base64,(.+)$/.exec(String(body.dataUrl || '').trim());
    if (!match) {
      throw new BadRequestException('Invalid file data.');
    }
    const claimedMime = match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 5 * 1024 * 1024) {
      throw new BadRequestException('File size must be under 5 MB.');
    }
    const safeFile = String(body.fileName || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
    // Enforce binary magic-byte validation to block HTML/SVG/JS Stored XSS uploads
    const { detectedMime } = validateBinaryFileSignature(
      buffer,
      safeFile,
      claimedMime,
      'PDF,JPG,JPEG,PNG,WEBP',
    );
    fs.mkdirSync(DOCUMENTS_UPLOAD_ROOT, { recursive: true });
    const storageKey = `${Date.now()}_${randomBytes(3).toString('hex')}_${safeFile}`;
    fs.writeFileSync(path.join(DOCUMENTS_UPLOAD_ROOT, storageKey), buffer);

    return this.prisma.documentRecord.create({
      data: {
        tenantId: req.user.tenantId,
        companyId: lead.companyId,
        ownerType: 'LEAD',
        ownerId: lead.id,
        documentType: docName.slice(0, 180),
        fileName: safeFile.slice(0, 240),
        mimeType: detectedMime,
        fileSizeBytes: buffer.length,
        storageKey,
        uploadedById: req.user.userId,
      },
      select: {
        id: true,
        documentType: true,
        fileName: true,
        mimeType: true,
        fileSizeBytes: true,
        createdAt: true,
      },
    });
  }

  @Get('leads/:id/documents/:docId/file')
  @RequirePermission('crm', PermissionAction.VIEW)
  async getLeadDocumentFile(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Res() res: Response,
  ) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { id: true, branchId: true, assignedToId: true },
    });
    if (!lead) {
      throw new NotFoundException('Lead not found');
    }
    await this.assertLeadScope(req.user, lead);
    const doc = await this.prisma.documentRecord.findFirst({
      where: {
        id: docId,
        tenantId: req.user.tenantId,
        ownerType: 'LEAD',
        ownerId: id,
        isTrashed: false,
      },
      select: { fileName: true, mimeType: true, storageKey: true },
    });
    if (!doc) {
      throw new NotFoundException('Lead document not found');
    }
    const safeKey = path.basename(doc.storageKey);
    const fullPath = path.join(DOCUMENTS_UPLOAD_ROOT, safeKey);
    if (!fs.existsSync(fullPath)) {
      throw new NotFoundException('Document file missing on disk');
    }
    const safeInlineMimes = new Set([
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
    ]);
    const cleanMime = (doc.mimeType || '').toLowerCase();
    const disposition = safeInlineMimes.has(cleanMime) ? 'inline' : 'attachment';
    res.setHeader(
      'Content-Type',
      safeInlineMimes.has(cleanMime) ? cleanMime : 'application/octet-stream',
    );
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${doc.fileName.replace(/["\r\n]/g, '')}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    return res.sendFile(fullPath);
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
      whatsappNumber?: string;
      email?: string;
      profession?: string;
      nationality?: string;
      serviceInterest: string;
      stage?: string;
      followUpAt?: string;
      lostReason?: string;
    },
  ) {
    const cleanName = String(body.fullName ?? '').trim();
    const rawPhone = String(body.phone ?? '').trim();
    const cleanPhone = rawPhone.replace(/\D/g, '') || rawPhone;
    if (!cleanName) {
      throw new BadRequestException('Lead full name is required.');
    }
    if (!cleanPhone) {
      throw new BadRequestException('Lead phone number is required.');
    }
    let parsedFollowUp: Date | undefined;
    if (body.followUpAt && String(body.followUpAt).trim()) {
      const dt = new Date(body.followUpAt);
      if (Number.isNaN(dt.getTime())) {
        throw new BadRequestException('Invalid follow-up date.');
      }
      parsedFollowUp = dt;
    }

    const scope = resolveResourceScope(req.user, 'crm', body.branchId);
    const ownEmp = await this.prisma.employeeProfile.findFirst({
      where: { tenantId: req.user.tenantId, userId: req.user.userId },
      select: { id: true, companyId: true, branchId: true },
    });

    let companyId = body.companyId ?? ownEmp?.companyId;
    let branchId = scope.enforcedBranchId ?? body.branchId ?? ownEmp?.branchId;
    if (branchId) {
      const validBr = await this.prisma.branch.findFirst({
        where: { id: branchId, tenantId: req.user.tenantId, deletedAt: null },
        select: { id: true, companyId: true },
      });
      if (!validBr) {
        if (body.branchId && !scope.enforcedBranchId) {
          throw new BadRequestException('Selected branch does not exist or is archived.');
        }
        branchId = undefined;
      } else {
        companyId = companyId ?? validBr.companyId;
      }
    }
    if (!companyId || !branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: { tenantId: req.user.tenantId, deletedAt: null },
        orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
      });
      if (!branch) throw new NotFoundException('No branch found for tenant');
      companyId = companyId ?? branch.companyId;
      branchId = branchId ?? branch.id;
    }

    const cleanWhatsapp = body.whatsappNumber
      ? String(body.whatsappNumber).replace(/\D/g, '') || undefined
      : undefined;
    return this.prisma.lead.create({
      data: {
        tenantId: req.user.tenantId,
        companyId,
        branchId,
        assignedToId: ownEmp?.id ?? null,
        source: (body.source || 'Walk-In').trim(),
        fullName: cleanName,
        phone: cleanPhone,
        whatsappNumber: cleanWhatsapp,
        email: body.email?.trim() || undefined,
        profession:
          body.profession?.trim() && body.profession.trim() !== '__CUSTOM__'
            ? body.profession.trim()
            : undefined,
        nationality: body.nationality?.trim() || undefined,
        serviceInterest: (body.serviceInterest || 'Tourist Visa').trim(),
        stage: (body.stage || 'NEW').trim().toUpperCase(),
        followUpAt: parsedFollowUp,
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
      fullName?: string;
      phone?: string;
      email?: string | null;
      branchId?: string;
      assignedToId?: string | null;
      stage?: string;
      source?: string;
      serviceInterest?: string;
      whatsappNumber?: string | null;
      profession?: string | null;
      nationality?: string | null;
      followUpAt?: string | null;
      lostReason?: string | null;
      customerId?: string;
    },
  ) {
    const existing = await this.prisma.lead.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!existing) throw new NotFoundException('Lead not found');
    await this.assertLeadScope(req.user, existing);

    if (body.fullName !== undefined && !String(body.fullName).trim()) {
      throw new BadRequestException('Lead full name cannot be empty.');
    }
    if (body.phone !== undefined) {
      const cleaned = String(body.phone).replace(/\D/g, '') || String(body.phone).trim();
      if (!cleaned) {
        throw new BadRequestException('Lead phone number cannot be empty.');
      }
    }

    let parsedFollowUp: Date | null | undefined = undefined;
    if (body.followUpAt !== undefined) {
      if (!body.followUpAt || !String(body.followUpAt).trim()) {
        parsedFollowUp = null;
      } else {
        const dt = new Date(body.followUpAt);
        if (Number.isNaN(dt.getTime())) {
          throw new BadRequestException('Invalid follow-up date.');
        }
        parsedFollowUp = dt;
      }
    }

    let nextBranchId: string | undefined;
    if (body.branchId !== undefined && body.branchId) {
      const scope = resolveResourceScope(req.user, 'crm', body.branchId);
      const validBr = await this.prisma.branch.findFirst({
        where: {
          id: scope.enforcedBranchId ?? body.branchId,
          tenantId: req.user.tenantId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!validBr) {
        throw new BadRequestException('Selected branch does not exist or is archived.');
      }
      nextBranchId = validBr.id;
    }

    let nextAssignedToId: string | null | undefined = undefined;
    if (body.assignedToId !== undefined) {
      if (!body.assignedToId) {
        nextAssignedToId = null;
      } else {
        const emp = await this.prisma.employeeProfile.findFirst({
          where: {
            tenantId: req.user.tenantId,
            OR: [{ id: body.assignedToId }, { userId: body.assignedToId }],
          },
          select: { id: true },
        });
        if (!emp) {
          throw new BadRequestException('Selected assigned employee was not found.');
        }
        nextAssignedToId = emp.id;
      }
    }

    // Prevent reverting a converted lead away from WON
    const normalizedStage = body.stage ? body.stage.trim().toUpperCase() : undefined;
    if (
      existing.customerId &&
      normalizedStage &&
      normalizedStage !== 'WON' &&
      !body.customerId
    ) {
      throw new BadRequestException(
        'Cannot change stage of a lead that has already been converted to a client.',
      );
    }

    let linkedCustomer: { id: string; photoStorageKey: string | null } | null = null;
    if (body.customerId) {
      linkedCustomer = await this.prisma.customer.findFirst({
        where: {
          id: body.customerId,
          tenantId: req.user.tenantId,
          status: { not: 'MERGED_ARCHIVED' },
        },
        select: { id: true, photoStorageKey: true },
      });
      if (!linkedCustomer) {
        throw new BadRequestException('Target client for lead conversion was not found.');
      }
    }

    const updatedLead = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.lead.update({
        where: { id: existing.id },
        data: {
          ...(body.fullName !== undefined ? { fullName: String(body.fullName).trim() } : {}),
          ...(body.phone !== undefined
            ? { phone: String(body.phone).replace(/\D/g, '') || String(body.phone).trim() }
            : {}),
          ...(body.email !== undefined ? { email: body.email?.trim() || null } : {}),
          ...(nextBranchId !== undefined ? { branchId: nextBranchId } : {}),
          ...(nextAssignedToId !== undefined ? { assignedToId: nextAssignedToId } : {}),
          ...(normalizedStage ? { stage: normalizedStage } : {}),
          ...(body.source ? { source: body.source.trim() } : {}),
          ...(body.serviceInterest ? { serviceInterest: body.serviceInterest.trim() } : {}),
          ...(body.whatsappNumber !== undefined
            ? {
                whatsappNumber: body.whatsappNumber
                  ? String(body.whatsappNumber).replace(/\D/g, '') || null
                  : null,
              }
            : {}),
          ...(body.profession !== undefined
            ? {
                profession:
                  body.profession?.trim() && body.profession.trim() !== '__CUSTOM__'
                    ? body.profession.trim()
                    : null,
              }
            : {}),
          ...(body.nationality !== undefined ? { nationality: body.nationality?.trim() || null } : {}),
          ...(parsedFollowUp !== undefined ? { followUpAt: parsedFollowUp } : {}),
          ...(body.lostReason !== undefined ? { lostReason: body.lostReason } : {}),
          ...(linkedCustomer
            ? {
                customerId: linkedCustomer.id,
                stage: 'WON',
                convertedAt: existing.convertedAt ?? new Date(),
                convertedById: existing.convertedById ?? req.user.userId,
              }
            : {}),
        },
      });

      if (linkedCustomer) {
        await tx.documentRecord.updateMany({
          where: {
            tenantId: req.user.tenantId,
            ownerType: 'LEAD',
            ownerId: existing.id,
          },
          data: {
            ownerType: 'CUSTOMER',
            ownerId: linkedCustomer.id,
          },
        });
      }

      return saved;
    });

    // Copy Lead photo into Customer after transaction if Customer does not already have one.
    if (linkedCustomer && existing.photoStorageKey && !linkedCustomer.photoStorageKey) {
      const srcPath = path.join(
        process.cwd(),
        'uploads',
        'lead-photos',
        path.basename(existing.photoStorageKey),
      );
      if (fs.existsSync(srcPath)) {
        const buffer = fs.readFileSync(srcPath);
        const dataUrl = `data:${existing.photoMimeType || 'image/jpeg'};base64,${buffer.toString('base64')}`;
        await this.opsService
          .uploadCustomerPhoto(
            req.user.tenantId,
            req.user.userId,
            linkedCustomer.id,
            dataUrl,
            req.user,
          )
          .catch(() => {});
      }
    }

    return updatedLead;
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
    const leadDocs = await this.prisma.documentRecord.findMany({
      where: { tenantId: req.user.tenantId, ownerType: 'LEAD', ownerId: existing.id },
      select: { id: true, storageKey: true },
    });
    await this.prisma.$transaction(async (tx) => {
      if (leadDocs.length > 0) {
        await tx.documentRecord.deleteMany({
          where: { tenantId: req.user.tenantId, ownerType: 'LEAD', ownerId: existing.id },
        });
      }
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

    // Clean up orphaned disk files after DB commit
    if (existing.photoStorageKey) {
      const photoPath = path.join(
        process.cwd(),
        'uploads',
        'lead-photos',
        path.basename(existing.photoStorageKey),
      );
      if (fs.existsSync(photoPath)) {
        try {
          fs.unlinkSync(photoPath);
        } catch {
          // ignore
        }
      }
    }
    for (const d of leadDocs) {
      if (d.storageKey) {
        const docPath = path.join(DOCUMENTS_UPLOAD_ROOT, path.basename(d.storageKey));
        if (fs.existsSync(docPath)) {
          try {
            fs.unlinkSync(docPath);
          } catch {
            // ignore
          }
        }
      }
    }
    return { ok: true, id };
  }

  @Delete('customers/:id')
  @RequirePermission('crm', PermissionAction.DELETE)
  async deleteCustomer(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    const isSuperAdmin =
      Boolean(req.user.isOwnership) ||
      req.user.category === 'SUPER_ADMIN' ||
      Boolean(req.user.roleCodes?.includes('SUPER_ADMIN'));
    if (!isSuperAdmin) {
      throw new ForbiddenException('Only Super Admin can permanently delete customers.');
    }

    const existing = await this.prisma.customer.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { id: true, customerCode: true, fullName: true, phone: true },
    });
    if (!existing) {
      return { ok: true, id };
    }

    const cases = await this.prisma.serviceCase.findMany({
      where: { tenantId: req.user.tenantId, customerId: existing.id },
      select: { id: true },
    });
    const caseIds = cases.map((c) => c.id);

    if (caseIds.length > 0) {
      const linkedInvoices = await this.prisma.invoice.findMany({
        where: { tenantId: req.user.tenantId, serviceCaseId: { in: caseIds } },
        select: { id: true },
      });
      const invoiceIds = linkedInvoices.map((i) => i.id);

      const [paidPaymentCount, creditNoteCount, settledCommissionCount] = await Promise.all([
        invoiceIds.length > 0
          ? this.prisma.payment.count({ where: { invoiceId: { in: invoiceIds } } })
          : Promise.resolve(0),
        invoiceIds.length > 0
          ? this.prisma.creditNote.count({ where: { tenantId: req.user.tenantId, invoiceId: { in: invoiceIds } } })
          : Promise.resolve(0),
        this.prisma.commissionSnapshot.count({
          where: {
            tenantId: req.user.tenantId,
            serviceCaseId: { in: caseIds },
            status: 'SETTLED',
          },
        }),
      ]);

      if (paidPaymentCount > 0 || creditNoteCount > 0 || settledCommissionCount > 0) {
        throw new ConflictException(
          `Cannot permanently delete customer with ${paidPaymentCount} recorded payment(s), ${creditNoteCount} refund/credit note(s), and ${settledCommissionCount} settled commission(s). Clear or archive instead to keep accounting accurate.`,
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (caseIds.length > 0) {
        await tx.applicationTask.deleteMany({
          where: { tenantId: req.user.tenantId, serviceCaseId: { in: caseIds } },
        });
        await tx.commissionSnapshot.deleteMany({
          where: { tenantId: req.user.tenantId, serviceCaseId: { in: caseIds } },
        });
        await tx.invoice.deleteMany({
          where: { tenantId: req.user.tenantId, serviceCaseId: { in: caseIds } },
        });
        await tx.documentRecord.deleteMany({
          where: {
            tenantId: req.user.tenantId,
            ownerType: { in: ['CASE', 'SERVICE_CASE'] },
            ownerId: { in: caseIds },
          },
        });
        await tx.serviceCase.deleteMany({
          where: { tenantId: req.user.tenantId, id: { in: caseIds } },
        });
      }
      await tx.communicationLog.deleteMany({
        where: { tenantId: req.user.tenantId, customerId: existing.id },
      });
      await tx.supportTicket.deleteMany({
        where: { tenantId: req.user.tenantId, customerId: existing.id },
      });
      await tx.lead.updateMany({
        where: { tenantId: req.user.tenantId, customerId: existing.id },
        data: { customerId: null },
      });
      await tx.documentRecord.deleteMany({
        where: { tenantId: req.user.tenantId, ownerType: 'CUSTOMER', ownerId: existing.id },
      });
      await tx.customer.delete({ where: { id: existing.id } });
      await tx.auditLog.create({
        data: {
          tenantId: req.user.tenantId,
          actorId: req.user.userId,
          action: 'CUSTOMER_DELETED',
          entityType: 'Customer',
          entityId: existing.id,
          beforeJson: {
            customerCode: existing.customerCode,
            fullName: existing.fullName,
            phone: existing.phone,
          },
        },
      });
    });

    return { ok: true, id: existing.id };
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
    const [cases, branches, branchContacts, branchPhotoPolicies] = await Promise.all([
      this.prisma.serviceCase.findMany({
        where: {
          tenantId: req.user.tenantId,
          ...(category ? { category } : {}),
          ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
          ...(ownIds
            ? {
                OR: [
                  { assignedStaffId: { in: ownIds } },
                  { assignedAgentId: { in: ownIds } },
                ],
              }
            : {}),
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
          passportCustody: { orderBy: { createdAt: 'desc' }, take: 20 },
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
      getBranchContactMap(this.prisma, req.user.tenantId),
      this.opsService.getBranchCustodyPhotoPolicyMap(req.user.tenantId),
    ]);

    const brMap = new Map(branches.map((b) => [b.id, b]));
    return cases.map((sc) => {
      const br = brMap.get(sc.branchId);
      const contact = branchContacts.get(sc.branchId);
      return {
        ...sc,
        branchName: br?.name ?? null,
        branchCode: br?.code ?? null,
        branchAddress: br?.address ?? null,
        branchPhone: contact?.phone ?? null,
        branchEmail: contact?.email ?? null,
        branchRequireCustodyPhoto: branchPhotoPolicies.get(sc.branchId) ?? false,
        passportCustody: (sc.passportCustody ?? []).map((pc) => ({
          ...pc,
          receivedPhotoUrl:
            pc.receivedPhotoUrl ??
            this.opsService.findReceivedPhotoUrl(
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
      paymentCategory?: string;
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
      showBdt?: boolean;
      showAdditionalCurrency?: boolean;
      additionalCurrencyCode?: string | null;
      additionalCurrencyAmount?: string | number | null;
      applicantIds?: string[];
      internalNotes?: string;
      details?: Record<string, unknown>;
    },
  ) {
    return this.opsService.createServiceCase(
      req.user.tenantId,
      req.user.userId,
      body,
      req.user,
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
      req.user,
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
      req.user,
    );
  }

  @Post('cases/:id/custody')
  recordPassportCustody(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: RecordPassportCustodyDto,
  ) {
    return this.opsService.upsertPassportCustody(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
      req.user,
    );
  }

  @Get('cases/:id/custody-photo/:fileName')
  async getCustodyPhoto(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Param('fileName') fileName: string,
    @Res() res: Response,
  ) {
    const { buffer, filePath, mimeType } =
      await this.opsService.getCustodyPhotoFile(
        req.user.tenantId,
        id,
        fileName,
        req.user,
      );
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', mimeType);
    if (buffer) {
      return res.send(buffer);
    }
    return res.sendFile(filePath!);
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
      throw new NotFoundException('Service case not found');
    }
    await this.assertCaseScope(req.user, existing, 'crm');

    let nextDate: Date | null = null;
    if (body.expectedCompletionDate && String(body.expectedCompletionDate).trim()) {
      const parsed = new Date(body.expectedCompletionDate);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('Invalid deadline date/time value.');
      }
      nextDate = parsed;
    }

    const updated = await this.prisma.serviceCase.update({
      where: { id: existing.id },
      data: {
        expectedCompletionAt: nextDate,
        deadlineAt: nextDate,
      },
      select: { id: true, caseCode: true, expectedCompletionAt: true, deadlineAt: true },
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
    await this.assertCaseScope(req.user, existing, 'travel_ops');

    if (body.branchId !== undefined && body.branchId !== existing.branchId) {
      const scope = resolveResourceScope(req.user, 'travel_ops', body.branchId);
      if (scope.ownUserIdOnly) {
        throw new ForbiddenException(
          'Access denied: you cannot move an application to another branch.',
        );
      }
      const validBr = await this.prisma.branch.findFirst({
        where: {
          id: scope.enforcedBranchId ?? body.branchId,
          tenantId: req.user.tenantId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!validBr) {
        throw new BadRequestException('Selected branch does not exist or is archived.');
      }
    }

    const parseSafeDec = (
      raw: string | number | undefined,
      fallback: Prisma.Decimal,
      label: string,
    ) => {
      if (raw === undefined) return fallback;
      const num = Number(String(raw).replace(/,/g, '').trim());
      if (!Number.isFinite(num) || num < 0) {
        throw new BadRequestException(`Invalid amount for ${label}.`);
      }
      return new Prisma.Decimal(num.toFixed(4));
    };

    const regular = parseSafeDec(body.regularPrice, existing.regularPrice, 'regularPrice');
    const disc = parseSafeDec(body.discount, existing.discount, 'discount');
    const selling =
      body.sellingPrice !== undefined
        ? parseSafeDec(body.sellingPrice, existing.sellingPrice, 'sellingPrice')
        : Prisma.Decimal.max(new Prisma.Decimal(0), regular.sub(disc));
    const existingDetails =
      existing.details && typeof existing.details === 'object' && !Array.isArray(existing.details)
        ? (existing.details as Record<string, unknown>)
        : {};
    const nextDetails = body.customFields
      ? { ...existingDetails, customFields: body.customFields }
      : existing.details;

    let resolvedStaffId = existing.assignedStaffId;
    if (body.assignedStaffId !== undefined) {
      if (!body.assignedStaffId) {
        resolvedStaffId = null;
      } else {
        const emp = await this.prisma.employeeProfile.findFirst({
          where: {
            tenantId: req.user.tenantId,
            OR: [{ id: body.assignedStaffId }, { userId: body.assignedStaffId }],
          },
          select: { id: true },
        });
        if (!emp) {
          throw new BadRequestException('Assigned employee was not found in this organization.');
        }
        resolvedStaffId = emp.id;
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const pricingChanged =
        body.regularPrice !== undefined ||
        body.discount !== undefined ||
        body.sellingPrice !== undefined;

      // Validate & sync linked primary/MAIN invoice(s) BEFORE committing ServiceCase pricing
      // so paidAmount > totalAmount corruption can never happen.
      if (pricingChanged) {
        const linkedInvoices = await tx.invoice.findMany({
          where: {
            serviceCaseId: existing.id,
            tenantId: req.user.tenantId,
            isCancelled: false,
            status: { notIn: ['CANCELLED', 'REFUNDED'] },
          },
          orderBy: { createdAt: 'asc' },
        });
        const targetInv =
          linkedInvoices.find((i) => i.invoiceType === 'MAIN') ??
          (linkedInvoices.length === 1 ? linkedInvoices[0] : null);
        if (targetInv) {
          const otherActivePreTax = linkedInvoices
            .filter((i) => i.id !== targetInv.id)
            .reduce(
              (sum, i) => sum.add(Prisma.Decimal.max(new Prisma.Decimal(0), i.totalAmount.sub(i.taxAmount))),
              new Prisma.Decimal(0),
            );
          const mainPreTax = selling.sub(otherActivePreTax);
          if (mainPreTax.lt(0)) {
            throw new BadRequestException(
              `Service price (${selling.toFixed(2)}) cannot be less than other active invoices (${otherActivePreTax.toFixed(2)}).`,
            );
          }
          const paid = targetInv.paidAmount;
          const totalWithTax = mainPreTax.add(targetInv.taxAmount);
          if (totalWithTax.lt(paid)) {
            throw new BadRequestException(
              `Cannot reduce service price below confirmed paid amount (${paid.toFixed(2)}). Please process a refund first.`,
            );
          }
          const nextInvStatus =
            paid.gte(totalWithTax) && totalWithTax.gt(0)
              ? 'PAID'
              : paid.gt(0)
                ? 'PARTIALLY_PAID'
                : 'ISSUED';
          const mainReg = Prisma.Decimal.max(mainPreTax, regular.sub(otherActivePreTax));
          const mainDisc = Prisma.Decimal.max(new Prisma.Decimal(0), mainReg.sub(mainPreTax));
          await tx.invoice.update({
            where: { id: targetInv.id },
            data: {
              subtotal: mainReg,
              discount: mainDisc,
              totalAmount: totalWithTax,
              status: nextInvStatus,
            },
          });
        }
      }

      const updated = await tx.serviceCase.update({
        where: { id: existing.id },
        data: {
          category: body.category ?? existing.category,
          subCategory:
            body.subCategory !== undefined ? body.subCategory : existing.subCategory,
          destination:
            body.destination !== undefined ? body.destination : existing.destination,
          priority: body.priority ?? existing.priority,
          assignedStaffId: resolvedStaffId,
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
      include: {
        customer: {
          select: {
            assignedBranchId: true,
            assignedEmployeeId: true,
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Applicant not found');
    }
    const crmScope = resolveResourceScope(req.user, 'crm');
    if (
      crmScope.enforcedBranchId &&
      existing.customer?.assignedBranchId &&
      existing.customer.assignedBranchId !== crmScope.enforcedBranchId
    ) {
      throw new ForbiddenException(
        'Access denied: this applicant belongs to a different branch.',
      );
    }
    if (crmScope.ownUserIdOnly) {
      const ownIds = await this.resolveOwnIds(req.user.tenantId, crmScope.ownUserIdOnly);
      if (
        !existing.customer?.assignedEmployeeId ||
        !ownIds.includes(existing.customer.assignedEmployeeId)
      ) {
        throw new ForbiddenException(
          'Access denied: you are not assigned to this applicant.',
        );
      }
    }

    const parseOptDate = (raw: string | null | undefined, label: string): Date | null | undefined => {
      if (raw === undefined) return undefined;
      if (!raw) return null;
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) {
        throw new BadRequestException(`Invalid ${label} date.`);
      }
      return d;
    };
    const nextPassportExpiry = parseOptDate(body.passportExpiry, 'passportExpiry');
    const nextDateOfBirth = parseOptDate(body.dateOfBirth, 'dateOfBirth');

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
            nextPassportExpiry !== undefined
              ? nextPassportExpiry
              : existing.passportExpiry,
          dateOfBirth:
            nextDateOfBirth !== undefined
              ? nextDateOfBirth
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

  @Get('cases/:id/delete-preview')
  @RequirePermission('travel_ops', PermissionAction.DELETE)
  getCaseDeletePreview(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.opsService.getCaseDeletePreview(req.user.tenantId, id, req.user);
  }

  @Delete('cases/:id')
  @RequirePermission('travel_ops', PermissionAction.DELETE)
  deleteCase(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.opsService.deleteCase(req.user.tenantId, req.user.userId, id, req.user);
  }

  @Get('cases/:id/documents')
  @RequirePermission('documents', PermissionAction.VIEW)
  async listCaseDocuments(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    const sc = await this.prisma.serviceCase.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { branchId: true, assignedStaffId: true, assignedAgentId: true },
    });
    if (!sc) throw new NotFoundException('Service case not found');
    await this.assertCaseScope(req.user, sc, 'travel_ops');
    return this.opsService.listCaseDocuments(req.user.tenantId, id);
  }

  @Post('cases/:id/documents')
  @RequirePermission('documents', PermissionAction.CREATE)
  async uploadCaseDocument(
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
    const sc = await this.prisma.serviceCase.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { branchId: true, assignedStaffId: true, assignedAgentId: true },
    });
    if (!sc) throw new NotFoundException('Service case not found');
    await this.assertCaseScope(req.user, sc, 'travel_ops');
    return this.opsService.uploadCaseDocument(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Get('cases/:id/tasks')
  @RequirePermission('travel_ops', PermissionAction.VIEW)
  async listCaseTasks(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    const sc = await this.prisma.serviceCase.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { branchId: true, assignedStaffId: true, assignedAgentId: true },
    });
    if (!sc) throw new NotFoundException('Service case not found');
    await this.assertCaseScope(req.user, sc, 'travel_ops');
    return this.opsService.listCaseTasks(req.user.tenantId, id);
  }

  @Post('cases/:id/tasks')
  @RequirePermission('travel_ops', PermissionAction.EDIT)
  async createCaseTask(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { title: string; assignedEmployeeId?: string; dueDate?: string },
  ) {
    const sc = await this.prisma.serviceCase.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { branchId: true, assignedStaffId: true, assignedAgentId: true },
    });
    if (!sc) throw new NotFoundException('Service case not found');
    await this.assertCaseScope(req.user, sc, 'travel_ops');
    return this.opsService.createCaseTask(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
    );
  }

  @Patch('cases/:id/tasks/:taskId')
  @RequirePermission('travel_ops', PermissionAction.EDIT)
  async toggleCaseTask(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Param('taskId') taskId: string,
  ) {
    const sc = await this.prisma.serviceCase.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { branchId: true, assignedStaffId: true, assignedAgentId: true },
    });
    if (!sc) throw new NotFoundException('Service case not found');
    await this.assertCaseScope(req.user, sc, 'travel_ops');
    return this.opsService.toggleCaseTask(req.user.tenantId, id, taskId);
  }

  @Delete('cases/:id/documents/:docId')
  @RequirePermission('documents', PermissionAction.DELETE)
  async deleteCaseDocument(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Param('docId') docId: string,
  ) {
    const sc = await this.prisma.serviceCase.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { branchId: true, assignedStaffId: true, assignedAgentId: true },
    });
    if (!sc) throw new NotFoundException('Service case not found');
    await this.assertCaseScope(req.user, sc, 'travel_ops');
    return this.opsService.deleteCaseDocument(
      req.user.tenantId,
      req.user.userId,
      id,
      docId,
    );
  }

  @Get('tickets')
  @RequirePermission('support', PermissionAction.VIEW)
  async listTickets(@Req() req: Request & { user: AuthenticatedUser }) {
    const scope = resolveResourceScope(req.user, 'support');
    const ownIds = scope.ownUserIdOnly
      ? await this.resolveOwnIds(req.user.tenantId, scope.ownUserIdOnly)
      : undefined;
    return this.prisma.supportTicket.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(scope.enforcedBranchId
          ? { customer: { assignedBranchId: scope.enforcedBranchId } }
          : {}),
        ...(ownIds
          ? {
              OR: [
                { assignedTo: { in: ownIds } },
                { customer: { assignedEmployeeId: { in: ownIds } } },
              ],
            }
          : {}),
      },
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
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  track(@Query('code') code: string, @Query('phone') phone?: string) {
    return this.opsService.publicTrackCase(code, phone);
  }
}
