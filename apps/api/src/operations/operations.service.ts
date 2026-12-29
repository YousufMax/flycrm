import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  NormalizedInvoiceCurrencyDisplay,
  UserCategory,
  findCountryByNameOrCode,
  validateInvoiceCurrencyDisplay,
} from '@fly-foreign/shared';
import { randomBytes, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { getBranchContactMap } from '../organization/branch-contact.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  canViewSensitiveMedical,
  resolveResourceScope,
  validateBinaryFileSignature,
} from '../rbac/scope.util';

const UPLOAD_BASE_DIR = process.env.VERCEL ? '/tmp' : process.cwd();

export const CUSTOMER_PHOTOS_ROOT = path.resolve(
  UPLOAD_BASE_DIR,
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
      branchId?: string;
      dateFrom?: string;
      dateTo?: string;
      sortBy?: string;
      sortOrder?: string;
    },
    user?: AuthenticatedUser,
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(query.limit) || 15));
    const skip = (page - 1) * limit;
    const scope = resolveResourceScope(user, 'crm', query.branchId);

    const where: Prisma.CustomerWhereInput = {
      tenantId,
      status:
        query.status && query.status !== 'ALL'
          ? query.status
          : { not: 'MERGED_ARCHIVED' },
    };
    if (query.customerType && query.customerType !== 'ALL') {
      where.customerType = query.customerType;
    }
    if (scope.enforcedBranchId) {
      where.OR = [
        { assignedBranchId: scope.enforcedBranchId },
        { serviceCases: { some: { branchId: scope.enforcedBranchId } } },
      ];
    }
    if (scope.ownUserIdOnly) {
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: scope.ownUserIdOnly },
        select: { id: true },
      });
      where.assignedEmployeeId = {
        in: [scope.ownUserIdOnly, ...(emp ? [emp.id] : [])],
      };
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
      const searchClauses: Prisma.CustomerWhereInput[] = [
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
      where.AND = [...(Array.isArray(where.AND) ? where.AND : []), { OR: searchClauses }];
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
              branchId: true,
              applicationType: true,
              category: true,
              status: true,
              expectedCompletionAt: true,
              sellingPrice: true,
              advancePayment: true,
              createdAt: true,
              invoices: {
                where: { isCancelled: false },
                select: {
                  totalAmount: true,
                  paidAmount: true,
                  status: true,
                },
              },
              passportCustody: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: {
                  id: true,
                  barcodeCode: true,
                  passportNumber: true,
                  officeHoldsPassport: true,
                  officeHoldsDocs: true,
                  deliveredDate: true,
                  deliveryMethod: true,
                  deliveryPhotoUrl: true,
                },
              },
            },
            orderBy: { createdAt: 'desc' },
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
      this.prisma.customer.count({
        where: {
          tenantId,
          status: { not: 'MERGED_ARCHIVED' },
          ...(where.OR ? { OR: where.OR } : {}),
          ...(where.assignedBranchId ? { assignedBranchId: where.assignedBranchId } : {}),
          ...(where.assignedEmployeeId ? { assignedEmployeeId: where.assignedEmployeeId } : {}),
          ...(where.createdAt ? { createdAt: where.createdAt } : {}),
        },
      }),
      this.prisma.customer.count({
        where: {
          tenantId,
          status: { not: 'MERGED_ARCHIVED' },
          customerType: 'EXISTING',
          ...(where.OR ? { OR: where.OR } : {}),
          ...(where.assignedBranchId ? { assignedBranchId: where.assignedBranchId } : {}),
          ...(where.assignedEmployeeId ? { assignedEmployeeId: where.assignedEmployeeId } : {}),
          ...(where.createdAt ? { createdAt: where.createdAt } : {}),
        },
      }),
      this.prisma.customer.count({
        where: {
          tenantId,
          status: { not: 'MERGED_ARCHIVED' },
          customerType: 'NEW',
          ...(where.OR ? { OR: where.OR } : {}),
          ...(where.assignedBranchId ? { assignedBranchId: where.assignedBranchId } : {}),
          ...(where.assignedEmployeeId ? { assignedEmployeeId: where.assignedEmployeeId } : {}),
          ...(where.createdAt ? { createdAt: where.createdAt } : {}),
        },
      }),
      this.prisma.applicant.count({
        where: {
          tenantId,
          customer: {
            status: { not: 'MERGED_ARCHIVED' },
            ...(where.OR ? { OR: where.OR } : {}),
            ...(where.assignedBranchId ? { assignedBranchId: where.assignedBranchId } : {}),
            ...(where.assignedEmployeeId ? { assignedEmployeeId: where.assignedEmployeeId } : {}),
            ...(where.createdAt ? { createdAt: where.createdAt } : {}),
          },
        },
      }),
      this.prisma.serviceCase.count({
        where: {
          tenantId,
          applicationType: 'SINGLE',
          ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
          ...(where.assignedEmployeeId
            ? { assignedStaffId: where.assignedEmployeeId as Prisma.UuidNullableFilter<'ServiceCase'> }
            : {}),
          ...(where.createdAt
            ? { createdAt: where.createdAt as Prisma.DateTimeFilter<'ServiceCase'> }
            : {}),
        },
      }),
      this.prisma.serviceCase.count({
        where: {
          tenantId,
          applicationType: { in: ['MULTIPLE', 'FAMILY', 'GROUP'] },
          ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
          ...(where.assignedEmployeeId
            ? { assignedStaffId: where.assignedEmployeeId as Prisma.UuidNullableFilter<'ServiceCase'> }
            : {}),
          ...(where.createdAt
            ? { createdAt: where.createdAt as Prisma.DateTimeFilter<'ServiceCase'> }
            : {}),
        },
      }),
      this.prisma.customer.findMany({
        where: {
          tenantId,
          status: { not: 'MERGED_ARCHIVED' },
          ...(where.OR ? { OR: where.OR } : {}),
          ...(where.assignedBranchId ? { assignedBranchId: where.assignedBranchId } : {}),
          ...(where.assignedEmployeeId ? { assignedEmployeeId: where.assignedEmployeeId } : {}),
          ...(where.createdAt ? { createdAt: where.createdAt } : {}),
        },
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
    const [users, empProfiles, branches] = await Promise.all([
      employeeIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: employeeIds } },
            select: { id: true, username: true },
          })
        : Promise.resolve([]),
      employeeIds.length > 0
        ? this.prisma.employeeProfile.findMany({
            where: {
              OR: [
                { id: { in: employeeIds } },
                { userId: { in: employeeIds } },
              ],
            },
            select: { id: true, userId: true, fullName: true },
          })
        : Promise.resolve([]),
      this.prisma.branch.findMany({
        where: { tenantId },
        select: { id: true, name: true, code: true, address: true, city: true, country: true },
      }),
    ]);

    const empMap = new Map<string, string>();
    for (const u of users) empMap.set(u.id, u.username);
    for (const ep of empProfiles) {
      empMap.set(ep.id, ep.fullName);
      empMap.set(ep.userId, ep.fullName);
    }
    const branchMap = new Map(
      branches.map((b) => [
        b.id,
        {
          name: b.name,
          code: b.code,
          address: b.address,
          city: b.city,
          country: b.country,
        },
      ]),
    );

    const items = customers.map((c) => {
      let totalInvoiced = 0;
      let totalPaid = 0;
      const categoriesSet = new Set<string>();
      for (const sc of c.serviceCases) {
        categoriesSet.add(sc.category);
        if (sc.invoices && sc.invoices.length > 0) {
          for (const inv of sc.invoices) {
            if (inv.status !== 'REFUNDED') {
              totalInvoiced += Number(inv.totalAmount || 0);
              totalPaid += Number(inv.paidAmount || 0);
            }
          }
        } else {
          totalInvoiced += Number(sc.sellingPrice || 0);
          totalPaid += Number(sc.advancePayment || 0);
        }
      }
      const resolvedBranchId =
        c.assignedBranchId ?? c.serviceCases[0]?.branchId ?? null;
      const brInfo = resolvedBranchId ? branchMap.get(resolvedBranchId) : undefined;
      const latestSc = c.serviceCases[0];
      const latestRawStatus = latestSc?.status ?? null;
      const latestNorm = (latestRawStatus ?? '')
        .trim()
        .toUpperCase()
        .replace(/\s+/g, '_');
      const latestApplicationStatus =
        latestSc?.passportCustody?.[0]?.deliveredDate &&
        !['DELIVERED', 'APPROVED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'REFUNDED'].includes(
          latestNorm,
        )
          ? 'DELIVERED'
          : latestRawStatus;

      return {
        ...c,
        assignedEmployeeName: c.assignedEmployeeId
          ? empMap.get(c.assignedEmployeeId) ?? null
          : null,
        branchName: brInfo?.name ?? null,
        branchCode: brInfo?.code ?? null,
        branchAddress: brInfo?.address ?? null,
        branchCity: brInfo?.city ?? null,
        branchCountry: brInfo?.country ?? null,
        totalInvoiced,
        totalPaid,
        dueAmount: Math.max(0, totalInvoiced - totalPaid),
        latestApplicationStatus,
        applicationCategories: Array.from(categoriesSet),
      };
    });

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
    const cleanPhone = (input.phone ?? '').replace(/\D/g, '');
    const rawPhoneTrimmed = (input.phone ?? '').trim();

    // Duplicate detection by phone, email, or passport (never auto-merges)
    const duplicates = await this.prisma.customer.findMany({
      where: {
        tenantId,
        OR: [
          { phone: cleanPhone || rawPhoneTrimmed },
          ...(rawPhoneTrimmed && rawPhoneTrimmed !== cleanPhone ? [{ phone: rawPhoneTrimmed }] : []),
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

    // Use the branch's saved Country as the authoritative source of defaults
    // without silently guessing when a branch lacks a valid country.
    let branchCountryMeta = null;
    if (input.assignedBranchId && this.prisma.branch?.findFirst) {
      const assignedBranch = await this.prisma.branch.findFirst({
        where: { id: input.assignedBranchId, tenantId, deletedAt: null },
        select: { id: true, country: true },
      });
      branchCountryMeta = findCountryByNameOrCode(assignedBranch?.country);
    }

    const resolvedCountry =
      input.country?.trim() || branchCountryMeta?.name || undefined;
    const resolvedDialCode =
      input.countryCode?.trim() || branchCountryMeta?.dialCode || '+880';
    const whatsappSame = input.whatsappSameAsMobile !== false;
    const savedPhone = cleanPhone || rawPhoneTrimmed;
    const cleanWhatsapp = input.whatsappNumber !== undefined
      ? (input.whatsappNumber ?? '').replace(/\D/g, '')
      : undefined;
    const whatsapp = whatsappSame ? savedPhone : (cleanWhatsapp || undefined);
    const whatsappCode = whatsappSame
      ? resolvedDialCode
      : input.whatsappCountryCode?.trim() || resolvedDialCode;
    const emergencyCode = input.emergencyCountryCode?.trim() || resolvedDialCode;

    let resolvedAssignedEmployeeId = input.assignedEmployeeId;
    if (!resolvedAssignedEmployeeId && actorId && this.prisma.employeeProfile?.findFirst) {
      const actorProfile = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: actorId },
        select: { id: true },
      });
      resolvedAssignedEmployeeId = actorProfile?.id ?? undefined;
    }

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
          dateOfBirth: input.dateOfBirth && !Number.isNaN(Date.parse(input.dateOfBirth)) ? new Date(input.dateOfBirth) : null,
          nationality: input.nationality?.trim() || undefined,
          profession:
            input.profession?.trim() && input.profession.trim() !== '__CUSTOM__'
              ? input.profession.trim()
              : undefined,
          country: resolvedCountry,
          city: input.city,
          districtState: input.districtState?.trim() || undefined,
          postalZipCode: input.postalZipCode?.trim() || undefined,
          countryCode: resolvedDialCode,
          phone: savedPhone,
          whatsappSameAsMobile: whatsappSame,
          whatsappCountryCode: whatsappCode,
          whatsappNumber: whatsapp,
          email: input.email,
          passportNumber: input.passportNumber,
          emergencyContactName: input.emergencyContactName,
          emergencyContactPerson: input.emergencyContactPerson,
          emergencyCountryCode: emergencyCode,
          emergencyContactPhone: input.emergencyContactPhone,
          emergencyContactRelation: input.emergencyContactRelation,
          presentAddress: input.presentAddress,
          permanentAddress: input.permanentAddress,
          internalNotes: input.internalNotes,
          assignedBranchId: input.assignedBranchId,
          assignedEmployeeId: resolvedAssignedEmployeeId,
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
              dateOfBirth: app.dateOfBirth && !Number.isNaN(Date.parse(app.dateOfBirth)) ? new Date(app.dateOfBirth) : null,
              gender: app.gender,
              nationality: app.nationality ?? input.nationality,
              passportNumber: app.passportNumber,
              passportExpiry:
                app.passportExpiry && !Number.isNaN(Date.parse(app.passportExpiry))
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
            dateOfBirth: input.dateOfBirth && !Number.isNaN(Date.parse(input.dateOfBirth)) ? new Date(input.dateOfBirth) : null,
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
        const branch =
          (input.assignedBranchId
            ? await tx.branch.findFirst({
                where: { id: input.assignedBranchId, tenantId, deletedAt: null },
              })
            : null) ??
          (await tx.branch.findFirst({
            where: { tenantId, deletedAt: null },
            orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
          }));
        if (branch) {
          const orderToken = randomBytes(3).toString('hex').toUpperCase();
          const caseCode = `FF-APP-${orderToken}`;
          const orderCode = `FF-ORD-${orderToken}`;
          const toDec = (raw?: string) => {
            const num = Number(String(raw ?? '0').replace(/,/g, '').trim());
            return new Prisma.Decimal(Number.isFinite(num) ? num.toFixed(4) : '0');
          };
          const cost = toDec(input.supplierCost);
          let regPrice = toDec(input.regularPrice ?? input.sellingPrice);
          const disc = toDec(input.discount);
          let price = toDec(input.sellingPrice);
          const advance = toDec(input.advancePayment);

          let orderDestination = input.orderDestination || input.country || undefined;
          let detailsJson: Record<string, unknown> = {};

          if ((input.orderCategory || 'TOURIST_VISA') === 'AIR_TICKET' && input.airTicket) {
            const fromMeta = findCountryByNameOrCode(input.airTicket.fromCountry);
            const toMeta = findCountryByNameOrCode(input.airTicket.toCountry);
            if (!fromMeta || !toMeta) {
              throw new BadRequestException(
                'Please select valid Departure and Arrival countries for Air Ticket.',
              );
            }
            if (fromMeta.code === toMeta.code) {
              throw new BadRequestException(
                'Departure and Arrival countries cannot be the same.',
              );
            }
            const ticketType =
              String(input.airTicket.ticketType || '').toUpperCase() === 'RETURN'
                ? 'RETURN'
                : 'ONE_WAY';
            if (ticketType === 'RETURN' && !input.airTicket.returnDate) {
              throw new BadRequestException(
                'Return Date is required for Return Ticket.',
              );
            }
            if (
              ticketType === 'RETURN' &&
              input.airTicket.departureDate &&
              input.airTicket.returnDate &&
              input.airTicket.returnDate < input.airTicket.departureDate
            ) {
              throw new BadRequestException(
                'Return Date cannot be earlier than Departure Date.',
              );
            }
            const activeRoute = await tx.airTicketRoutePrice.findFirst({
              where: {
                tenantId,
                fromCountryCode: fromMeta.code,
                toCountryCode: toMeta.code,
                isActive: true,
              },
            });
            if (!activeRoute) {
              throw new BadRequestException(
                `Air Ticket price is not configured for ${fromMeta.name} → ${toMeta.name}. Please ask Admin to configure it in System Settings → Service Types → Air Ticket.`,
              );
            }
            const authoritativeUnitPrice =
              ticketType === 'RETURN' ? activeRoute.returnPrice : activeRoute.oneWayPrice;
            if (authoritativeUnitPrice.lte(0)) {
              throw new BadRequestException(
                `Configured Air Ticket price for ${fromMeta.name} → ${toMeta.name} is invalid.`,
              );
            }
            // Authoritative server-side pricing: ignore any frontend-supplied regularPrice / sellingPrice
            regPrice = authoritativeUnitPrice;
            price = Prisma.Decimal.max(new Prisma.Decimal(0), regPrice.sub(disc));
            orderDestination = `${fromMeta.name} → ${toMeta.name}`;
            detailsJson = {
              airTicket: {
                routeId: activeRoute.id,
                fromCountryCode: fromMeta.code,
                fromCountry: fromMeta.name,
                toCountryCode: toMeta.code,
                toCountry: toMeta.name,
                ticketType,
                departureDate: input.airTicket.departureDate || null,
                returnDate: ticketType === 'RETURN' ? input.airTicket.returnDate || null : null,
                flightInfo: input.airTicket.flightInfo?.trim() || null,
                snapshotPrice: Number(authoritativeUnitPrice),
                capturedAt: new Date().toISOString(),
              },
            };
          } else if ((input.orderCategory || 'TOURIST_VISA') === 'AIR_TICKET' && !input.airTicket) {
            throw new BadRequestException(
              'Air Ticket route details (Departure, Arrival, Ticket Type) are required.',
            );
          }

          if (cost.lt(0) || regPrice.lt(0) || disc.lt(0) || price.lt(0) || advance.lt(0)) {
            throw new BadRequestException('Service amounts cannot be negative.');
          }
          if (advance.gt(price)) {
            throw new BadRequestException('Advance payment cannot exceed selling price.');
          }
          const profit = price.sub(cost);

          const currencyValidation = validateInvoiceCurrencyDisplay({
            showBdt: input.showBdt,
            showAdditionalCurrency: input.showAdditionalCurrency,
            additionalCurrencyCode: input.additionalCurrencyCode,
            additionalCurrencyAmount: input.additionalCurrencyAmount,
          });
          if (!currencyValidation.valid) {
            throw new BadRequestException(currencyValidation.error);
          }

          const cleanPaymentCategory = (input.paymentCategory ?? '').trim().slice(0, 200);
          if (cleanPaymentCategory) {
            detailsJson.paymentCategory = cleanPaymentCategory;
          }

          const sc = await tx.serviceCase.create({
            data: {
              tenantId,
              companyId: resolvedCompanyId!,
              branchId: branch.id,
              caseCode,
              orderCode,
              customerId: created.id,
              category: input.orderCategory || 'TOURIST_VISA',
              ...(cleanPaymentCategory
                ? { subCategory: cleanPaymentCategory.slice(0, 80) }
                : {}),
              applicationType:
                input.applicationMode === 'MULTIPLE' || createdApplicants.length > 1
                  ? 'MULTIPLE'
                  : 'SINGLE',
              destination: orderDestination,
              status: 'New Application',
              priority: 'NORMAL',
              supplierCost: cost,
              regularPrice: regPrice,
              discount: disc,
              sellingPrice: price,
              advancePayment: advance,
              profitAmount: profit,
              assignedStaffId: input.assignedEmployeeId ?? actorId,
              details: detailsJson as Prisma.InputJsonValue,
            },
          });
          await this.recordCustomCommissionTx(tx, {
            tenantId,
            companyId: resolvedCompanyId!,
            serviceCaseId: sc.id,
            employeeId: input.assignedEmployeeId ?? actorId,
            commissionType: input.commissionType,
            commissionValue: input.commissionValue,
            sellingPrice: price,
            profit,
          });
          await this.recordAutoInvoiceTx(tx, {
            tenantId,
            companyId: resolvedCompanyId!,
            branchId: branch.id,
            serviceCaseId: sc.id,
            actorId,
            regularPrice: regPrice,
            discount: disc,
            sellingPrice: price,
            advancePayment: advance,
            currencyDisplay: currencyValidation.value,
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
      assignedEmployeeId?: string;
    },
  ) {
    const existing = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!existing) throw new NotFoundException('Customer not found');

    const nextPhone = input.phone !== undefined
      ? (input.phone.replace(/\D/g, '') || input.phone.trim())
      : (existing.phone.replace(/\D/g, '') || existing.phone);
    const nextCountryCode = input.countryCode ?? existing.countryCode ?? '+880';
    const nextWhatsappSame =
      input.whatsappSameAsMobile !== undefined
        ? input.whatsappSameAsMobile
        : existing.whatsappSameAsMobile;
    const nextWhatsappNumber = nextWhatsappSame
      ? nextPhone
      : input.whatsappNumber !== undefined
        ? (input.whatsappNumber.replace(/\D/g, '') || undefined)
        : (existing.whatsappNumber ? existing.whatsappNumber.replace(/\D/g, '') || existing.whatsappNumber : undefined);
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
          ? { nationality: input.nationality?.trim() || null }
          : {}),
        ...(input.profession !== undefined
          ? {
              profession:
                input.profession?.trim() && input.profession.trim() !== '__CUSTOM__'
                  ? input.profession.trim()
                  : null,
            }
          : {}),
        ...(input.country !== undefined ? { country: input.country } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.districtState !== undefined ? { districtState: input.districtState?.trim() || null } : {}),
        ...(input.postalZipCode !== undefined ? { postalZipCode: input.postalZipCode?.trim() || null } : {}),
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

    let storageKey: string;
    let photoUrl: string;
    if (process.env.VERCEL) {
      // Vercel Serverless /tmp is ephemeral per container; persist compact image in DB.
      storageKey = 'db-inline';
      photoUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
    } else {
      const tenantDir = path.join(CUSTOMER_PHOTOS_ROOT, tenantId);
      fs.mkdirSync(tenantDir, { recursive: true });
      const fileName = `${customer.id}.${ext}`;
      const fullPath = path.join(tenantDir, fileName);
      fs.writeFileSync(fullPath, buffer);
      storageKey = `${tenantId}/${fileName}`;
      photoUrl = `/api/v1/operations/customers/${customer.id}/photo`;
    }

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

    const scope = resolveResourceScope(user, 'crm');
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
      select: {
        id: true,
        assignedBranchId: true,
        assignedEmployeeId: true,
        photoStorageKey: true,
        photoMimeType: true,
        photoUrl: true,
      },
    });
    if (!customer || (!customer.photoStorageKey && !customer.photoUrl)) {
      throw new NotFoundException('Customer photo not found');
    }
    if (
      scope.enforcedBranchId &&
      customer.assignedBranchId &&
      customer.assignedBranchId !== scope.enforcedBranchId
    ) {
      throw new ForbiddenException('Customer belongs to a different branch.');
    }
    if (scope.ownUserIdOnly) {
      const empProfile = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: scope.ownUserIdOnly },
        select: { id: true },
      });
      const ownIds = Array.from(new Set([scope.ownUserIdOnly, empProfile?.id].filter((v): v is string => Boolean(v))));
      const ownSet = new Set(ownIds);
      const hasOwnCase = await this.prisma.serviceCase.findFirst({
        where: {
          tenantId,
          customerId: customer.id,
          OR: [
            { assignedStaffId: { in: ownIds } },
            { assignedAgentId: { in: ownIds } },
          ],
        },
        select: { id: true },
      });
      if (!ownSet.has(customer.assignedEmployeeId ?? '') && !hasOwnCase) {
        throw new ForbiddenException('You do not have permission to access this customer photo.');
      }
    }

    if (customer.photoUrl && customer.photoUrl.startsWith('data:image/')) {
      const m = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(
        customer.photoUrl,
      );
      if (m) {
        return {
          buffer: Buffer.from(m[2], 'base64'),
          filePath: undefined as string | undefined,
          mimeType: m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase(),
        };
      }
    }

    if (!customer.photoStorageKey) {
      throw new NotFoundException('Customer photo file missing');
    }
    const resolved = path.resolve(CUSTOMER_PHOTOS_ROOT, customer.photoStorageKey);
    if (!resolved.startsWith(CUSTOMER_PHOTOS_ROOT) || !fs.existsSync(resolved)) {
      throw new NotFoundException('Customer photo file missing');
    }

    return {
      buffer: undefined as Buffer | undefined,
      filePath: resolved,
      mimeType: customer.photoMimeType ?? 'image/jpeg',
    };
  }

  async getCustomerWorkspace(
    tenantId: string,
    customerId: string,
    user?: AuthenticatedUser,
  ) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(customerId)) {
      throw new NotFoundException('Customer record not found');
    }
    const scope = resolveResourceScope(user, 'crm');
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
            invoices: { include: { payments: true }, orderBy: { createdAt: 'desc' } },
            statusHistory: { orderBy: { createdAt: 'desc' } },
            passportCustody: { orderBy: { createdAt: 'desc' }, take: 2 },
            applicants: { include: { applicant: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        tickets: { orderBy: { createdAt: 'desc' } },
        leads: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    if (
      scope.enforcedBranchId &&
      customer.assignedBranchId &&
      customer.assignedBranchId !== scope.enforcedBranchId
    ) {
      throw new ForbiddenException('Customer belongs to a different branch.');
    }
    if (scope.ownUserIdOnly) {
      const empProfile = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: scope.ownUserIdOnly },
        select: { id: true },
      });
      const ownSet = new Set([scope.ownUserIdOnly, empProfile?.id].filter((v): v is string => Boolean(v)));
      const isAssignedToSelf =
        (customer.assignedEmployeeId && ownSet.has(customer.assignedEmployeeId)) ||
        customer.serviceCases.some(
          (sc) =>
            (sc.assignedStaffId && ownSet.has(sc.assignedStaffId)) ||
            (sc.assignedAgentId && ownSet.has(sc.assignedAgentId)),
        );
      if (!isAssignedToSelf) {
        throw new ForbiddenException(
          'Access denied: you are not authorized to access this customer record.',
        );
      }
    }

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
      const ep = await this.prisma.employeeProfile.findFirst({
        where: {
          tenantId,
          OR: [
            { id: customer.assignedEmployeeId },
            { userId: customer.assignedEmployeeId },
          ],
        },
        select: { fullName: true },
      });
      if (ep) {
        assignedEmployeeName = ep.fullName;
      } else {
        const emp = await this.prisma.user.findUnique({
          where: { id: customer.assignedEmployeeId },
          select: { username: true },
        });
        assignedEmployeeName = emp ? emp.username : null;
      }
    }

    const resolvedBranchId =
      customer.assignedBranchId ?? customer.serviceCases[0]?.branchId ?? null;
    const allRelatedBranchIds = Array.from(
      new Set(
        [
          resolvedBranchId,
          ...customer.serviceCases.map((sc) => sc.branchId),
          ...customer.serviceCases.flatMap((sc) => sc.invoices.map((inv) => inv.branchId)),
        ].filter((id): id is string => Boolean(id)),
      ),
    );
    const [relatedBranches, branchContacts] = await Promise.all([
      allRelatedBranchIds.length > 0
        ? this.prisma.branch.findMany({
            where: { id: { in: allRelatedBranchIds } },
            select: { id: true, name: true, code: true, address: true, city: true, country: true },
          })
        : Promise.resolve([]),
      getBranchContactMap(this.prisma, tenantId),
    ]);
    const relatedBranchMap = new Map(
      relatedBranches.map((b) => {
        const contact = branchContacts.get(b.id);
        return [
          b.id,
          {
            ...b,
            phone: contact?.phone ?? null,
            email: contact?.email ?? null,
          },
        ];
      }),
    );
    const branch = resolvedBranchId ? relatedBranchMap.get(resolvedBranchId) ?? null : null;

    const caseIds = customer.serviceCases.map((s) => s.id);
    const [documents, communications, auditTimeline] = await Promise.all([
      this.prisma.documentRecord.findMany({
        where: {
          tenantId,
          isTrashed: false,
          OR: [
            { ownerType: 'CUSTOMER', ownerId: customer.id },
            ...(caseIds.length > 0
              ? [{ ownerType: 'SERVICE_CASE', ownerId: { in: caseIds } }]
              : []),
          ],
        },
        orderBy: [{ createdAt: 'desc' }],
      }),
      this.prisma.communicationLog.findMany({
        where: { tenantId, customerId: customer.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.auditLog.findMany({
        where: {
          tenantId,
          entityId: { in: [customer.id, ...caseIds] },
        },
        orderBy: { createdAt: 'desc' },
        take: 80,
      }),
    ]);

    const allowMedical = canViewSensitiveMedical(user);
    const safeServiceCases = customer.serviceCases.map((sc) => ({
      ...sc,
      branch: relatedBranchMap.get(sc.branchId) ?? branch,
      invoices: sc.invoices.map((inv) => ({
        ...inv,
        branch: relatedBranchMap.get(inv.branchId) ?? relatedBranchMap.get(sc.branchId) ?? branch,
      })),
      internalNotes:
        sc.category === 'FOREIGN_MEDICAL' && !allowMedical
          ? '[Restricted Medical Record]'
          : sc.internalNotes,
    }));

    let totalInvoiced = 0;
    let totalPaid = 0;
    for (const sc of customer.serviceCases) {
      if (sc.invoices.length > 0) {
        for (const inv of sc.invoices) {
          if (!inv.isCancelled && inv.status !== 'REFUNDED') {
            totalInvoiced += Number(inv.totalAmount || 0);
            totalPaid += Number(inv.paidAmount || 0);
          }
        }
      } else {
        totalInvoiced += Number(sc.sellingPrice || 0);
        totalPaid += Number(sc.advancePayment || 0);
      }
    }

    return {
      ...customer,
      serviceCases: safeServiceCases,
      barcodeCode,
      assignedEmployeeName,
      branchName: branch?.name ?? null,
      branchCode: branch?.code ?? null,
      branchAddress: branch?.address ?? null,
      branchCity: branch?.city ?? null,
      branchCountry: branch?.country ?? null,
      branchPhone: branch?.phone ?? null,
      branchEmail: branch?.email ?? null,
      documents: allowMedical
        ? documents
        : documents.filter((d) => !d.documentType.toUpperCase().includes('MEDICAL')),
      communications,
      auditTimeline,
      financialSummary: {
        totalInvoiced,
        totalPaid,
        outstandingDue: Math.max(0, totalInvoiced - totalPaid),
      },
    };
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
          ? { nationality: input.nationality?.trim() || null }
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
      airTicket?: {
        fromCountry: string;
        toCountry: string;
        ticketType: 'ONE_WAY' | 'RETURN';
        departureDate?: string;
        returnDate?: string;
        flightInfo?: string;
      };
    },
  ) {
    let companyId = input.companyId;
    let branchId = input.branchId;
    if (!companyId || !branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: { tenantId, deletedAt: null },
        orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
      });
      if (!branch) throw new NotFoundException('No branch configured for tenant');
      companyId = companyId ?? branch.companyId;
      branchId = branchId ?? branch.id;
    }

    const toDec = (raw?: string) => {
      const num = Number(String(raw ?? '0').replace(/,/g, '').trim());
      return new Prisma.Decimal(Number.isFinite(num) ? num.toFixed(4) : '0');
    };
    const cost = toDec(input.supplierCost);
    let regPrice = toDec(input.regularPrice ?? input.sellingPrice);
    const disc = toDec(input.discount);
    let price = toDec(input.sellingPrice);
    const advance = toDec(input.advancePayment);
    let nextDestination = input.destination;
    let nextDetails: Record<string, unknown> = { ...(input.details ?? {}) };

    if (input.category === 'AIR_TICKET' && input.airTicket) {
      const fromMeta = findCountryByNameOrCode(input.airTicket.fromCountry);
      const toMeta = findCountryByNameOrCode(input.airTicket.toCountry);
      if (!fromMeta || !toMeta) {
        throw new BadRequestException(
          'Please select valid Departure and Arrival countries for Air Ticket.',
        );
      }
      if (fromMeta.code === toMeta.code) {
        throw new BadRequestException(
          'Departure and Arrival countries cannot be the same.',
        );
      }
      const ticketType =
        String(input.airTicket.ticketType || '').toUpperCase() === 'RETURN'
          ? 'RETURN'
          : 'ONE_WAY';
      if (ticketType === 'RETURN' && !input.airTicket.returnDate) {
        throw new BadRequestException('Return Date is required for Return Ticket.');
      }
      if (
        ticketType === 'RETURN' &&
        input.airTicket.departureDate &&
        input.airTicket.returnDate &&
        input.airTicket.returnDate < input.airTicket.departureDate
      ) {
        throw new BadRequestException(
          'Return Date cannot be earlier than Departure Date.',
        );
      }
      const activeRoute = await this.prisma.airTicketRoutePrice.findFirst({
        where: {
          tenantId,
          fromCountryCode: fromMeta.code,
          toCountryCode: toMeta.code,
          isActive: true,
        },
      });
      if (!activeRoute) {
        throw new BadRequestException(
          `Air Ticket price is not configured for ${fromMeta.name} → ${toMeta.name}.`,
        );
      }
      const authoritativeUnitPrice =
        ticketType === 'RETURN' ? activeRoute.returnPrice : activeRoute.oneWayPrice;
      regPrice = authoritativeUnitPrice;
      price = Prisma.Decimal.max(new Prisma.Decimal(0), regPrice.sub(disc));
      nextDestination = `${fromMeta.name} → ${toMeta.name}`;
      nextDetails = {
        ...nextDetails,
        airTicket: {
          routeId: activeRoute.id,
          fromCountryCode: fromMeta.code,
          fromCountry: fromMeta.name,
          toCountryCode: toMeta.code,
          toCountry: toMeta.name,
          ticketType,
          departureDate: input.airTicket.departureDate || null,
          returnDate: ticketType === 'RETURN' ? input.airTicket.returnDate || null : null,
          flightInfo: input.airTicket.flightInfo?.trim() || null,
          snapshotPrice: Number(authoritativeUnitPrice),
          capturedAt: new Date().toISOString(),
        },
      };
    }

    if (cost.lt(0) || regPrice.lt(0) || disc.lt(0) || price.lt(0) || advance.lt(0)) {
      throw new BadRequestException('Service amounts cannot be negative.');
    }
    if (advance.gt(price)) {
      throw new BadRequestException('Advance payment cannot exceed selling price.');
    }
    const profit = price.sub(cost);

    const cleanPaymentCategory = (input.paymentCategory ?? input.subCategory ?? '')
      .trim()
      .slice(0, 200);
    if (cleanPaymentCategory) {
      nextDetails = { ...nextDetails, paymentCategory: cleanPaymentCategory };
    }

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
          subCategory: cleanPaymentCategory
            ? cleanPaymentCategory.slice(0, 80)
            : input.subCategory,
          applicationType: input.applicationType ?? 'SINGLE',
          destination: nextDestination,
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
          assignedStaffId: input.assignedEmployeeId ?? input.assignedStaffId ?? actorId,
          assignedAgentId: input.assignedAgentId,
          internalNotes: input.internalNotes,
          details: nextDetails as Prisma.InputJsonValue,
        },
      });

      await this.recordCustomCommissionTx(tx, {
        tenantId,
        companyId: companyId!,
        serviceCaseId: created.id,
        employeeId: input.assignedEmployeeId ?? input.assignedStaffId ?? actorId,
        commissionType: input.commissionType,
        commissionValue: input.commissionValue,
        sellingPrice: price,
        profit,
      });

      const currencyValidation = validateInvoiceCurrencyDisplay({
        showBdt: input.showBdt,
        showAdditionalCurrency: input.showAdditionalCurrency,
        additionalCurrencyCode: input.additionalCurrencyCode,
        additionalCurrencyAmount: input.additionalCurrencyAmount,
      });
      if (!currencyValidation.valid) {
        throw new BadRequestException(currencyValidation.error);
      }

      await this.recordAutoInvoiceTx(tx, {
        tenantId,
        companyId: companyId!,
        branchId: branchId!,
        serviceCaseId: created.id,
        actorId,
        regularPrice: regPrice,
        discount: disc,
        sellingPrice: price,
        advancePayment: advance,
        currencyDisplay: currencyValidation.value,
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

  private async recordAutoInvoiceTx(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      companyId: string;
      branchId: string;
      serviceCaseId: string;
      actorId?: string;
      regularPrice: Prisma.Decimal;
      discount: Prisma.Decimal;
      sellingPrice: Prisma.Decimal;
      advancePayment: Prisma.Decimal;
      currencyDisplay?: NormalizedInvoiceCurrencyDisplay;
    },
  ) {
    const hasDisplayOnlyCurrency = Boolean(params.currencyDisplay?.showAdditionalCurrency);
    if (params.sellingPrice.lte(0) && !hasDisplayOnlyCurrency) return null;
    const sub = params.regularPrice.gt(0) ? params.regularPrice : params.sellingPrice;
    const disc = params.discount.gt(0)
      ? params.discount
      : sub.gt(params.sellingPrice)
        ? sub.sub(params.sellingPrice)
        : new Prisma.Decimal(0);
    const total = params.sellingPrice;
    const paid = params.advancePayment.gte(0) ? params.advancePayment : new Prisma.Decimal(0);
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    let invPrefix = 'FF-INV';
    if ((tx as any).systemSetting?.findUnique) {
      try {
        const cfgSetting = await tx.systemSetting.findUnique({
          where: {
            tenantId_settingKey: {
              tenantId: params.tenantId,
              settingKey: 'BRANCH_CUSTOM_CONFIGS',
            },
          },
        });
        const map = (cfgSetting?.valueJson ?? {}) as Record<string, { customInvoicePrefix?: string }>;
        const customPrefix = map[params.branchId]?.customInvoicePrefix?.trim();
        if (customPrefix) {
          invPrefix = customPrefix.toUpperCase();
        }
      } catch {
        // Fallback to FF-INV if setting lookup unavailable
      }
    }
    const invoiceNumber = `${invPrefix}-${new Date().getFullYear()}-${suffix}`;

    const createdInvoice = await tx.invoice.create({
      data: {
        tenantId: params.tenantId,
        companyId: params.companyId,
        branchId: params.branchId,
        invoiceNumber,
        invoiceType: 'MAIN',
        serviceCaseId: params.serviceCaseId,
        subtotal: sub,
        discount: disc,
        taxAmount: new Prisma.Decimal(0),
        totalAmount: total,
        paidAmount: paid,
        currency: 'BDT',
        showBdt: params.currencyDisplay?.showBdt ?? true,
        showAdditionalCurrency: params.currencyDisplay?.showAdditionalCurrency ?? false,
        additionalCurrencyCode: params.currencyDisplay?.additionalCurrencyCode ?? null,
        additionalCurrencyAmount:
          params.currencyDisplay?.additionalCurrencyAmount !== null &&
          params.currencyDisplay?.additionalCurrencyAmount !== undefined
            ? new Prisma.Decimal(params.currencyDisplay.additionalCurrencyAmount)
            : null,
        status:
          total.gt(0) && paid.gte(total)
            ? 'PAID'
            : paid.gt(0)
              ? 'PARTIALLY_PAID'
              : 'ISSUED',
        consultantName: 'Fly Foreign Desk',
        ceoName: 'CEO — Fly Foreign',
        officeAdminName: 'Office Admin / Authority',
        qrVerifyToken: randomUUID(),
        issuedAt: new Date(),
      },
    });

    if (paid.gt(0)) {
      await tx.payment.create({
        data: {
          tenantId: params.tenantId,
          companyId: params.companyId,
          invoiceId: createdInvoice.id,
          idempotencyKey: `ADV-${createdInvoice.id}`,
          method: 'CASH',
          amount: paid,
          currency: 'BDT',
          exchangeRate: new Prisma.Decimal('1'),
          referenceNo: 'Initial Advance on Registration',
          receivedById: params.actorId || params.tenantId,
        },
      });
    }

    return createdInvoice;
  }

  async publicTrackCase(code: string, phoneQuery?: string) {
    const cleanCode = (code || '').trim().toUpperCase();
    if (!cleanCode) {
      throw new BadRequestException('Please enter your Application or Order ID.');
    }

    const sc = await this.prisma.serviceCase.findFirst({
      where: {
        OR: [
          { caseCode: cleanCode },
          { orderCode: cleanCode },
          { customer: { customerCode: cleanCode } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        customer: {
          select: { fullName: true, customerCode: true, phone: true },
        },
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            newStatus: true,
            customerVisibleNote: true,
            description: true,
            createdAt: true,
          },
        },
        invoices: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            invoiceNumber: true,
            totalAmount: true,
            paidAmount: true,
            status: true,
            qrVerifyToken: true,
          },
        },
      },
    });

    if (!sc) {
      throw new NotFoundException('No application found matching that ID.');
    }

    const haveDigits = (sc.customer?.phone || '').replace(/\D/g, '');
    const wantDigits = phoneQuery ? phoneQuery.replace(/\D/g, '').slice(-4) : '';
    if (wantDigits.length > 0 && wantDigits.length < 4) {
      throw new ForbiddenException('Please enter all last 4 digits of the registered phone number.');
    }
    if (wantDigits.length >= 4 && !haveDigits.endsWith(wantDigits)) {
      throw new ForbiddenException('Phone verification digits do not match.');
    }
    const phoneVerified = wantDigits.length >= 4 && haveDigits.endsWith(wantDigits);

    const rawName = sc.customer?.fullName ?? 'Valued Client';
    const maskedName = rawName
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => (part.length <= 1 ? '*' : `${part[0]}${'*'.repeat(Math.min(4, part.length - 1))}`))
      .join(' ');

    const selling = Number(sc.sellingPrice) || 0;
    const inv = sc.invoices[0];
    const paid = inv ? Number(inv.paidAmount) : Number(sc.advancePayment) || 0;
    const total = inv ? Number(inv.totalAmount) : selling;

    return {
      caseCode: sc.caseCode,
      orderCode: sc.orderCode,
      category: sc.category,
      destination: sc.destination,
      applicationType: sc.applicationType,
      status: sc.status,
      createdAt: sc.createdAt,
      updatedAt: sc.updatedAt,
      requiresPhoneVerification: !phoneVerified,
      clientName: phoneVerified ? rawName : maskedName,
      customerCode: sc.customer?.customerCode ?? null,
      billing: phoneVerified
        ? {
            invoiceNumber: inv?.invoiceNumber ?? null,
            totalAmount: total,
            paidAmount: paid,
            dueAmount: Math.max(0, total - paid),
            status: inv?.status ?? (paid >= total && total > 0 ? 'PAID' : 'PENDING'),
            qrVerifyToken: inv?.qrVerifyToken ?? null,
          }
        : null,
      timeline: sc.statusHistory.map((h) => ({
        id: h.id,
        status: h.newStatus,
        note: h.customerVisibleNote || h.description || null,
        at: h.createdAt,
      })),
    };
  }

  private async recordCustomCommissionTx(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      companyId: string;
      serviceCaseId: string;
      employeeId?: string;
      commissionType?: 'NONE' | 'FIXED' | 'PERCENT_SELLING' | 'PERCENT_MARGIN';
      commissionValue?: string;
      sellingPrice: Prisma.Decimal;
      profit: Prisma.Decimal;
    },
  ) {
    if (!params.employeeId || !params.commissionType || params.commissionType === 'NONE') {
      return null;
    }
    const valNum = Number(String(params.commissionValue ?? '0').replace(/,/g, '').trim());
    const val = new Prisma.Decimal(Number.isFinite(valNum) ? valNum.toFixed(4) : '0');
    if (val.lte(0)) return null;

    const emp = await tx.employeeProfile.findFirst({
      where: { id: params.employeeId, tenantId: params.tenantId },
      select: { id: true },
    });
    if (!emp) return null;

    let baseAmount = params.sellingPrice;
    let commissionAmt = val;

    if (params.commissionType === 'PERCENT_SELLING') {
      baseAmount = params.sellingPrice;
      commissionAmt = baseAmount.mul(val).div(100);
    } else if (params.commissionType === 'PERCENT_MARGIN') {
      baseAmount = params.profit.gt(0) ? params.profit : new Prisma.Decimal(0);
      commissionAmt = baseAmount.mul(val).div(100);
    }

    if (commissionAmt.lte(0)) return null;

    return tx.commissionSnapshot.create({
      data: {
        tenantId: params.tenantId,
        companyId: params.companyId,
        serviceCaseId: params.serviceCaseId,
        beneficiaryId: emp.id,
        policyVersion: 1,
        baseAmount,
        commissionAmt,
        status: 'APPROVED',
      },
    });
  }

  async updateCasePricing(
    tenantId: string,
    actorId: string,
    caseId: string,
    input: {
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
    const existing = await this.prisma.serviceCase.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!existing) throw new NotFoundException('Service file not found');

    const cost = new Prisma.Decimal(input.supplierCost ?? existing.supplierCost.toString());
    const regPrice = new Prisma.Decimal(input.regularPrice ?? input.sellingPrice ?? '0');
    const disc = new Prisma.Decimal(input.discount ?? '0');
    const price = new Prisma.Decimal(input.sellingPrice ?? '0');
    const advance = new Prisma.Decimal(input.advancePayment ?? existing.advancePayment.toString());
    if (cost.lt(0) || regPrice.lt(0) || disc.lt(0) || price.lt(0) || advance.lt(0)) {
      throw new BadRequestException('Pricing amounts cannot be negative.');
    }
    if (advance.gt(price)) {
      throw new BadRequestException('Advance payment cannot exceed selling price.');
    }
    const profit = price.sub(cost);

    const updated = await this.prisma.$transaction(async (tx) => {
      const sc = await tx.serviceCase.update({
        where: { id: existing.id },
        data: {
          supplierCost: cost,
          regularPrice: regPrice,
          discount: disc,
          sellingPrice: price,
          advancePayment: advance,
          profitAmount: profit,
          ...(input.assignedEmployeeId ? { assignedStaffId: input.assignedEmployeeId } : {}),
        },
      });

      const createdCommission = await this.recordCustomCommissionTx(tx, {
        tenantId,
        companyId: existing.companyId,
        serviceCaseId: existing.id,
        employeeId: input.assignedEmployeeId,
        commissionType: input.commissionType,
        commissionValue: input.commissionValue,
        sellingPrice: price,
        profit,
      });
      if (createdCommission) {
        // Replace the previous approved (unsettled) commission instead of stacking duplicates.
        await tx.commissionSnapshot.updateMany({
          where: {
            tenantId,
            serviceCaseId: existing.id,
            status: 'APPROVED',
            id: { not: createdCommission.id },
          },
          data: { status: 'VOIDED' },
        });
      }

      const linkedInvs = await tx.invoice.findMany({
        where: { serviceCaseId: existing.id, tenantId, isCancelled: false },
        orderBy: { createdAt: 'asc' },
      });
      const mainInv =
        linkedInvs.find((i) => i.invoiceType === 'MAIN') ??
        (linkedInvs.length === 1 ? linkedInvs[0] : null);
      if (mainInv) {
        const nextInvPaid =
          input.advancePayment !== undefined ? advance : mainInv.paidAmount;
        const nextInvStatus =
          nextInvPaid.gte(price) && price.gt(0)
            ? 'PAID'
            : nextInvPaid.gt(0)
              ? 'PARTIALLY_PAID'
              : 'ISSUED';
        await tx.invoice.update({
          where: { id: mainInv.id },
          data: {
            subtotal: regPrice,
            discount: disc,
            totalAmount: price,
            paidAmount: nextInvPaid,
            status: nextInvStatus,
          },
        });
      }

      return sc;
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'SERVICE_CASE_PRICING_UPDATED',
      entityType: 'ServiceCase',
      entityId: existing.id,
      afterJson: {
        sellingPrice: price.toString(),
        supplierCost: cost.toString(),
        profitAmount: profit.toString(),
      },
    });

    return updated;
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

  findReceivedPhotoUrl(
    tenantId: string,
    caseId: string,
    barcodeCode: string | null | undefined,
  ): string | null {
    if (!barcodeCode) return null;
    const dir = path.join(CUSTOMER_PHOTOS_ROOT, tenantId, 'custody');
    for (const ext of ['jpg', 'png', 'webp']) {
      const fname = `${barcodeCode}-received.${ext}`;
      if (fs.existsSync(path.join(dir, fname))) {
        return `/api/v1/operations/cases/${caseId}/custody-photo/${fname}`;
      }
    }
    return null;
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
      receivedPhotoDataUrl?: string;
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

    const existing = await this.prisma.physicalDocumentCustody.findFirst({
      where: { tenantId, serviceCaseId: serviceCase.id },
      orderBy: { createdAt: 'desc' },
    });

    const barcodeCode =
      existing?.barcodeCode ||
      `FF-DOC-${randomBytes(4).toString('hex').toUpperCase()}`;

    const dir = path.join(CUSTOMER_PHOTOS_ROOT, tenantId, 'custody');
    let receivedPhotoUrl = this.findReceivedPhotoUrl(
      tenantId,
      serviceCase.id,
      barcodeCode,
    );
    if (input.receivedPhotoDataUrl) {
      const m = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(
        input.receivedPhotoDataUrl.trim(),
      );
      if (!m) {
        throw new BadRequestException('Received passport picture must be JPEG, PNG, or WEBP.');
      }
      const buf = Buffer.from(m[2], 'base64');
      if (buf.length > 5 * 1024 * 1024) {
        throw new BadRequestException('Received passport picture must be 5 MB or smaller.');
      }
      fs.mkdirSync(dir, { recursive: true });
      // Remove any prior received photo with a different extension
      for (const oldExt of ['jpg', 'png', 'webp']) {
        const oldPath = path.join(dir, `${barcodeCode}-received.${oldExt}`);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }
      const ext = m[1].includes('png') ? 'png' : m[1].includes('webp') ? 'webp' : 'jpg';
      const fname = `${barcodeCode}-received.${ext}`;
      fs.writeFileSync(path.join(dir, fname), buf);
      receivedPhotoUrl = `/api/v1/operations/cases/${serviceCase.id}/custody-photo/${fname}`;
    }

    let deliveryPhotoUrl: string | undefined =
      existing?.deliveryPhotoUrl ?? undefined;
    if (input.deliveryPhotoDataUrl) {
      const m = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(
        input.deliveryPhotoDataUrl.trim(),
      );
      if (!m) {
        throw new BadRequestException('Delivery picture must be JPEG, PNG, or WEBP.');
      }
      const buf = Buffer.from(m[2], 'base64');
      if (buf.length > 5 * 1024 * 1024) {
        throw new BadRequestException('Delivery picture must be 5 MB or smaller.');
      }
      fs.mkdirSync(dir, { recursive: true });
      const ext = m[1].includes('png') ? 'png' : m[1].includes('webp') ? 'webp' : 'jpg';
      const fname = `${barcodeCode}-delivered.${ext}`;
      fs.writeFileSync(path.join(dir, fname), buf);
      deliveryPhotoUrl = `/api/v1/operations/cases/${serviceCase.id}/custody-photo/${fname}`;
    }

    const custodyPayload = {
      applicantName: input.applicantName,
      passportNumber: input.passportNumber,
      passportReceived: input.passportReceived,
      docsReceivedInOffice: input.docsReceivedInOffice,
      officeHoldsPassport: input.officeHoldsPassport,
      officeHoldsDocs: input.officeHoldsDocs,
      deliveryRequired: input.deliveryRequired,
      receivedDate:
        input.passportReceived || input.docsReceivedInOffice
          ? existing?.receivedDate ?? new Date()
          : existing?.receivedDate ?? null,
      receivedById:
        input.passportReceived || input.docsReceivedInOffice
          ? existing?.receivedById ?? actorId
          : existing?.receivedById ?? null,
      deliveredDate: input.markDelivered
        ? existing?.deliveredDate ?? new Date()
        : null,
      deliveredById: input.markDelivered
        ? existing?.deliveredById ?? actorId
        : null,
      deliveryMethod: input.deliveryMethod,
      deliveryAddress: input.deliveryAddress,
      deliveryPhotoUrl,
      receiverName: input.receiverName,
      receiverPhone: input.receiverPhone,
      barcodeCode,
      internalRemarks: input.internalRemarks,
    };

    const custody = existing
      ? await this.prisma.physicalDocumentCustody.update({
          where: { id: existing.id },
          data: custodyPayload,
        })
      : await this.prisma.physicalDocumentCustody.create({
          data: {
            tenantId,
            serviceCaseId: serviceCase.id,
            ...custodyPayload,
          },
        });

    // Synchronize ServiceCase status with Passport Custody delivery state
    const currentStatusNorm = (serviceCase.status ?? '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '_');
    const isTerminalExcluded = ['CANCELLED', 'REJECTED', 'REFUNDED'].includes(
      currentStatusNorm,
    );

    if (input.markDelivered && currentStatusNorm !== 'DELIVERED' && !isTerminalExcluded) {
      await this.prisma.$transaction([
        this.prisma.serviceCase.update({
          where: { id: serviceCase.id },
          data: { status: 'DELIVERED' },
        }),
        this.prisma.applicationStatusHistory.create({
          data: {
            tenantId,
            serviceCaseId: serviceCase.id,
            previousStatus: serviceCase.status,
            newStatus: 'DELIVERED',
            updatedById: actorId,
            description: `Passport delivered (${input.deliveryMethod || 'OFFICE_PICKUP'})`,
            customerVisibleNote: 'Passport delivered to client.',
          },
        }),
      ]);
    } else if (!input.markDelivered && currentStatusNorm === 'DELIVERED') {
      await this.prisma.$transaction([
        this.prisma.serviceCase.update({
          where: { id: serviceCase.id },
          data: { status: 'PASSPORT_READY_FOR_DELIVERY' },
        }),
        this.prisma.applicationStatusHistory.create({
          data: {
            tenantId,
            serviceCaseId: serviceCase.id,
            previousStatus: serviceCase.status,
            newStatus: 'PASSPORT_READY_FOR_DELIVERY',
            updatedById: actorId,
            description: 'Passport returned to office custody',
            customerVisibleNote: 'Passport is back in office custody.',
          },
        }),
      ]);
    }

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'PASSPORT_CUSTODY_RECORDED',
      entityType: 'PhysicalDocumentCustody',
      entityId: custody.id,
      afterJson: {
        barcodeCode,
        passportReceived: input.passportReceived,
        markDelivered: input.markDelivered,
      },
    });

    return { ...custody, receivedPhotoUrl };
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
      applicantId?: string;
      changeReason?: string;
      expiresAt?: string;
      maxSizeMb?: number;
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
    const claimedMime = match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');

    const cleanDocType = input.documentType.trim().slice(0, 200);
    const baseDocName = cleanDocType.includes(' — ')
      ? cleanDocType.split(' — ').slice(1).join(' — ').trim()
      : cleanDocType;

    // Look up matching DocumentTemplate for dynamic size & format rules (category-scoped first)
    const matchingTemplate =
      (await this.prisma.documentTemplate.findFirst({
        where: {
          tenantId,
          category: { code: serviceCase.category },
          name: { equals: baseDocName, mode: 'insensitive' },
        },
      })) ??
      (await this.prisma.documentTemplate.findFirst({
        where: {
          tenantId,
          name: { equals: baseDocName, mode: 'insensitive' },
        },
      }));
    const allowedMb = Math.min(
      50,
      Math.max(1, Number(input.maxSizeMb ?? matchingTemplate?.maxSizeMb ?? 2)),
    );
    const allowedFormats =
      matchingTemplate?.allowedFormats || 'PDF,JPG,JPEG,PNG,WEBP';

    if (buffer.length > allowedMb * 1024 * 1024) {
      throw new BadRequestException(
        `Document upload size (${(buffer.length / (1024 * 1024)).toFixed(2)} MB) exceeds the permitted ${allowedMb} MB limit.`,
      );
    }

    // Validate actual binary magic-byte signature, MIME, and extension
    const { detectedMime } = validateBinaryFileSignature(
      buffer,
      input.fileName,
      claimedMime,
      allowedFormats,
    );

    const docsDir = path.resolve(
      UPLOAD_BASE_DIR,
      'uploads',
      'documents',
      tenantId,
      serviceCase.id,
    );
    fs.mkdirSync(docsDir, { recursive: true });

    // Version Chain: never overwrite previous version on disk or in DB
    const latestPrev = await this.prisma.documentRecord.findFirst({
      where: {
        tenantId,
        ownerType: 'SERVICE_CASE',
        ownerId: serviceCase.id,
        documentType: cleanDocType,
        applicantId: input.applicantId ?? null,
        isTrashed: false,
      },
      orderBy: { version: 'desc' },
    });

    const nextVersion = latestPrev ? latestPrev.version + 1 : 1;
    const safeName = `v${nextVersion}-${Date.now()}-${path
      .basename(input.fileName)
      .replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    fs.writeFileSync(path.join(docsDir, safeName), buffer);

    const doc = await this.prisma.$transaction(async (tx) => {
      if (latestPrev) {
        await tx.documentRecord.updateMany({
          where: {
            tenantId,
            ownerType: 'SERVICE_CASE',
            ownerId: serviceCase.id,
            documentType: cleanDocType,
            applicantId: input.applicantId ?? null,
          },
          data: { isCurrentVersion: false },
        });
      }

      return tx.documentRecord.create({
        data: {
          tenantId,
          companyId: serviceCase.companyId,
          ownerType: 'SERVICE_CASE',
          ownerId: serviceCase.id,
          documentType: cleanDocType,
          fileName: input.fileName,
          mimeType: detectedMime,
          fileSizeBytes: buffer.length,
          storageKey: `${tenantId}/${serviceCase.id}/${safeName}`,
          version: nextVersion,
          previousVersionId: latestPrev?.id ?? null,
          changeReason:
            input.changeReason ??
            (latestPrev ? `Replaced v${latestPrev.version}` : 'Initial upload'),
          reviewStatus: 'UPLOADED',
          applicantId: input.applicantId ?? null,
          isCurrentVersion: true,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          uploadedById: actorId,
        },
      });
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: latestPrev ? 'CASE_DOCUMENT_NEW_VERSION' : 'CASE_DOCUMENT_UPLOADED',
      entityType: 'DocumentRecord',
      entityId: doc.id,
      afterJson: {
        serviceCaseId: serviceCase.id,
        documentType: input.documentType,
        version: nextVersion,
        previousVersionId: latestPrev?.id ?? null,
        fileSizeBytes: buffer.length,
        detectedMime,
      },
    });

    return doc;
  }

  async listCaseDocuments(
    tenantId: string,
    caseId: string,
    includeHistory = true,
  ) {
    return this.prisma.documentRecord.findMany({
      where: {
        tenantId,
        ownerType: 'SERVICE_CASE',
        ownerId: caseId,
        isTrashed: false,
        ...(includeHistory ? {} : { isCurrentVersion: true }),
      },
      orderBy: [{ documentType: 'asc' }, { version: 'desc' }],
    });
  }

  async bulkAssignCustomers(
    tenantId: string,
    actorId: string,
    input: {
      customerIds: string[];
      assignedEmployeeId?: string;
      assignedBranchId?: string;
    },
  ) {
    if (!input.customerIds || input.customerIds.length === 0) {
      throw new BadRequestException('Select at least one customer to assign.');
    }
    const data: Prisma.CustomerUpdateManyMutationInput = {};
    if (input.assignedEmployeeId) data.assignedEmployeeId = input.assignedEmployeeId;
    if (input.assignedBranchId) data.assignedBranchId = input.assignedBranchId;

    const updated = await this.prisma.customer.updateMany({
      where: { tenantId, id: { in: input.customerIds } },
      data,
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOMERS_BULK_ASSIGNED',
      entityType: 'Customer',
      afterJson: {
        count: updated.count,
        assignedEmployeeId: input.assignedEmployeeId,
        assignedBranchId: input.assignedBranchId,
      },
    });

    return { updatedCount: updated.count };
  }

  async mergeDuplicateCustomers(
    tenantId: string,
    actorId: string,
    targetCustomerId: string,
    sourceDuplicateCustomerId: string,
    reason?: string,
  ) {
    if (targetCustomerId === sourceDuplicateCustomerId) {
      throw new BadRequestException('Cannot merge a customer record into itself.');
    }
    const [target, source] = await Promise.all([
      this.prisma.customer.findFirst({ where: { id: targetCustomerId, tenantId } }),
      this.prisma.customer.findFirst({
        where: { id: sourceDuplicateCustomerId, tenantId },
      }),
    ]);
    if (!target || !source) {
      throw new NotFoundException('Target or source customer record not found.');
    }

    await this.prisma.$transaction([
      this.prisma.serviceCase.updateMany({
        where: { tenantId, customerId: source.id },
        data: { customerId: target.id },
      }),
      this.prisma.applicant.updateMany({
        where: { tenantId, customerId: source.id, relationship: { not: 'Self' } },
        data: { customerId: target.id },
      }),
      this.prisma.lead.updateMany({
        where: { tenantId, customerId: source.id },
        data: { customerId: target.id },
      }),
      this.prisma.supportTicket.updateMany({
        where: { tenantId, customerId: source.id },
        data: { customerId: target.id },
      }),
      this.prisma.communicationLog.updateMany({
        where: { tenantId, customerId: source.id },
        data: { customerId: target.id },
      }),
      this.prisma.documentRecord.updateMany({
        where: { tenantId, ownerType: 'CUSTOMER', ownerId: source.id },
        data: { ownerId: target.id },
      }),
      this.prisma.customer.update({
        where: { id: source.id },
        data: {
          status: 'MERGED_ARCHIVED',
          internalNotes: `${source.internalNotes ?? ''}\n[MERGED INTO ${target.customerCode} on ${new Date().toISOString()}] ${reason ?? ''}`.trim(),
        },
      }),
    ]);

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOMER_DUPLICATE_MERGED',
      entityType: 'Customer',
      entityId: target.id,
      beforeJson: { sourceId: source.id, sourceCode: source.customerCode },
      afterJson: { targetId: target.id, targetCode: target.customerCode, reason },
    });

    return {
      mergedIntoId: target.id,
      mergedIntoCode: target.customerCode,
      archivedSourceCode: source.customerCode,
    };
  }

  async addCommunicationLog(
    tenantId: string,
    actorId: string,
    customerId: string,
    input: { channel: string; summary: string },
  ) {
    if (!input.summary || !input.summary.trim()) {
      throw new BadRequestException('Communication summary cannot be empty.');
    }
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const log = await this.prisma.communicationLog.create({
      data: {
        tenantId,
        customerId: customer.id,
        channel: (input.channel || 'NOTE').toUpperCase(),
        summary: input.summary.trim(),
        loggedById: actorId,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOMER_COMMUNICATION_LOGGED',
      entityType: 'Customer',
      entityId: customer.id,
      afterJson: { channel: log.channel },
    });

    return log;
  }

  async listCaseTasks(tenantId: string, caseId: string) {
    return this.prisma.applicationTask.findMany({
      where: { tenantId, serviceCaseId: caseId },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async createCaseTask(
    tenantId: string,
    actorId: string,
    caseId: string,
    input: { title: string; assignedEmployeeId?: string; dueDate?: string },
  ) {
    if (!input.title || !input.title.trim()) {
      throw new BadRequestException('Task title is required.');
    }
    return this.prisma.applicationTask.create({
      data: {
        tenantId,
        serviceCaseId: caseId,
        title: input.title.trim(),
        assignedEmployeeId: input.assignedEmployeeId || actorId,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        status: 'PENDING',
        createdById: actorId,
      },
    });
  }

  async toggleCaseTask(tenantId: string, caseId: string, taskId: string) {
    const existing = await this.prisma.applicationTask.findFirst({
      where: { id: taskId, serviceCaseId: caseId, tenantId },
    });
    if (!existing) throw new NotFoundException('Task not found');
    return this.prisma.applicationTask.update({
      where: { id: existing.id },
      data: { status: existing.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED' },
    });
  }

  async deleteCaseDocument(
    tenantId: string,
    actorId: string,
    caseId: string,
    docId: string,
  ) {
    const doc = await this.prisma.documentRecord.findFirst({
      where: {
        id: docId,
        tenantId,
        ownerType: 'SERVICE_CASE',
        ownerId: caseId,
        isTrashed: false,
      },
    });
    if (!doc) throw new NotFoundException('Document not found');

    await this.prisma.documentRecord.update({
      where: { id: doc.id },
      data: { isTrashed: true },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CASE_DOCUMENT_REMOVED',
      entityType: 'DocumentRecord',
      entityId: doc.id,
      afterJson: { caseId, documentType: doc.documentType, fileName: doc.fileName },
    });

    return { ok: true, id: doc.id };
  }

  async deleteCase(tenantId: string, actorId: string, caseId: string) {
    const existing = await this.prisma.serviceCase.findFirst({
      where: { id: caseId, tenantId },
      include: { _count: { select: { invoices: true, commissions: true } } },
    });
    if (!existing) throw new NotFoundException('Service file not found');

    if (existing._count.invoices > 0 || existing._count.commissions > 0) {
      throw new BadRequestException(
        'Cannot delete a service file with linked invoices or commissions.',
      );
    }

    await this.prisma.$transaction([
      this.prisma.applicationTask.deleteMany({
        where: { tenantId, serviceCaseId: existing.id },
      }),
      this.prisma.applicationApplicant.deleteMany({
        where: { serviceCaseId: existing.id },
      }),
      this.prisma.applicationStatusHistory.deleteMany({
        where: { serviceCaseId: existing.id },
      }),
      this.prisma.physicalDocumentCustody.deleteMany({
        where: { serviceCaseId: existing.id },
      }),
      this.prisma.documentRecord.updateMany({
        where: { tenantId, ownerType: 'SERVICE_CASE', ownerId: existing.id },
        data: { isTrashed: true },
      }),
      this.prisma.serviceCase.delete({
        where: { id: existing.id },
      }),
    ]);

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'SERVICE_CASE_DELETED',
      entityType: 'ServiceCase',
      entityId: existing.id,
      afterJson: {
        caseCode: existing.caseCode,
        orderCode: existing.orderCode,
        category: existing.category,
      },
    });

    return { ok: true, id: existing.id };
  }
}
