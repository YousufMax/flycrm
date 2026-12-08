import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UserCategory } from '@fly-foreign/shared';
import { randomBytes } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

export const CUSTOMER_PHOTOS_ROOT = path.resolve(
  process.cwd(),
  'uploads',
  'customer-photos',
);

const DEFAULT_RELATIONSHIPS = [
  'Self',
  'Father',
  'Mother',
  'Husband',
  'Wife',
  'Son',
  'Daughter',
  'Brother',
  'Sister',
  'Other',
];

@Injectable()
export class OperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private generateUniqueCode(prefix: string, bytes = 3) {
    return `${prefix}-${randomBytes(bytes).toString('hex').toUpperCase()}`;
  }

  async ensureDefaultRelationships(tenantId: string) {
    const count = await this.prisma.applicantRelationshipOption.count({
      where: { tenantId },
    });
    if (count === 0) {
      await this.prisma.applicantRelationshipOption.createMany({
        data: DEFAULT_RELATIONSHIPS.map((name, idx) => ({
          tenantId,
          name,
          isDefault: true,
          isActive: true,
          sortOrder: idx + 1,
        })),
        skipDuplicates: true,
      });
    }
  }

  async listRelationshipOptions(tenantId: string) {
    await this.ensureDefaultRelationships(tenantId);
    return this.prisma.applicantRelationshipOption.findMany({
      where: { tenantId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async upsertRelationshipOption(
    tenantId: string,
    actorId: string,
    input: { name: string; isActive?: boolean; sortOrder?: number },
  ) {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new BadRequestException('Relationship name is required');
    }
    await this.ensureDefaultRelationships(tenantId);
    const option = await this.prisma.applicantRelationshipOption.upsert({
      where: { tenantId_name: { tenantId, name: cleanName } },
      update: {
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
      create: {
        tenantId,
        name: cleanName,
        isDefault: false,
        isActive: input.isActive ?? true,
        sortOrder: input.sortOrder ?? 50,
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'RELATIONSHIP_OPTION_UPDATED',
      entityType: 'ApplicantRelationshipOption',
      entityId: option.id,
      afterJson: { name: option.name, isActive: option.isActive },
    });
    return option;
  }

  async getCustomerDashboard(
    tenantId: string,
    query: {
      page?: number;
      limit?: number;
      search?: string;
      customerType?: string;
      applicationType?: string;
      status?: string;
      dateFrom?: string;
      dateTo?: string;
      sortBy?: string;
      sortOrder?: string;
    },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 15));
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerWhereInput = { tenantId };
    if (query.customerType && query.customerType !== 'ALL') {
      where.customerType = query.customerType;
    }
    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }
    if (query.applicationType && query.applicationType !== 'ALL') {
      where.serviceCases = {
        some: { applicationType: query.applicationType },
      };
    }
    if (query.dateFrom || query.dateTo) {
      where.createdAt = {
        ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
        ...(query.dateTo
          ? { lte: new Date(`${query.dateTo}T23:59:59.999Z`) }
          : {}),
      };
    }
    if (query.search && query.search.trim()) {
      const q = query.search.trim();
      where.OR = [
        { fullName: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
        { whatsappNumber: { contains: q, mode: 'insensitive' } },
        { customerCode: { contains: q, mode: 'insensitive' } },
        { barcodeCode: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        {
          serviceCases: {
            some: {
              OR: [
                { orderCode: { contains: q, mode: 'insensitive' } },
                { caseCode: { contains: q, mode: 'insensitive' } },
              ],
            },
          },
        },
      ];
    }

    const sortOrder: Prisma.SortOrder =
      query.sortOrder === 'asc' ? 'asc' : 'desc';
    const orderBy: Prisma.CustomerOrderByWithRelationInput =
      query.sortBy === 'fullName'
        ? { fullName: sortOrder }
        : query.sortBy === 'customerCode'
          ? { customerCode: sortOrder }
          : { createdAt: sortOrder };

    const [
      total,
      customers,
      totalCustomers,
      existingCustomers,
      newCustomers,
      totalApplicants,
      singleApplications,
      multipleApplications,
      recentlyAddedCustomers,
    ] = await Promise.all([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({
        where,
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
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
            take: 3,
          },
          applicants: {
            select: {
              id: true,
              applicantCode: true,
              fullName: true,
              relationship: true,
            },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy,
        skip,
        take: limit,
      }),
      this.prisma.customer.count({ where: { tenantId } }),
      this.prisma.customer.count({
        where: { tenantId, customerType: 'EXISTING' },
      }),
      this.prisma.customer.count({ where: { tenantId, customerType: 'NEW' } }),
      this.prisma.applicant.count({ where: { tenantId } }),
      this.prisma.serviceCase.count({
        where: { tenantId, applicationType: 'SINGLE' },
      }),
      this.prisma.serviceCase.count({
        where: { tenantId, applicationType: { in: ['MULTIPLE', 'FAMILY', 'GROUP'] } },
      }),
      this.prisma.customer.findMany({
        where: { tenantId },
        select: {
          id: true,
          customerCode: true,
          fullName: true,
          phone: true,
          customerType: true,
          createdAt: true,
          _count: { select: { applicants: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);

    const employeeIds = Array.from(
      new Set(
        customers
          .map((c) => c.assignedEmployeeId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const employees =
      employeeIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: employeeIds } },
            select: {
              id: true,
              username: true,
            },
          })
        : [];
    const empMap = new Map(employees.map((e) => [e.id, e.username]));

    const items = customers.map((c) => ({
      ...c,
      assignedEmployeeName: c.assignedEmployeeId
        ? empMap.get(c.assignedEmployeeId) ?? null
        : null,
    }));

    return {
      stats: {
        totalCustomers,
        existingCustomers,
        newCustomers,
        totalApplicants,
        singleApplications,
        multipleApplications,
        recentlyAddedCustomers,
      },
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async createOrFindCustomer(
    tenantId: string,
    actorId: string,
    input: {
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
      assignedBranchId?: string;
      assignedEmployeeId?: string;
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
    // Duplicate detection by phone, email, or passport (never auto-merges)
    const duplicates = await this.prisma.customer.findMany({
      where: {
        tenantId,
        OR: [
          { phone: input.phone },
          ...(input.email ? [{ email: input.email }] : []),
          ...(input.passportNumber ? [{ passportNumber: input.passportNumber }] : []),
        ],
      },
      take: 5,
    });

    if (duplicates.length > 0 && !input.forceCreate) {
      return {
        customer: duplicates[0],
        duplicates,
        deduplicated: true,
        requiresReview: true,
      };
    }

    let resolvedCompanyId = input.companyId;
    if (!resolvedCompanyId) {
      const comp = await this.prisma.company.findFirst({ where: { tenantId } });
      if (!comp) throw new NotFoundException('No company configured for tenant');
      resolvedCompanyId = comp.id;
    }

    const suffix = randomBytes(3).toString('hex').toUpperCase();
    const customerCode = `FF-CUS-${suffix}`;
    const barcodeCode = `FFBC-${suffix}-${randomBytes(2).toString('hex').toUpperCase()}`;
    const whatsappSame = input.whatsappSameAsMobile !== false;
    const whatsapp = whatsappSame ? input.phone : input.whatsappNumber;
    const whatsappCode = whatsappSame
      ? input.countryCode ?? '+880'
      : input.whatsappCountryCode ?? '+880';

    const result = await this.prisma.$transaction(async (tx) => {
      const created = await tx.customer.create({
        data: {
          tenantId,
          companyId: resolvedCompanyId!,
          customerCode,
          barcodeCode,
          customerType: input.customerType ?? 'NEW',
          status: 'ACTIVE',
          title: input.title,
          firstName: input.firstName,
          lastName: input.lastName,
          fullName: input.fullName,
          gender: input.gender,
          dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
          nationality: input.nationality,
          country: input.country,
          city: input.city,
          countryCode: input.countryCode ?? '+880',
          phone: input.phone,
          whatsappSameAsMobile: whatsappSame,
          whatsappCountryCode: whatsappCode,
          whatsappNumber: whatsapp,
          email: input.email,
          passportNumber: input.passportNumber,
          emergencyContactName: input.emergencyContactName,
          emergencyContactPerson: input.emergencyContactPerson,
          emergencyCountryCode: input.emergencyCountryCode ?? '+880',
          emergencyContactPhone: input.emergencyContactPhone,
          emergencyContactRelation: input.emergencyContactRelation,
          presentAddress: input.presentAddress,
          permanentAddress: input.permanentAddress,
          internalNotes: input.internalNotes,
          assignedBranchId: input.assignedBranchId,
          assignedEmployeeId: input.assignedEmployeeId ?? actorId,
        },
      });

      const createdApplicants: Array<{ id: string }> = [];

      if (input.applicants && input.applicants.length > 0) {
        for (const app of input.applicants) {
          const appSuffix = randomBytes(3).toString('hex').toUpperCase();
          const createdApp = await tx.applicant.create({
            data: {
              tenantId,
              customerId: created.id,
              applicantCode: `FF-APL-${appSuffix}`,
              title: app.title,
              firstName: app.firstName,
              lastName: app.lastName,
              fullName: app.fullName,
              relationship: app.relationship || 'Self',
              dateOfBirth: app.dateOfBirth ? new Date(app.dateOfBirth) : null,
              gender: app.gender,
              nationality: app.nationality ?? input.nationality,
              passportNumber: app.passportNumber,
              passportExpiry: app.passportExpiry
                ? new Date(app.passportExpiry)
                : null,
              countryCode: app.countryCode ?? input.countryCode ?? '+880',
              phone: app.phone,
              email: app.email,
            },
          });
          createdApplicants.push(createdApp);
        }
      } else {
        // Automatically create primary Self Applicant profile
        const selfApplicant = await tx.applicant.create({
          data: {
            tenantId,
            customerId: created.id,
            applicantCode: `FF-APL-${suffix}`,
            title: input.title,
            firstName: input.firstName,
            lastName: input.lastName,
            fullName: input.fullName,
            relationship: 'Self',
            dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
            gender: input.gender,
            nationality: input.nationality,
            passportNumber: input.passportNumber,
            countryCode: input.countryCode ?? '+880',
            phone: input.phone,
            email: input.email,
          },
        });
        createdApplicants.push(selfApplicant);
      }

      let createdOrder: { id: string; caseCode: string; orderCode: string | null } | null = null;
      if (input.createOrder !== false) {
        const branch = await tx.branch.findFirst({ where: { tenantId } });
        if (branch) {
          const orderToken = randomBytes(3).toString('hex').toUpperCase();
          const caseCode = `FF-APP-${orderToken}`;
          const orderCode = `FF-ORD-${orderToken}`;
          const sc = await tx.serviceCase.create({
            data: {
              tenantId,
              companyId: resolvedCompanyId!,
              branchId: branch.id,
              caseCode,
              orderCode,
              customerId: created.id,
              category: input.orderCategory || 'TOURIST_VISA',
              applicationType:
                input.applicationMode === 'MULTIPLE' || createdApplicants.length > 1
                  ? 'MULTIPLE'
                  : 'SINGLE',
              destination: input.orderDestination || input.country || undefined,
              status: 'New Application',
              priority: 'NORMAL',
              assignedStaffId: input.assignedEmployeeId ?? actorId,
              details: {},
            },
          });
          if (createdApplicants.length > 0) {
            await tx.applicationApplicant.createMany({
              data: createdApplicants.map((a) => ({
                serviceCaseId: sc.id,
                applicantId: a.id,
              })),
              skipDuplicates: true,
            });
          }
          await tx.applicationStatusHistory.create({
            data: {
              tenantId,
              serviceCaseId: sc.id,
              previousStatus: null,
              newStatus: 'New Application',
              updatedById: actorId,
              assignedEmployeeId: input.assignedEmployeeId ?? actorId,
              description: 'Initial order created during customer registration',
            },
          });
          createdOrder = { id: sc.id, caseCode: sc.caseCode, orderCode: sc.orderCode };
        }
      }

      return { created, createdOrder, createdApplicants };
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOMER_CREATED',
      entityType: 'Customer',
      entityId: result.created.id,
      afterJson: {
        customerCode,
        barcodeCode,
        fullName: result.created.fullName,
        orderCode: result.createdOrder?.orderCode ?? null,
      },
    });

    return {
      customer: result.created,
      order: result.createdOrder,
      applicants: result.createdApplicants,
      duplicates: [],
      deduplicated: false,
      requiresReview: false,
    };
  }

  async updateCustomer(
    tenantId: string,
    actorId: string,
    customerId: string,
    input: {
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
    const existing = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!existing) throw new NotFoundException('Customer not found');

    const nextPhone = input.phone ?? existing.phone;
    const nextCountryCode = input.countryCode ?? existing.countryCode ?? '+880';
    const nextWhatsappSame =
      input.whatsappSameAsMobile !== undefined
        ? input.whatsappSameAsMobile
        : existing.whatsappSameAsMobile;
    const nextWhatsappNumber = nextWhatsappSame
      ? nextPhone
      : input.whatsappNumber ?? existing.whatsappNumber;
    const nextWhatsappCode = nextWhatsappSame
      ? nextCountryCode
      : input.whatsappCountryCode ?? existing.whatsappCountryCode ?? '+880';

    const nextBarcode =
      existing.barcodeCode ??
      `FFBC-${randomBytes(3).toString('hex').toUpperCase()}`;

    const updated = await this.prisma.customer.update({
      where: { id: existing.id },
      data: {
        barcodeCode: nextBarcode,
        ...(input.customerType !== undefined
          ? { customerType: input.customerType }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.gender !== undefined ? { gender: input.gender } : {}),
        ...(input.dateOfBirth !== undefined
          ? { dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null }
          : {}),
        ...(input.nationality !== undefined
          ? { nationality: input.nationality }
          : {}),
        ...(input.country !== undefined ? { country: input.country } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        countryCode: nextCountryCode,
        phone: nextPhone,
        whatsappSameAsMobile: nextWhatsappSame,
        whatsappCountryCode: nextWhatsappCode,
        whatsappNumber: nextWhatsappNumber,
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.passportNumber !== undefined
          ? { passportNumber: input.passportNumber }
          : {}),
        ...(input.emergencyContactName !== undefined
          ? { emergencyContactName: input.emergencyContactName }
          : {}),
        ...(input.emergencyContactPerson !== undefined
          ? { emergencyContactPerson: input.emergencyContactPerson }
          : {}),
        ...(input.emergencyCountryCode !== undefined
          ? { emergencyCountryCode: input.emergencyCountryCode }
          : {}),
        ...(input.emergencyContactPhone !== undefined
          ? { emergencyContactPhone: input.emergencyContactPhone }
          : {}),
        ...(input.emergencyContactRelation !== undefined
          ? { emergencyContactRelation: input.emergencyContactRelation }
          : {}),
        ...(input.presentAddress !== undefined
          ? { presentAddress: input.presentAddress }
          : {}),
        ...(input.permanentAddress !== undefined
          ? { permanentAddress: input.permanentAddress }
          : {}),
        ...(input.internalNotes !== undefined
          ? { internalNotes: input.internalNotes }
          : {}),
        ...(input.assignedEmployeeId !== undefined
          ? { assignedEmployeeId: input.assignedEmployeeId }
          : {}),
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOMER_UPDATED',
      entityType: 'Customer',
      entityId: updated.id,
      afterJson: { fullName: updated.fullName, phone: updated.phone },
    });

    return updated;
  }

  async setCustomerStatus(
    tenantId: string,
    actorId: string,
    customerId: string,
    status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED',
  ) {
    const existing = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!existing) throw new NotFoundException('Customer not found');

    const updated = await this.prisma.customer.update({
      where: { id: existing.id },
      data: { status },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOMER_STATUS_UPDATED',
      entityType: 'Customer',
      entityId: updated.id,
      beforeJson: { status: existing.status },
      afterJson: { status },
    });

    return updated;
  }

  async findCustomerByBarcode(tenantId: string, code: string) {
    const clean = code.trim();
    const customer = await this.prisma.customer.findFirst({
      where: {
        tenantId,
        OR: [
          { barcodeCode: { equals: clean, mode: 'insensitive' } },
          { customerCode: { equals: clean, mode: 'insensitive' } },
        ],
      },
      include: {
        applicants: { orderBy: { createdAt: 'asc' } },
        serviceCases: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
      },
    });
    if (!customer) {
      throw new NotFoundException(`No customer found for barcode ${clean}`);
    }
    return customer;
  }

  async uploadCustomerPhoto(
    tenantId: string,
    actorId: string,
    customerId: string,
    dataUrl: string,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(
      dataUrl.trim(),
    );
    if (!match) {
      throw new BadRequestException(
        'Invalid photo format. Accepted: JPEG, PNG, or WEBP base64 data URL.',
      );
    }

    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 5 * 1024 * 1024) {
      throw new BadRequestException('Customer photo must be 5 MB or smaller.');
    }

    const tenantDir = path.join(CUSTOMER_PHOTOS_ROOT, tenantId);
    fs.mkdirSync(tenantDir, { recursive: true });
    const fileName = `${customer.id}.${ext}`;
    const fullPath = path.join(tenantDir, fileName);
    fs.writeFileSync(fullPath, buffer);

    const storageKey = `${tenantId}/${fileName}`;
    const photoUrl = `/api/v1/operations/customers/${customer.id}/photo`;

    const updated = await this.prisma.customer.update({
      where: { id: customer.id },
      data: {
        photoStorageKey: storageKey,
        photoMimeType: mimeType,
        photoUpdatedAt: new Date(),
        photoUrl,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOMER_PHOTO_UPDATED',
      entityType: 'Customer',
      entityId: customer.id,
      afterJson: { mimeType, sizeBytes: buffer.length },
    });

    return {
      id: updated.id,
      photoUrl: updated.photoUrl,
      photoMimeType: updated.photoMimeType,
      photoUpdatedAt: updated.photoUpdatedAt,
    };
  }

  async getCustomerPhoto(
    tenantId: string,
    customerId: string,
    user: AuthenticatedUser,
  ) {
    if (user.category === UserCategory.CUSTOMER) {
      throw new ForbiddenException(
        'Customer photos are restricted to authorized office staff',
      );
    }

    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
      select: {
        id: true,
        photoStorageKey: true,
        photoMimeType: true,
      },
    });
    if (!customer || !customer.photoStorageKey) {
      throw new NotFoundException('Customer photo not found');
    }

    const resolved = path.resolve(CUSTOMER_PHOTOS_ROOT, customer.photoStorageKey);
    if (!resolved.startsWith(CUSTOMER_PHOTOS_ROOT) || !fs.existsSync(resolved)) {
      throw new NotFoundException('Customer photo file missing');
    }

    return {
      filePath: resolved,
      mimeType: customer.photoMimeType ?? 'image/jpeg',
    };
  }

  async getCustomerWorkspace(tenantId: string, customerId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
      include: {
        applicants: {
          include: {
            _count: { select: { applications: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
        serviceCases: {
          include: {
            invoices: { include: { payments: true } },
            statusHistory: { orderBy: { createdAt: 'desc' } },
            passportCustody: true,
            applicants: { include: { applicant: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        tickets: { orderBy: { createdAt: 'desc' } },
        leads: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    let barcodeCode = customer.barcodeCode;
    if (!barcodeCode) {
      barcodeCode = `FFBC-${randomBytes(3).toString('hex').toUpperCase()}`;
      await this.prisma.customer.update({
        where: { id: customer.id },
        data: { barcodeCode },
      });
    }

    let assignedEmployeeName: string | null = null;
    if (customer.assignedEmployeeId) {
      const emp = await this.prisma.user.findUnique({
        where: { id: customer.assignedEmployeeId },
        select: {
          username: true,
        },
      });
      assignedEmployeeName = emp ? emp.username : null;
    }

    return { ...customer, barcodeCode, assignedEmployeeName };
  }

  async addApplicant(
    tenantId: string,
    actorId: string,
    customerId: string,
    input: {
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
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const applicantCode = `FF-APL-${randomBytes(3).toString('hex').toUpperCase()}`;
    const applicant = await this.prisma.applicant.create({
      data: {
        tenantId,
        customerId: customer.id,
        applicantCode,
        title: input.title,
        firstName: input.firstName,
        lastName: input.lastName,
        fullName: input.fullName,
        relationship: input.relationship,
        dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
        gender: input.gender,
        nationality: input.nationality,
        passportNumber: input.passportNumber,
        passportExpiry: input.passportExpiry ? new Date(input.passportExpiry) : null,
        countryCode: input.countryCode ?? '+880',
        phone: input.phone,
        email: input.email,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'APPLICANT_ADDED',
      entityType: 'Applicant',
      entityId: applicant.id,
      afterJson: { customerId, applicantCode, relationship: input.relationship },
    });

    return applicant;
  }

  async updateApplicant(
    tenantId: string,
    actorId: string,
    customerId: string,
    applicantId: string,
    input: {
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
    const existing = await this.prisma.applicant.findFirst({
      where: { id: applicantId, customerId, tenantId },
    });
    if (!existing) throw new NotFoundException('Applicant not found');

    const updated = await this.prisma.applicant.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.relationship !== undefined
          ? { relationship: input.relationship }
          : {}),
        ...(input.dateOfBirth !== undefined
          ? { dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null }
          : {}),
        ...(input.gender !== undefined ? { gender: input.gender } : {}),
        ...(input.nationality !== undefined
          ? { nationality: input.nationality }
          : {}),
        ...(input.passportNumber !== undefined
          ? { passportNumber: input.passportNumber }
          : {}),
        ...(input.passportExpiry !== undefined
          ? {
              passportExpiry: input.passportExpiry
                ? new Date(input.passportExpiry)
                : null,
            }
          : {}),
        ...(input.countryCode !== undefined
          ? { countryCode: input.countryCode }
          : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'APPLICANT_UPDATED',
      entityType: 'Applicant',
      entityId: updated.id,
      afterJson: { fullName: updated.fullName, relationship: updated.relationship },
    });

    return updated;
  }

  async deleteApplicant(
    tenantId: string,
    actorId: string,
    customerId: string,
    applicantId: string,
  ) {
    const existing = await this.prisma.applicant.findFirst({
      where: { id: applicantId, customerId, tenantId },
      include: { _count: { select: { applications: true } } },
    });
    if (!existing) throw new NotFoundException('Applicant not found');

    if (existing.relationship.trim().toLowerCase() === 'self') {
      throw new BadRequestException(
        'Cannot remove the primary Self applicant for data safety.',
      );
    }
    if (existing._count.applications > 0) {
      throw new BadRequestException(
        'Cannot remove an applicant already linked to an active application/order.',
      );
    }

    await this.prisma.applicant.delete({ where: { id: existing.id } });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'APPLICANT_REMOVED',
      entityType: 'Applicant',
      entityId: existing.id,
      beforeJson: {
        applicantCode: existing.applicantCode,
        fullName: existing.fullName,
      },
    });
    return { deleted: true, id: existing.id };
  }

  async createServiceCase(
    tenantId: string,
    actorId: string,
    input: {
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
    let companyId = input.companyId;
    let branchId = input.branchId;
    if (!companyId || !branchId) {
      const branch = await this.prisma.branch.findFirst({ where: { tenantId } });
      if (!branch) throw new NotFoundException('No branch configured for tenant');
      companyId = companyId ?? branch.companyId;
      branchId = branchId ?? branch.id;
    }

    const cost = new Prisma.Decimal(input.supplierCost || '0');
    const regPrice = new Prisma.Decimal(input.regularPrice ?? input.sellingPrice ?? '0');
    const disc = new Prisma.Decimal(input.discount ?? '0');
    const price = new Prisma.Decimal(input.sellingPrice || '0');
    const advance = new Prisma.Decimal(input.advancePayment ?? '0');
    const profit = price.sub(cost);

    const token = randomBytes(3).toString('hex').toUpperCase();
    const caseCode = `FF-APP-${token}`;
    const orderCode = `FF-ORD-${token}`;

    const serviceCase = await this.prisma.$transaction(async (tx) => {
      const created = await tx.serviceCase.create({
        data: {
          tenantId,
          companyId: companyId!,
          branchId: branchId!,
          caseCode,
          orderCode,
          customerId: input.customerId,
          category: input.category,
          subCategory: input.subCategory,
          applicationType: input.applicationType ?? 'SINGLE',
          destination: input.destination,
          status: 'New Application',
          priority: input.priority ?? 'NORMAL',
          supplierId: input.supplierId,
          supplierCost: cost,
          regularPrice: regPrice,
          discount: disc,
          sellingPrice: price,
          advancePayment: advance,
          profitAmount: profit,
          currency: input.currency ?? 'BDT',
          assignedStaffId: input.assignedStaffId ?? actorId,
          assignedAgentId: input.assignedAgentId,
          internalNotes: input.internalNotes,
          details: (input.details ?? {}) as Prisma.InputJsonValue,
        },
      });

      if (input.applicantIds && input.applicantIds.length > 0) {
        await tx.applicationApplicant.createMany({
          data: input.applicantIds.map((applicantId) => ({
            serviceCaseId: created.id,
            applicantId,
          })),
          skipDuplicates: true,
        });
      }

      await tx.applicationStatusHistory.create({
        data: {
          tenantId,
          serviceCaseId: created.id,
          previousStatus: null,
          newStatus: 'New Application',
          updatedById: actorId,
          assignedEmployeeId: input.assignedStaffId ?? actorId,
          description: 'Application created',
        },
      });

      return created;
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'SERVICE_CASE_CREATED',
      entityType: 'ServiceCase',
      entityId: serviceCase.id,
      afterJson: { caseCode, orderCode, category: input.category },
    });

    return serviceCase;
  }

  async updateCaseStatus(
    tenantId: string,
    actorId: string,
    caseId: string,
    input: {
      newStatus: string;
      assignedEmployeeId?: string;
      description?: string;
      internalNotes?: string;
      customerVisibleNote?: string;
      nextFollowUpAt?: string;
    },
  ) {
    const existing = await this.prisma.serviceCase.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!existing) throw new NotFoundException('Application not found');

    const [updated, history] = await this.prisma.$transaction([
      this.prisma.serviceCase.update({
        where: { id: existing.id },
        data: {
          status: input.newStatus,
          ...(input.assignedEmployeeId
            ? { assignedStaffId: input.assignedEmployeeId }
            : {}),
        },
      }),
      this.prisma.applicationStatusHistory.create({
        data: {
          tenantId,
          serviceCaseId: existing.id,
          previousStatus: existing.status,
          newStatus: input.newStatus,
          updatedById: actorId,
          assignedEmployeeId: input.assignedEmployeeId ?? existing.assignedStaffId,
          description: input.description,
          internalNotes: input.internalNotes,
          customerVisibleNote: input.customerVisibleNote,
          nextFollowUpAt: input.nextFollowUpAt
            ? new Date(input.nextFollowUpAt)
            : null,
        },
      }),
    ]);

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'APPLICATION_STATUS_UPDATED',
      entityType: 'ServiceCase',
      entityId: existing.id,
      beforeJson: { status: existing.status },
      afterJson: { status: input.newStatus },
    });

    return { application: updated, historyEntry: history };
  }

  async upsertPassportCustody(
    tenantId: string,
    actorId: string,
    caseId: string,
    input: {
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
    const serviceCase = await this.prisma.serviceCase.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!serviceCase) throw new NotFoundException('Application not found');

    const barcodeCode = `FF-DOC-${randomBytes(4).toString('hex').toUpperCase()}`;
    let deliveryPhotoUrl: string | undefined;
    if (input.deliveryPhotoDataUrl) {
      const m = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(
        input.deliveryPhotoDataUrl.trim(),
      );
      if (!m) {
        throw new BadRequestException('Delivery picture must be JPEG, PNG, or WEBP.');
      }
      const buf = Buffer.from(m[2], 'base64');
      if (buf.length > 2 * 1024 * 1024) {
        throw new BadRequestException('Delivery picture must be 2 MB or smaller.');
      }
      const dir = path.join(CUSTOMER_PHOTOS_ROOT, tenantId, 'custody');
      fs.mkdirSync(dir, { recursive: true });
      const ext = m[1].includes('png') ? 'png' : m[1].includes('webp') ? 'webp' : 'jpg';
      const fname = `${barcodeCode}.${ext}`;
      fs.writeFileSync(path.join(dir, fname), buf);
      deliveryPhotoUrl = `/api/v1/operations/cases/${serviceCase.id}/custody-photo/${fname}`;
    }

    const custody = await this.prisma.physicalDocumentCustody.create({
      data: {
        tenantId,
        serviceCaseId: serviceCase.id,
        applicantName: input.applicantName,
        passportNumber: input.passportNumber,
        passportReceived: input.passportReceived,
        docsReceivedInOffice: input.docsReceivedInOffice,
        officeHoldsPassport: input.officeHoldsPassport,
        officeHoldsDocs: input.officeHoldsDocs,
        deliveryRequired: input.deliveryRequired,
        receivedDate: input.passportReceived || input.docsReceivedInOffice ? new Date() : null,
        receivedById: input.passportReceived || input.docsReceivedInOffice ? actorId : null,
        deliveredDate: input.markDelivered ? new Date() : null,
        deliveredById: input.markDelivered ? actorId : null,
        deliveryMethod: input.deliveryMethod,
        deliveryAddress: input.deliveryAddress,
        deliveryPhotoUrl,
        receiverName: input.receiverName,
        receiverPhone: input.receiverPhone,
        barcodeCode,
        internalRemarks: input.internalRemarks,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'PASSPORT_CUSTODY_RECORDED',
      entityType: 'PhysicalDocumentCustody',
      entityId: custody.id,
      afterJson: { barcodeCode, passportReceived: input.passportReceived },
    });

    return custody;
  }

  async getCustodyPhotoFile(tenantId: string, fileName: string) {
    const clean = path.basename(fileName);
    const resolved = path.resolve(CUSTOMER_PHOTOS_ROOT, tenantId, 'custody', clean);
    if (!resolved.startsWith(CUSTOMER_PHOTOS_ROOT) || !fs.existsSync(resolved)) {
      throw new NotFoundException('Delivery picture not found');
    }
    return resolved;
  }

  async uploadCaseDocument(
    tenantId: string,
    actorId: string,
    caseId: string,
    input: {
      documentType: string;
      fileName: string;
      dataUrl: string;
    },
  ) {
    const serviceCase = await this.prisma.serviceCase.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!serviceCase) throw new NotFoundException('Application not found');

    const match = /^data:([^;]+);base64,(.+)$/i.exec(input.dataUrl.trim());
    if (!match) {
      throw new BadRequestException('Invalid file data URL');
    }
    const mimeType = match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 2 * 1024 * 1024) {
      throw new BadRequestException('Document upload size cannot exceed 2 MB.');
    }

    const docsDir = path.resolve(process.cwd(), 'uploads', 'documents', tenantId, serviceCase.id);
    fs.mkdirSync(docsDir, { recursive: true });
    const safeName = `${Date.now()}-${path.basename(input.fileName).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    fs.writeFileSync(path.join(docsDir, safeName), buffer);

    const doc = await this.prisma.documentRecord.create({
      data: {
        tenantId,
        companyId: serviceCase.companyId,
        ownerType: 'SERVICE_CASE',
        ownerId: serviceCase.id,
        documentType: input.documentType,
        fileName: input.fileName,
        mimeType,
        fileSizeBytes: buffer.length,
        storageKey: `${tenantId}/${serviceCase.id}/${safeName}`,
        uploadedById: actorId,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CASE_DOCUMENT_UPLOADED',
      entityType: 'DocumentRecord',
      entityId: doc.id,
      afterJson: {
        serviceCaseId: serviceCase.id,
        documentType: input.documentType,
        fileSizeBytes: buffer.length,
      },
    });

    return doc;
  }

  async listCaseDocuments(tenantId: string, caseId: string) {
    return this.prisma.documentRecord.findMany({
      where: { tenantId, ownerType: 'SERVICE_CASE', ownerId: caseId, isTrashed: false },
      orderBy: { createdAt: 'desc' },
    });
  }
}
