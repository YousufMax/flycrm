import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  NormalizedInvoiceCurrencyDisplay,
  PermissionAction,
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
import { RecordPassportCustodyDto } from './dto/record-passport-custody.dto';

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

  /**
   * Resolves a candidate EmployeeProfile.id OR User.id into an authoritative EmployeeProfile.id.
   * Prevents User.id from leaking into assignedEmployeeId / assignedStaffId / commission beneficiaryId.
   */
  private async resolveEmployeeProfileId(
    tenantId: string,
    candidateId?: string | null,
  ): Promise<string | undefined> {
    const clean = candidateId?.trim();
    if (!clean) return undefined;
    if (!this.prisma.employeeProfile?.findFirst) return clean;
    const emp = await this.prisma.employeeProfile.findFirst({
      where: {
        tenantId,
        OR: [{ id: clean }, { userId: clean }],
      },
      select: { id: true },
    });
    return emp?.id ?? undefined;
  }

  private async resolveOwnIdentityIds(
    tenantId: string,
    userId: string,
  ): Promise<string[]> {
    if (!this.prisma.employeeProfile?.findFirst) return [userId];
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { tenantId, userId },
      select: { id: true },
    });
    return Array.from(new Set([userId, ...(emp ? [emp.id] : [])]));
  }

  private async assertCustomerScope(
    tenantId: string,
    user: AuthenticatedUser | undefined,
    customer: {
      id: string;
      assignedBranchId?: string | null;
      assignedEmployeeId?: string | null;
    },
    resource: 'crm' | 'travel_ops' = 'crm',
  ) {
    if (!user) return;
    const scope = resolveResourceScope(user, resource);
    if (
      scope.enforcedBranchId &&
      customer.assignedBranchId &&
      customer.assignedBranchId !== scope.enforcedBranchId
    ) {
      throw new ForbiddenException('Access denied: customer belongs to a different branch.');
    }
    if (scope.ownUserIdOnly) {
      const ownIds = await this.resolveOwnIdentityIds(tenantId, scope.ownUserIdOnly);
      const ownSet = new Set(ownIds);
      if (customer.assignedEmployeeId && ownSet.has(customer.assignedEmployeeId)) {
        return;
      }
      const hasOwnCase = this.prisma.serviceCase?.findFirst
        ? await this.prisma.serviceCase.findFirst({
            where: {
              tenantId,
              customerId: customer.id,
              OR: [
                { assignedStaffId: { in: ownIds } },
                { assignedAgentId: { in: ownIds } },
              ],
            },
            select: { id: true },
          })
        : null;
      if (!hasOwnCase) {
        throw new ForbiddenException(
          'Access denied: you are not authorized to access this customer record.',
        );
      }
    }
  }

  private async assertCaseScope(
    tenantId: string,
    user: AuthenticatedUser | undefined,
    serviceCase: {
      branchId: string;
      assignedStaffId?: string | null;
      assignedAgentId?: string | null;
    },
    resource: 'travel_ops' | 'crm' = 'travel_ops',
  ) {
    if (!user) return;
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
      const ownIds = await this.resolveOwnIdentityIds(tenantId, scope.ownUserIdOnly);
      const ownSet = new Set(ownIds);
      const isAssigned =
        (serviceCase.assignedStaffId && ownSet.has(serviceCase.assignedStaffId)) ||
        (serviceCase.assignedAgentId && ownSet.has(serviceCase.assignedAgentId));
      if (!isAssigned) {
        throw new ForbiddenException(
          'Access denied: you are not assigned to this application.',
        );
      }
    }
  }

  private parseOptionalDate(raw: string | null | undefined, fieldLabel: string): Date | null {
    if (raw === null || raw === undefined || String(raw).trim() === '') {
      return null;
    }
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`Invalid date value for ${fieldLabel}.`);
    }
    return parsed;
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

    const andClauses: Prisma.CustomerWhereInput[] = [];
    const baseScopeClauses: Prisma.CustomerWhereInput[] = [];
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
      const branchClause: Prisma.CustomerWhereInput = {
        OR: [
          { assignedBranchId: scope.enforcedBranchId },
          { serviceCases: { some: { branchId: scope.enforcedBranchId } } },
        ],
      };
      andClauses.push(branchClause);
      baseScopeClauses.push(branchClause);
    }
    let ownIds: string[] | undefined;
    if (scope.ownUserIdOnly) {
      ownIds = await this.resolveOwnIdentityIds(tenantId, scope.ownUserIdOnly);
      const ownClause: Prisma.CustomerWhereInput = {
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
      };
      andClauses.push(ownClause);
      baseScopeClauses.push(ownClause);
    }
    if (query.applicationType && query.applicationType !== 'ALL') {
      const appTypeFilter =
        query.applicationType === 'MULTIPLE'
          ? { in: ['MULTIPLE', 'FAMILY', 'GROUP'] }
          : query.applicationType;
      andClauses.push({
        serviceCases: {
          some: { applicationType: appTypeFilter },
        },
      });
    }
    if (query.dateFrom || query.dateTo) {
      const parsedFrom = query.dateFrom ? this.parseOptionalDate(query.dateFrom, 'dateFrom') : null;
      const parsedTo = query.dateTo
        ? this.parseOptionalDate(`${query.dateTo}T23:59:59.999Z`, 'dateTo')
        : null;
      where.createdAt = {
        ...(parsedFrom ? { gte: parsedFrom } : {}),
        ...(parsedTo ? { lte: parsedTo } : {}),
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
        { passportNumber: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        {
          applicants: {
            some: {
              OR: [
                { fullName: { contains: q, mode: 'insensitive' } },
                { passportNumber: { contains: q, mode: 'insensitive' } },
                { applicantCode: { contains: q, mode: 'insensitive' } },
              ],
            },
          },
        },
        {
          serviceCases: {
            some: {
              OR: [
                { orderCode: { contains: q, mode: 'insensitive' } },
                { caseCode: { contains: q, mode: 'insensitive' } },
                {
                  passportCustody: {
                    some: {
                      OR: [
                        { barcodeCode: { contains: q, mode: 'insensitive' } },
                        { passportNumber: { contains: q, mode: 'insensitive' } },
                      ],
                    },
                  },
                },
              ],
            },
          },
        },
      ];
      andClauses.push({ OR: searchClauses });
    }
    if (andClauses.length > 0) {
      where.AND = andClauses;
    }

    const baseStatsWhere: Prisma.CustomerWhereInput = {
      tenantId,
      status: { not: 'MERGED_ARCHIVED' },
      ...(baseScopeClauses.length > 0 ? { AND: baseScopeClauses } : {}),
      ...(where.createdAt ? { createdAt: where.createdAt } : {}),
    };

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
                select: {
                  totalAmount: true,
                  paidAmount: true,
                  status: true,
                  isCancelled: true,
                },
              },
              passportCustody: {
                orderBy: { createdAt: 'desc' },
                take: 10,
                select: {
                  id: true,
                  applicantId: true,
                  applicantName: true,
                  barcodeCode: true,
                  passportNumber: true,
                  officeHoldsPassport: true,
                  officeHoldsDocs: true,
                  heldCategories: true,
                  submittedByName: true,
                  receivedByName: true,
                  receivedPhotoUrl: true,
                  deliveredDate: true,
                  deliveryMethod: true,
                  deliveryAddress: true,
                  deliveryPhotoUrl: true,
                  receiverName: true,
                  receiverPhone: true,
                  internalRemarks: true,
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
        where: baseStatsWhere,
      }),
      this.prisma.customer.count({
        where: {
          ...baseStatsWhere,
          customerType: 'EXISTING',
        },
      }),
      this.prisma.customer.count({
        where: {
          ...baseStatsWhere,
          customerType: 'NEW',
        },
      }),
      this.prisma.applicant.count({
        where: {
          tenantId,
          customer: baseStatsWhere,
        },
      }),
      this.prisma.serviceCase.count({
        where: {
          tenantId,
          applicationType: 'SINGLE',
          customer: { status: { not: 'MERGED_ARCHIVED' } },
          ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
          ...(ownIds
            ? {
                OR: [
                  { assignedStaffId: { in: ownIds } },
                  { assignedAgentId: { in: ownIds } },
                ],
              }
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
          customer: { status: { not: 'MERGED_ARCHIVED' } },
          ...(scope.enforcedBranchId ? { branchId: scope.enforcedBranchId } : {}),
          ...(ownIds
            ? {
                OR: [
                  { assignedStaffId: { in: ownIds } },
                  { assignedAgentId: { in: ownIds } },
                ],
              }
            : {}),
          ...(where.createdAt
            ? { createdAt: where.createdAt as Prisma.DateTimeFilter<'ServiceCase'> }
            : {}),
        },
      }),
      this.prisma.customer.findMany({
        where: baseStatsWhere,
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
        select: {
          id: true,
          name: true,
          code: true,
          address: true,
          city: true,
          country: true,
          isActive: true,
          deletedAt: true,
        },
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      }),
    ]);

    const [usedCustBranchRows, usedCaseBranchRows] = await Promise.all([
      this.prisma.customer.findMany({
        where: {
          tenantId,
          status: { not: 'MERGED_ARCHIVED' },
          assignedBranchId: { not: null },
        },
        distinct: ['assignedBranchId'],
        select: { assignedBranchId: true },
      }),
      this.prisma.serviceCase.findMany({
        where: {
          tenantId,
          customer: { status: { not: 'MERGED_ARCHIVED' } },
        },
        distinct: ['branchId'],
        select: { branchId: true },
      }),
    ]);
    const referencedBranchIds = new Set<string>([
      ...usedCustBranchRows
        .map((r) => r.assignedBranchId)
        .filter((x): x is string => Boolean(x)),
      ...usedCaseBranchRows.map((r) => r.branchId),
    ]);
    const availableBranches = branches
      .filter((b) => (b.isActive && !b.deletedAt) || referencedBranchIds.has(b.id))
      .map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
        isActive: Boolean(b.isActive && !b.deletedAt),
      }));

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
      let hasRefundedInvoice = false;
      const categoriesSet = new Set<string>();
      for (const sc of c.serviceCases) {
        categoriesSet.add(sc.category);
        if (sc.status === 'CANCELLED') continue;
        if (sc.invoices && sc.invoices.length > 0) {
          for (const inv of sc.invoices) {
            if (inv.status === 'REFUNDED') {
              hasRefundedInvoice = true;
            }
            if (!inv.isCancelled && inv.status !== 'REFUNDED' && inv.status !== 'CANCELLED') {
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
      const allCustodyDelivered =
        Boolean(latestSc?.passportCustody?.length) &&
        latestSc!.passportCustody.every((pc) => Boolean(pc.deliveredDate));
      const latestApplicationStatus =
        allCustodyDelivered &&
        !['DELIVERED', 'APPROVED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'REFUNDED'].includes(
          latestNorm,
        )
          ? 'DELIVERED'
          : latestRawStatus;

      return {
        ...c,
        serviceCases: c.serviceCases.map((sc) => ({
          ...sc,
          passportCustody: (sc.passportCustody ?? []).map((pc) => ({
            ...pc,
            receivedPhotoUrl:
              pc.receivedPhotoUrl ??
              this.findReceivedPhotoUrl(tenantId, sc.id, pc.barcodeCode),
          })),
        })),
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
        hasRefundedInvoice,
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
      availableBranches,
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
    user?: AuthenticatedUser,
  ) {
    const cleanFullName = (input.fullName ?? '').trim();
    const cleanPhone = (input.phone ?? '').replace(/\D/g, '');
    const rawPhoneTrimmed = (input.phone ?? '').trim();
    if (!cleanFullName) {
      throw new BadRequestException('Customer full name is required.');
    }
    if (!cleanPhone && !rawPhoneTrimmed) {
      throw new BadRequestException('Customer phone number is required.');
    }

    const scope = resolveResourceScope(user, 'crm', input.assignedBranchId);
    const requestedBranchId = scope.enforcedBranchId ?? input.assignedBranchId;
    const cleanEmail = input.email?.trim() || undefined;
    const cleanPassport = input.passportNumber?.trim() || undefined;

    // Duplicate detection by phone, email, or passport (never auto-merges; ignores MERGED_ARCHIVED)
    const duplicates = await this.prisma.customer.findMany({
      where: {
        tenantId,
        status: { not: 'MERGED_ARCHIVED' },
        OR: [
          { phone: cleanPhone || rawPhoneTrimmed },
          ...(rawPhoneTrimmed && rawPhoneTrimmed !== cleanPhone ? [{ phone: rawPhoneTrimmed }] : []),
          ...(cleanEmail ? [{ email: { equals: cleanEmail, mode: 'insensitive' as const } }] : []),
          ...(cleanPassport
            ? [{ passportNumber: { equals: cleanPassport, mode: 'insensitive' as const } }]
            : []),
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

    // Resolve branch (authoritative country defaults + consistent Customer & ServiceCase branchId)
    let resolvedBranch: { id: string; companyId?: string; country?: string | null } | null = null;
    if (requestedBranchId && this.prisma.branch?.findFirst) {
      resolvedBranch = await this.prisma.branch.findFirst({
        where: { id: requestedBranchId, tenantId, deletedAt: null },
        select: { id: true, companyId: true, country: true },
      });
    }
    if (!resolvedBranch && this.prisma.branch?.findFirst) {
      resolvedBranch = await this.prisma.branch.findFirst({
        where: { tenantId, deletedAt: null },
        orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
        select: { id: true, companyId: true, country: true },
      });
    }
    const branchCountryMeta = findCountryByNameOrCode(resolvedBranch?.country);
    const finalBranchId = resolvedBranch?.id ?? requestedBranchId;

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

    const resolvedAssignedEmployeeId =
      (await this.resolveEmployeeProfileId(tenantId, input.assignedEmployeeId)) ??
      (await this.resolveEmployeeProfileId(tenantId, actorId));
    const resolvedCaseStaffId = resolvedAssignedEmployeeId ?? undefined;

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
          firstName: input.firstName?.trim() || undefined,
          lastName: input.lastName?.trim() || undefined,
          fullName: cleanFullName,
          gender: input.gender,
          dateOfBirth: input.dateOfBirth && !Number.isNaN(Date.parse(input.dateOfBirth)) ? new Date(input.dateOfBirth) : null,
          nationality: input.nationality?.trim() || undefined,
          profession:
            input.profession?.trim() && input.profession.trim() !== '__CUSTOM__'
              ? input.profession.trim()
              : undefined,
          country: resolvedCountry,
          city: input.city?.trim() || undefined,
          districtState: input.districtState?.trim() || undefined,
          postalZipCode: input.postalZipCode?.trim() || undefined,
          countryCode: resolvedDialCode,
          phone: savedPhone,
          whatsappSameAsMobile: whatsappSame,
          whatsappCountryCode: whatsappCode,
          whatsappNumber: whatsapp,
          email: cleanEmail,
          passportNumber: cleanPassport,
          emergencyContactName: input.emergencyContactName,
          emergencyContactPerson: input.emergencyContactPerson,
          emergencyCountryCode: emergencyCode,
          emergencyContactPhone: input.emergencyContactPhone,
          emergencyContactRelation: input.emergencyContactRelation,
          presentAddress: input.presentAddress,
          permanentAddress: input.permanentAddress,
          internalNotes: input.internalNotes,
          assignedBranchId: finalBranchId,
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
              passportNumber: app.passportNumber?.trim() || undefined,
              passportExpiry:
                app.passportExpiry && !Number.isNaN(Date.parse(app.passportExpiry))
                  ? new Date(app.passportExpiry)
                  : null,
              countryCode: app.countryCode ?? resolvedDialCode,
              phone: app.phone,
              email: app.email?.trim() || undefined,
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
            firstName: input.firstName?.trim() || undefined,
            lastName: input.lastName?.trim() || undefined,
            fullName: cleanFullName,
            relationship: 'Self',
            dateOfBirth: input.dateOfBirth && !Number.isNaN(Date.parse(input.dateOfBirth)) ? new Date(input.dateOfBirth) : null,
            gender: input.gender,
            nationality: input.nationality,
            passportNumber: cleanPassport,
            countryCode: resolvedDialCode,
            phone: savedPhone,
            email: cleanEmail,
          },
        });
        createdApplicants.push(selfApplicant);
      }

      let createdOrder: { id: string; caseCode: string; orderCode: string | null } | null = null;
      if (input.createOrder !== false) {
        const branch =
          resolvedBranch ??
          (finalBranchId
            ? await tx.branch.findFirst({
                where: { id: finalBranchId, tenantId, deletedAt: null },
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
          let price =
            input.sellingPrice !== undefined && String(input.sellingPrice).trim() !== ''
              ? toDec(input.sellingPrice)
              : Prisma.Decimal.max(new Prisma.Decimal(0), regPrice.sub(disc));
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
              assignedStaffId: resolvedCaseStaffId ?? null,
              details: detailsJson as Prisma.InputJsonValue,
            },
          });
          await this.recordCustomCommissionTx(tx, {
            tenantId,
            companyId: resolvedCompanyId!,
            serviceCaseId: sc.id,
            employeeId: resolvedCaseStaffId,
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
              assignedEmployeeId: resolvedCaseStaffId ?? null,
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
      city?: string | null;
      districtState?: string;
      postalZipCode?: string;
      countryCode?: string;
      phone?: string;
      whatsappSameAsMobile?: boolean;
      whatsappCountryCode?: string;
      whatsappNumber?: string;
      email?: string | null;
      passportNumber?: string | null;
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
    user?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!existing) throw new NotFoundException('Customer not found');
    await this.assertCustomerScope(tenantId, user, existing, 'crm');

    if (
      input.status !== undefined &&
      !['ACTIVE', 'INACTIVE', 'ARCHIVED'].includes(input.status)
    ) {
      throw new BadRequestException('Invalid customer status.');
    }
    if (
      input.customerType !== undefined &&
      !['NEW', 'EXISTING'].includes(input.customerType)
    ) {
      throw new BadRequestException('Invalid customer type.');
    }
    if (input.fullName !== undefined && !input.fullName.trim()) {
      throw new BadRequestException('Customer full name cannot be empty.');
    }

    const scope = resolveResourceScope(user, 'crm');
    let nextBranchId: string | undefined;
    if (input.assignedBranchId !== undefined && input.assignedBranchId) {
      if (scope.enforcedBranchId && input.assignedBranchId !== scope.enforcedBranchId) {
        throw new ForbiddenException('You cannot move a customer to another branch.');
      }
      const br = await this.prisma.branch.findFirst({
        where: { id: input.assignedBranchId, tenantId, deletedAt: null },
        select: { id: true },
      });
      if (!br) {
        throw new BadRequestException('Selected branch does not exist or is archived.');
      }
      nextBranchId = br.id;
    }

    let nextEmployeeId: string | null | undefined = undefined;
    if (input.assignedEmployeeId !== undefined) {
      if (!input.assignedEmployeeId) {
        nextEmployeeId = null;
      } else {
        const resolvedEmp = await this.resolveEmployeeProfileId(
          tenantId,
          input.assignedEmployeeId,
        );
        if (!resolvedEmp) {
          throw new BadRequestException('Selected assigned employee was not found.');
        }
        nextEmployeeId = resolvedEmp;
      }
    }

    const parsedDob =
      input.dateOfBirth !== undefined
        ? this.parseOptionalDate(input.dateOfBirth, 'dateOfBirth')
        : undefined;

    const nextPhone = input.phone !== undefined
      ? (input.phone.replace(/\D/g, '') || input.phone.trim())
      : (existing.phone.replace(/\D/g, '') || existing.phone);
    if (!nextPhone) {
      throw new BadRequestException('Customer phone number cannot be empty.');
    }
    const nextCountryCode = input.countryCode ?? existing.countryCode ?? '+880';
    const nextWhatsappSame =
      input.whatsappSameAsMobile !== undefined
        ? input.whatsappSameAsMobile
        : existing.whatsappSameAsMobile;
    const nextWhatsappNumber = nextWhatsappSame
      ? nextPhone
      : input.whatsappNumber !== undefined
        ? (input.whatsappNumber.replace(/\D/g, '') || null)
        : (existing.whatsappNumber ? existing.whatsappNumber.replace(/\D/g, '') || existing.whatsappNumber : null);
    const nextWhatsappCode = nextWhatsappSame
      ? nextCountryCode
      : input.whatsappCountryCode ?? existing.whatsappCountryCode ?? '+880';

    const nextBarcode =
      existing.barcodeCode ??
      `FFBC-${randomBytes(3).toString('hex').toUpperCase()}`;

    const nextFullName = input.fullName !== undefined ? input.fullName.trim() : existing.fullName;
    const nextEmail = input.email !== undefined ? input.email?.trim() || null : existing.email;
    const nextCity = input.city !== undefined ? input.city?.trim() || null : existing.city;
    const nextPassport =
      input.passportNumber !== undefined
        ? input.passportNumber?.trim() || null
        : existing.passportNumber;

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.customer.update({
        where: { id: existing.id },
        data: {
          barcodeCode: nextBarcode,
          ...(input.customerType !== undefined
            ? { customerType: input.customerType }
            : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.firstName !== undefined ? { firstName: input.firstName.trim() || null } : {}),
          ...(input.lastName !== undefined ? { lastName: input.lastName.trim() || null } : {}),
          ...(input.fullName !== undefined ? { fullName: nextFullName } : {}),
          ...(input.gender !== undefined ? { gender: input.gender } : {}),
          ...(parsedDob !== undefined ? { dateOfBirth: parsedDob } : {}),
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
          ...(input.city !== undefined ? { city: nextCity } : {}),
          ...(input.districtState !== undefined ? { districtState: input.districtState?.trim() || null } : {}),
          ...(input.postalZipCode !== undefined ? { postalZipCode: input.postalZipCode?.trim() || null } : {}),
          countryCode: nextCountryCode,
          phone: nextPhone,
          whatsappSameAsMobile: nextWhatsappSame,
          whatsappCountryCode: nextWhatsappCode,
          whatsappNumber: nextWhatsappNumber,
          ...(input.email !== undefined ? { email: nextEmail } : {}),
          ...(input.passportNumber !== undefined ? { passportNumber: nextPassport } : {}),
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
          ...(nextBranchId !== undefined ? { assignedBranchId: nextBranchId } : {}),
          ...(nextEmployeeId !== undefined
            ? { assignedEmployeeId: nextEmployeeId }
            : {}),
        },
      });

      // Keep primary Self Applicant synchronized with Customer profile edits
      await tx.applicant.updateMany({
        where: {
          tenantId,
          customerId: existing.id,
          relationship: { equals: 'Self', mode: 'insensitive' },
        },
        data: {
          ...(input.title !== undefined ? { title: saved.title } : {}),
          ...(input.firstName !== undefined ? { firstName: saved.firstName } : {}),
          ...(input.lastName !== undefined ? { lastName: saved.lastName } : {}),
          ...(input.fullName !== undefined ? { fullName: saved.fullName } : {}),
          ...(input.gender !== undefined ? { gender: saved.gender } : {}),
          ...(parsedDob !== undefined ? { dateOfBirth: saved.dateOfBirth } : {}),
          ...(input.nationality !== undefined ? { nationality: saved.nationality } : {}),
          ...(input.passportNumber !== undefined ? { passportNumber: saved.passportNumber } : {}),
          countryCode: saved.countryCode,
          phone: saved.phone,
          ...(input.email !== undefined ? { email: saved.email } : {}),
        },
      });

      return saved;
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOMER_UPDATED',
      entityType: 'Customer',
      entityId: updated.id,
      afterJson: {
        fullName: updated.fullName,
        phone: updated.phone,
        assignedBranchId: updated.assignedBranchId,
        assignedEmployeeId: updated.assignedEmployeeId,
      },
    });

    return updated;
  }

  async setCustomerStatus(
    tenantId: string,
    actorId: string,
    customerId: string,
    status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED',
    user?: AuthenticatedUser,
  ) {
    if (!['ACTIVE', 'INACTIVE', 'ARCHIVED'].includes(status)) {
      throw new BadRequestException('Invalid customer status.');
    }
    const existing = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!existing) throw new NotFoundException('Customer not found');
    await this.assertCustomerScope(tenantId, user, existing, 'crm');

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

  async findCustomerByBarcode(
    tenantId: string,
    code: string,
    user?: AuthenticatedUser,
  ) {
    const clean = code.trim();
    const customer = await this.prisma.customer.findFirst({
      where: {
        tenantId,
        status: { not: 'MERGED_ARCHIVED' },
        OR: [
          { barcodeCode: { equals: clean, mode: 'insensitive' } },
          { customerCode: { equals: clean, mode: 'insensitive' } },
          { passportNumber: { equals: clean, mode: 'insensitive' } },
          {
            serviceCases: {
              some: {
                OR: [
                  { caseCode: { equals: clean, mode: 'insensitive' } },
                  { orderCode: { equals: clean, mode: 'insensitive' } },
                  {
                    passportCustody: {
                      some: {
                        OR: [
                          { barcodeCode: { equals: clean, mode: 'insensitive' } },
                          { passportNumber: { equals: clean, mode: 'insensitive' } },
                        ],
                      },
                    },
                  },
                ],
              },
            },
          },
        ],
      },
      include: {
        applicants: { orderBy: { createdAt: 'asc' } },
        serviceCases: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: {
            passportCustody: { orderBy: { createdAt: 'desc' }, take: 10 },
          },
        },
      },
    });
    if (!customer) {
      throw new NotFoundException(`No customer found for barcode ${clean}`);
    }
    await this.assertCustomerScope(tenantId, user, customer, 'crm');
    return customer;
  }

  async uploadCustomerPhoto(
    tenantId: string,
    actorId: string,
    customerId: string,
    dataUrl: string,
    user?: AuthenticatedUser,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    await this.assertCustomerScope(tenantId, user, customer, 'crm');

    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(
      dataUrl.trim(),
    );
    if (!match) {
      throw new BadRequestException(
        'Invalid photo format. Accepted: JPEG, PNG, or WEBP base64 data URL.',
      );
    }

    const claimedMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 5 * 1024 * 1024) {
      throw new BadRequestException('Customer photo must be 5 MB or smaller.');
    }
    const { detectedMime } = validateBinaryFileSignature(
      buffer,
      'customer-photo.jpg',
      claimedMime,
      'JPG,JPEG,PNG,WEBP',
    );
    const mimeType = detectedMime;
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';

    let storageKey: string;
    let photoUrl: string;
    if (process.env.VERCEL) {
      // Vercel Serverless /tmp is ephemeral per container; persist compact image in DB.
      storageKey = 'db-inline';
      photoUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
    } else {
      const tenantDir = path.join(CUSTOMER_PHOTOS_ROOT, tenantId);
      fs.mkdirSync(tenantDir, { recursive: true });
      for (const oldExt of ['jpg', 'png', 'webp']) {
        const oldPath = path.join(tenantDir, `${customer.id}.${oldExt}`);
        if (fs.existsSync(oldPath)) {
          try {
            fs.unlinkSync(oldPath);
          } catch {
            // ignore cleanup failure
          }
        }
      }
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
            passportCustody: { orderBy: { createdAt: 'desc' }, take: 20 },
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
      passportCustody: (sc.passportCustody ?? []).map((pc) => ({
        ...pc,
        receivedPhotoUrl:
          pc.receivedPhotoUrl ??
          this.findReceivedPhotoUrl(tenantId, sc.id, pc.barcodeCode),
      })),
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
    const customerInvIds: string[] = [];
    for (const sc of customer.serviceCases) {
      for (const inv of sc.invoices) {
        customerInvIds.push(inv.id);
      }
      if (sc.status === 'CANCELLED') continue;
      if (sc.invoices.length > 0) {
        for (const inv of sc.invoices) {
          if (!inv.isCancelled && inv.status !== 'REFUNDED' && inv.status !== 'CANCELLED') {
            totalInvoiced += Number(inv.totalAmount || 0);
            totalPaid += Number(inv.paidAmount || 0);
          }
        }
      } else {
        totalInvoiced += Number(sc.sellingPrice || 0);
        totalPaid += Number(sc.advancePayment || 0);
      }
    }

    const refundAgg =
      customerInvIds.length > 0 && this.prisma.creditNote?.aggregate
        ? await this.prisma.creditNote.aggregate({
            where: {
              tenantId,
              invoiceId: { in: customerInvIds },
              kind: 'REFUND',
            },
            _sum: { amount: true },
          })
        : { _sum: { amount: null } };
    const totalRefunded = Number(refundAgg._sum.amount ?? 0);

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
        totalRefunded,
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
    user?: AuthenticatedUser,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    await this.assertCustomerScope(tenantId, user, customer, 'crm');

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
    user?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.applicant.findFirst({
      where: { id: applicantId, customerId, tenantId },
      include: {
        customer: {
          select: { id: true, assignedBranchId: true, assignedEmployeeId: true },
        },
      },
    });
    if (!existing) throw new NotFoundException('Applicant not found');
    if (existing.customer) {
      await this.assertCustomerScope(tenantId, user, existing.customer, 'crm');
    }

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
    user?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.applicant.findFirst({
      where: { id: applicantId, customerId, tenantId },
      include: {
        _count: { select: { applications: true } },
        customer: {
          select: { id: true, assignedBranchId: true, assignedEmployeeId: true },
        },
      },
    });
    if (!existing) throw new NotFoundException('Applicant not found');
    if (existing.customer) {
      await this.assertCustomerScope(tenantId, user, existing.customer, 'crm');
    }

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
    user?: AuthenticatedUser,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: input.customerId, tenantId },
      select: {
        id: true,
        companyId: true,
        status: true,
        customerType: true,
        assignedBranchId: true,
        assignedEmployeeId: true,
        _count: { select: { serviceCases: true } },
      },
    });
    if (!customer || customer.status === 'MERGED_ARCHIVED') {
      throw new NotFoundException('Customer not found or has been merged/archived.');
    }
    await this.assertCustomerScope(tenantId, user, customer, 'travel_ops');

    const scope = resolveResourceScope(user, 'travel_ops', input.branchId);
    let companyId = input.companyId ?? customer.companyId;
    let branchId =
      scope.enforcedBranchId ?? input.branchId ?? customer.assignedBranchId ?? undefined;
    if (branchId) {
      const targetBranch = await this.prisma.branch.findFirst({
        where: { id: branchId, tenantId, deletedAt: null },
        select: { id: true, companyId: true },
      });
      if (!targetBranch) {
        branchId = undefined;
      } else {
        companyId = companyId ?? targetBranch.companyId;
      }
    }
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
    let price =
      input.sellingPrice !== undefined && String(input.sellingPrice).trim() !== ''
        ? toDec(input.sellingPrice)
        : Prisma.Decimal.max(new Prisma.Decimal(0), regPrice.sub(disc));
    const advance = toDec(input.advancePayment);
    let nextDestination = input.destination;
    let nextDetails: Record<string, unknown> = { ...(input.details ?? {}) };

    const detailsAirTicket =
      input.details &&
      typeof input.details === 'object' &&
      !Array.isArray(input.details) &&
      input.details.airTicket &&
      typeof input.details.airTicket === 'object'
        ? (input.details.airTicket as {
            fromCountry?: string;
            toCountry?: string;
            ticketType?: 'ONE_WAY' | 'RETURN';
            departureDate?: string;
            returnDate?: string;
            flightInfo?: string;
          })
        : undefined;
    const resolvedAirTicket = input.airTicket ?? detailsAirTicket;

    if (input.category === 'AIR_TICKET') {
      if (!resolvedAirTicket?.fromCountry || !resolvedAirTicket?.toCountry) {
        throw new BadRequestException(
          'Air Ticket route details (Departure, Arrival, Ticket Type) are required.',
        );
      }
      const fromMeta = findCountryByNameOrCode(resolvedAirTicket.fromCountry);
      const toMeta = findCountryByNameOrCode(resolvedAirTicket.toCountry);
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
        String(resolvedAirTicket.ticketType || '').toUpperCase() === 'RETURN'
          ? 'RETURN'
          : 'ONE_WAY';
      if (ticketType === 'RETURN' && !resolvedAirTicket.returnDate) {
        throw new BadRequestException('Return Date is required for Return Ticket.');
      }
      if (
        ticketType === 'RETURN' &&
        resolvedAirTicket.departureDate &&
        resolvedAirTicket.returnDate &&
        resolvedAirTicket.returnDate < resolvedAirTicket.departureDate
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
      if (authoritativeUnitPrice.lte(0)) {
        throw new BadRequestException(
          `Configured Air Ticket price for ${fromMeta.name} → ${toMeta.name} is invalid.`,
        );
      }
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
          departureDate: resolvedAirTicket.departureDate || null,
          returnDate: ticketType === 'RETURN' ? resolvedAirTicket.returnDate || null : null,
          flightInfo: resolvedAirTicket.flightInfo?.trim() || null,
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

    let validApplicantIds: string[] = [];
    if (input.applicantIds && input.applicantIds.length > 0) {
      const validApps = await this.prisma.applicant.findMany({
        where: {
          tenantId,
          customerId: customer.id,
          id: { in: input.applicantIds },
        },
        select: { id: true },
      });
      validApplicantIds = validApps.map((a) => a.id);
    }

    const resolvedStaffId =
      (await this.resolveEmployeeProfileId(
        tenantId,
        input.assignedEmployeeId ?? input.assignedStaffId,
      )) ??
      (await this.resolveEmployeeProfileId(tenantId, customer.assignedEmployeeId)) ??
      (await this.resolveEmployeeProfileId(tenantId, actorId));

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
          customerId: customer.id,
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
          assignedStaffId: resolvedStaffId ?? null,
          assignedAgentId: input.assignedAgentId,
          internalNotes: input.internalNotes,
          details: nextDetails as Prisma.InputJsonValue,
        },
      });

      // Automatically promote NEW client to EXISTING (Repeat) once they have 2+ applications
      if (customer.customerType === 'NEW' && customer._count.serviceCases >= 1) {
        await tx.customer.update({
          where: { id: customer.id },
          data: { customerType: 'EXISTING' },
        });
      }

      await this.recordCustomCommissionTx(tx, {
        tenantId,
        companyId: companyId!,
        serviceCaseId: created.id,
        employeeId: resolvedStaffId,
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

      if (validApplicantIds.length > 0) {
        await tx.applicationApplicant.createMany({
          data: validApplicantIds.map((applicantId) => ({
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
          assignedEmployeeId: resolvedStaffId ?? null,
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
          {
            passportCustody: {
              some: { barcodeCode: { equals: cleanCode, mode: 'insensitive' } },
            },
          },
        ],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        customer: {
          select: { fullName: true, customerCode: true, phone: true },
        },
        passportCustody: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            barcodeCode: true,
            passportReceived: true,
            officeHoldsPassport: true,
            officeHoldsDocs: true,
            heldCategories: true,
            receivedDate: true,
            deliveredDate: true,
            deliveryMethod: true,
          },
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
          where: { isCancelled: false },
          orderBy: { createdAt: 'desc' },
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
    const activeInvs = sc.invoices.filter((i) => i.status !== 'REFUNDED');
    const inv = activeInvs[0] ?? sc.invoices[0];
    const paid =
      sc.invoices.length > 0
        ? activeInvs.reduce((s, i) => s + Number(i.paidAmount || 0), 0)
        : Number(sc.advancePayment) || 0;
    const total =
      sc.invoices.length > 0
        ? activeInvs.reduce((s, i) => s + Number(i.totalAmount || 0), 0)
        : selling;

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
      passportCustody: (() => {
        const pc = sc.passportCustody?.[0];
        if (!pc) return null;
        const state = pc.deliveredDate
          ? 'DELIVERED'
          : pc.officeHoldsPassport
            ? 'PASSPORT_IN_OFFICE'
            : pc.officeHoldsDocs
              ? 'DOCS_IN_OFFICE'
              : 'NOT_IN_OFFICE';
        return {
          state,
          barcodeCode: pc.barcodeCode,
          officeHoldsPassport: pc.officeHoldsPassport,
          officeHoldsDocs: pc.officeHoldsDocs,
          heldCategories: Array.isArray(pc.heldCategories)
            ? (pc.heldCategories as string[])
            : [],
          receivedDate: pc.receivedDate,
          deliveredDate: pc.deliveredDate,
          deliveryMethod: pc.deliveryMethod,
        };
      })(),
      timeline: sc.statusHistory.map((h) => ({
        id: h.id,
        status: h.newStatus,
        // Strictly return customer-visible notes only; never leak internal staff remarks.
        note: h.customerVisibleNote || null,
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
    user?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.serviceCase.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!existing) throw new NotFoundException('Service file not found');
    await this.assertCaseScope(tenantId, user, existing, 'travel_ops');

    const safeDec = (raw: string | undefined, fallback: Prisma.Decimal, label: string) => {
      if (raw === undefined) return fallback;
      const num = Number(String(raw).replace(/,/g, '').trim());
      if (!Number.isFinite(num)) {
        throw new BadRequestException(`Invalid numeric amount for ${label}.`);
      }
      return new Prisma.Decimal(num.toFixed(4));
    };

    const cost = safeDec(input.supplierCost, existing.supplierCost, 'supplierCost');
    const regPrice = safeDec(
      input.regularPrice ?? input.sellingPrice,
      existing.regularPrice,
      'regularPrice',
    );
    const disc = safeDec(input.discount, new Prisma.Decimal(0), 'discount');
    const price = safeDec(input.sellingPrice, existing.sellingPrice, 'sellingPrice');
    const advance = safeDec(input.advancePayment, existing.advancePayment, 'advancePayment');
    if (cost.lt(0) || regPrice.lt(0) || disc.lt(0) || price.lt(0) || advance.lt(0)) {
      throw new BadRequestException('Pricing amounts cannot be negative.');
    }
    if (advance.gt(price)) {
      throw new BadRequestException('Advance payment cannot exceed selling price.');
    }
    const profit = price.sub(cost);
    const resolvedEmpId = input.assignedEmployeeId
      ? await this.resolveEmployeeProfileId(tenantId, input.assignedEmployeeId)
      : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      const linkedInvs = await tx.invoice.findMany({
        where: {
          serviceCaseId: existing.id,
          tenantId,
          isCancelled: false,
          status: { notIn: ['CANCELLED', 'REFUNDED'] },
        },
        orderBy: { createdAt: 'asc' },
      });
      const mainInv =
        linkedInvs.find((i) => i.invoiceType === 'MAIN') ??
        (linkedInvs.length === 1 ? linkedInvs[0] : null);
      const otherActiveInvs = mainInv
        ? linkedInvs.filter((i) => i.id !== mainInv.id)
        : linkedInvs;
      const otherActivePreTax = otherActiveInvs.reduce(
        (sum, i) => sum.add(Prisma.Decimal.max(new Prisma.Decimal(0), i.totalAmount.sub(i.taxAmount))),
        new Prisma.Decimal(0),
      );
      const totalActivePaid = linkedInvs.reduce(
        (sum, i) => sum.add(i.paidAmount),
        new Prisma.Decimal(0),
      );

      if (mainInv) {
        const mainPreTax = price.sub(otherActivePreTax);
        if (mainPreTax.lt(0)) {
          throw new BadRequestException(
            `Service price (${price.toFixed(2)}) cannot be less than other active invoices (${otherActivePreTax.toFixed(2)}).`,
          );
        }
        const totalWithTax = mainPreTax.add(mainInv.taxAmount);
        if (totalWithTax.lt(mainInv.paidAmount)) {
          throw new BadRequestException(
            `Cannot reduce service price below confirmed paid amount (${mainInv.paidAmount.toFixed(2)}). Please process a refund first.`,
          );
        }
        const nextInvPaid = mainInv.paidAmount;
        const nextInvStatus =
          nextInvPaid.gte(totalWithTax) && totalWithTax.gt(0)
            ? 'PAID'
            : nextInvPaid.gt(0)
              ? 'PARTIALLY_PAID'
              : 'ISSUED';
        const mainReg = Prisma.Decimal.max(mainPreTax, regPrice.sub(otherActivePreTax));
        const mainDisc = Prisma.Decimal.max(new Prisma.Decimal(0), mainReg.sub(mainPreTax));
        await tx.invoice.update({
          where: { id: mainInv.id },
          data: {
            subtotal: mainReg,
            discount: mainDisc,
            totalAmount: totalWithTax,
            status: nextInvStatus,
          },
        });
      }

      const sc = await tx.serviceCase.update({
        where: { id: existing.id },
        data: {
          supplierCost: cost,
          regularPrice: regPrice,
          discount: disc,
          sellingPrice: price,
          // Preserve authoritative paid amount from active invoices when invoices exist
          advancePayment: linkedInvs.length > 0 ? totalActivePaid : advance,
          profitAmount: profit,
          ...(resolvedEmpId ? { assignedStaffId: resolvedEmpId } : {}),
        },
      });

      const createdCommission = await this.recordCustomCommissionTx(tx, {
        tenantId,
        companyId: existing.companyId,
        serviceCaseId: existing.id,
        employeeId: resolvedEmpId ?? existing.assignedStaffId ?? undefined,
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
    user?: AuthenticatedUser,
  ) {
    const cleanStatus = (input.newStatus ?? '').trim();
    if (!cleanStatus) {
      throw new BadRequestException('New status is required.');
    }
    const existing = await this.prisma.serviceCase.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!existing) throw new NotFoundException('Application not found');
    await this.assertCaseScope(tenantId, user, existing, 'travel_ops');

    const resolvedEmpId = input.assignedEmployeeId
      ? await this.resolveEmployeeProfileId(tenantId, input.assignedEmployeeId)
      : undefined;
    const parsedFollowUp = this.parseOptionalDate(input.nextFollowUpAt, 'nextFollowUpAt');
    const isDeliveredStatus =
      cleanStatus.toUpperCase().replace(/\s+/g, '_') === 'DELIVERED';
    const isCancelledStatus =
      cleanStatus.toUpperCase().replace(/\s+/g, '_') === 'CANCELLED';

    const { updated, history } = await this.prisma.$transaction(async (tx) => {
      if (isCancelledStatus) {
        const activeInvs = tx.invoice?.findMany
          ? await tx.invoice.findMany({
              where: {
                tenantId,
                serviceCaseId: existing.id,
                isCancelled: false,
                status: { notIn: ['CANCELLED', 'REFUNDED'] },
              },
              select: { id: true, invoiceNumber: true, paidAmount: true },
            })
          : [];
        const totalConfirmedPaid = activeInvs.reduce(
          (sum, inv) => sum.add(inv.paidAmount),
          new Prisma.Decimal(0),
        );
        if (totalConfirmedPaid.gt(0)) {
          throw new BadRequestException(
            `Cannot cancel application ${existing.caseCode} because it has confirmed payments (${totalConfirmedPaid.toFixed(2)}). Please process a refund first.`,
          );
        }
        if (activeInvs.length > 0 && tx.invoice?.updateMany) {
          await tx.invoice.updateMany({
            where: { id: { in: activeInvs.map((i) => i.id) } },
            data: { isCancelled: true, status: 'CANCELLED' },
          });
        }
        if (tx.commissionSnapshot?.updateMany) {
          await tx.commissionSnapshot.updateMany({
            where: {
              tenantId,
              serviceCaseId: existing.id,
              status: { not: 'SETTLED' },
            },
            data: { status: 'VOIDED' },
          });
        }
      }

      const saved = await tx.serviceCase.update({
        where: { id: existing.id },
        data: {
          status: cleanStatus,
          ...(resolvedEmpId ? { assignedStaffId: resolvedEmpId } : {}),
        },
      });
      const hist = await tx.applicationStatusHistory.create({
        data: {
          tenantId,
          serviceCaseId: existing.id,
          previousStatus: existing.status,
          newStatus: cleanStatus,
          updatedById: actorId,
          assignedEmployeeId: resolvedEmpId ?? existing.assignedStaffId,
          description: input.description,
          internalNotes: input.internalNotes,
          customerVisibleNote: input.customerVisibleNote,
          nextFollowUpAt: parsedFollowUp,
        },
      });
      // Keep Passport Custody synchronized when application is marked DELIVERED
      if (isDeliveredStatus) {
        await tx.physicalDocumentCustody.updateMany({
          where: {
            tenantId,
            serviceCaseId: existing.id,
            deliveredDate: null,
            OR: [{ officeHoldsPassport: true }, { officeHoldsDocs: true }],
          },
          data: {
            officeHoldsPassport: false,
            officeHoldsDocs: false,
            deliveredDate: new Date(),
            deliveredById: actorId,
          },
        });
      }
      return { updated: saved, history: hist };
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'APPLICATION_STATUS_UPDATED',
      entityType: 'ServiceCase',
      entityId: existing.id,
      beforeJson: { status: existing.status },
      afterJson: { status: cleanStatus },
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

  async getBranchCustodyPhotoPolicyMap(
    tenantId: string,
  ): Promise<Map<string, boolean>> {
    const map = new Map<string, boolean>();
    const setting = await this.prisma.systemSetting.findUnique({
      where: {
        tenantId_settingKey: {
          tenantId,
          settingKey: 'BRANCH_CUSTOM_CONFIGS',
        },
      },
    });
    if (
      setting?.valueJson &&
      typeof setting.valueJson === 'object' &&
      !Array.isArray(setting.valueJson)
    ) {
      for (const [branchId, cfg] of Object.entries(
        setting.valueJson as Record<string, { requirePassportCustodyPhoto?: boolean }>,
      )) {
        if (cfg && typeof cfg.requirePassportCustodyPhoto === 'boolean') {
          map.set(branchId, cfg.requirePassportCustodyPhoto);
        }
      }
    }
    return map;
  }

  private async assertCustodyPermissionAndScope(
    tenantId: string,
    user: AuthenticatedUser | undefined,
    serviceCase: {
      branchId: string;
      assignedStaffId?: string | null;
      assignedAgentId?: string | null;
    },
    mode: 'view' | 'write',
  ) {
    if (!user) return;
    if (user.category === UserCategory.CUSTOMER) {
      throw new ForbiddenException(
        'Passport custody records are restricted to authorized office staff.',
      );
    }

    const isPrivileged =
      Boolean(user.isOwnership) || user.category === UserCategory.SUPER_ADMIN;

    if (!isPrivileged) {
      const perms = user.permissions ?? [];
      const hasAction =
        mode === 'write'
          ? perms.some(
              (p) =>
                (p.resource === 'travel_ops' &&
                  (p.action === PermissionAction.EDIT ||
                    p.action === PermissionAction.CREATE)) ||
                (p.resource === 'documents' &&
                  p.action === PermissionAction.CREATE) ||
                p.resource === '*',
            )
          : perms.some(
              (p) =>
                (['travel_ops', 'crm', 'documents'].includes(p.resource) &&
                  p.action === PermissionAction.VIEW) ||
                p.resource === '*',
            );
      if (!hasAction) {
        throw new ForbiddenException(
          mode === 'write'
            ? 'Insufficient permission to update passport custody.'
            : 'Insufficient permission to view passport custody photos.',
        );
      }
    }

    // Pick the resource the user actually holds permissions on for accurate data scoping
    const perms = user.permissions ?? [];
    const scopeResource =
      mode === 'write'
        ? perms.some((p) => p.resource === 'travel_ops')
          ? 'travel_ops'
          : 'documents'
        : perms.some((p) => p.resource === 'travel_ops')
          ? 'travel_ops'
          : perms.some((p) => p.resource === 'crm')
            ? 'crm'
            : 'documents';

    const scope = resolveResourceScope(user, scopeResource);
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
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: scope.ownUserIdOnly },
        select: { id: true },
      });
      const ownSet = new Set(
        [scope.ownUserIdOnly, emp?.id].filter((v): v is string => Boolean(v)),
      );
      const isAssigned =
        (serviceCase.assignedStaffId && ownSet.has(serviceCase.assignedStaffId)) ||
        (serviceCase.assignedAgentId && ownSet.has(serviceCase.assignedAgentId));
      if (!isAssigned) {
        throw new ForbiddenException(
          'Access denied: you are not assigned to this application.',
        );
      }
    }
  }

  private removeDiskCustodyPhotos(
    tenantId: string,
    barcodeCode: string,
    kind: 'received' | 'delivered',
  ) {
    if (process.env.VERCEL) return;
    const dir = path.join(CUSTOMER_PHOTOS_ROOT, tenantId, 'custody');
    for (const oldExt of ['jpg', 'png', 'webp']) {
      const oldPath = path.join(dir, `${barcodeCode}-${kind}.${oldExt}`);
      if (fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  }

  private saveCustodyPhoto(
    tenantId: string,
    serviceCaseId: string,
    barcodeCode: string,
    kind: 'received' | 'delivered',
    dataUrl: string,
    label: string,
  ): string {
    const m = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(
      dataUrl.trim(),
    );
    if (!m) {
      throw new BadRequestException(`${label} must be JPEG, PNG, or WEBP.`);
    }
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 5 * 1024 * 1024) {
      throw new BadRequestException(`${label} must be 5 MB or smaller.`);
    }
    const { detectedMime, detectedExt } = validateBinaryFileSignature(
      buf,
      `${kind}.${m[1].includes('png') ? 'png' : m[1].includes('webp') ? 'webp' : 'jpg'}`,
      m[1],
      'JPG,JPEG,PNG,WEBP',
    );
    const mimeType = detectedMime;

    // On serverless/ephemeral hosting (Vercel), persist compact data URL directly in DB (@db.Text)
    if (process.env.VERCEL) {
      return `data:${mimeType};base64,${buf.toString('base64')}`;
    }

    const dir = path.join(CUSTOMER_PHOTOS_ROOT, tenantId, 'custody');
    fs.mkdirSync(dir, { recursive: true });
    this.removeDiskCustodyPhotos(tenantId, barcodeCode, kind);
    const ext = detectedExt.toLowerCase();
    const fname = `${barcodeCode}-${kind}.${ext}`;
    fs.writeFileSync(path.join(dir, fname), buf);
    return `/api/v1/operations/cases/${serviceCaseId}/custody-photo/${fname}`;
  }

  async upsertPassportCustody(
    tenantId: string,
    actorId: string,
    caseId: string,
    input: RecordPassportCustodyDto,
    user?: AuthenticatedUser,
  ) {
    const serviceCase = await this.prisma.serviceCase.findFirst({
      where: { id: caseId, tenantId },
      include: {
        customer: { select: { id: true, fullName: true, passportNumber: true } },
        applicants: {
          include: {
            applicant: {
              select: { id: true, fullName: true, passportNumber: true },
            },
          },
        },
      },
    });
    if (!serviceCase) throw new NotFoundException('Application not found');

    await this.assertCustodyPermissionAndScope(
      tenantId,
      user,
      serviceCase,
      'write',
    );

    const targetApplicantId = input.applicantId?.trim() || null;
    if (targetApplicantId) {
      const applicantExists = await this.prisma.applicant.findFirst({
        where: {
          id: targetApplicantId,
          tenantId,
          customerId: serviceCase.customerId,
        },
        select: { id: true },
      });
      if (!applicantExists) {
        throw new BadRequestException(
          'Selected applicant does not belong to this client.',
        );
      }
    }

    let existing = targetApplicantId
      ? await this.prisma.physicalDocumentCustody.findFirst({
          where: {
            tenantId,
            serviceCaseId: serviceCase.id,
            applicantId: targetApplicantId,
          },
          orderBy: { createdAt: 'desc' },
        })
      : await this.prisma.physicalDocumentCustody.findFirst({
          where: { tenantId, serviceCaseId: serviceCase.id },
          orderBy: { createdAt: 'desc' },
        });

    // If this is the first applicant selected on a legacy record with applicantId=null, reuse that record instead of duplicating
    if (!existing && targetApplicantId) {
      const legacyNull = await this.prisma.physicalDocumentCustody.findFirst({
        where: {
          tenantId,
          serviceCaseId: serviceCase.id,
          applicantId: null,
        },
        orderBy: { createdAt: 'desc' },
      });
      if (legacyNull) {
        existing = legacyNull;
      }
    }

    const barcodeCode =
      existing?.barcodeCode ||
      `FF-DOC-${randomBytes(4).toString('hex').toUpperCase()}`;

    let receivedPhotoUrl: string | null =
      existing?.receivedPhotoUrl ??
      this.findReceivedPhotoUrl(tenantId, serviceCase.id, barcodeCode);

    if (input.clearReceivedPhoto && !input.receivedPhotoDataUrl) {
      this.removeDiskCustodyPhotos(tenantId, barcodeCode, 'received');
      receivedPhotoUrl = null;
    } else if (input.receivedPhotoDataUrl) {
      receivedPhotoUrl = this.saveCustodyPhoto(
        tenantId,
        serviceCase.id,
        barcodeCode,
        'received',
        input.receivedPhotoDataUrl,
        'Received passport picture',
      );
    }

    let deliveryPhotoUrl: string | null = existing?.deliveryPhotoUrl ?? null;
    if (input.clearDeliveryPhoto && !input.deliveryPhotoDataUrl) {
      this.removeDiskCustodyPhotos(tenantId, barcodeCode, 'delivered');
      deliveryPhotoUrl = null;
    } else if (input.deliveryPhotoDataUrl) {
      deliveryPhotoUrl = this.saveCustodyPhoto(
        tenantId,
        serviceCase.id,
        barcodeCode,
        'delivered',
        input.deliveryPhotoDataUrl,
        'Delivery picture',
      );
    }

    const normalizeHeldCategories = (raw?: unknown): string[] => {
      if (!Array.isArray(raw)) return [];
      const seen = new Set<string>();
      const out: string[] = [];
      for (const item of raw) {
        const trimmed = typeof item === 'string' ? item.trim().slice(0, 80) : '';
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(trimmed);
        if (out.length >= 20) break;
      }
      return out;
    };

    let resolvedHeldCategories: string[];
    let resolvedHoldsPassport: boolean;
    let resolvedHoldsDocs: boolean;

    if (Array.isArray(input.heldCategories)) {
      const normalized = normalizeHeldCategories(input.heldCategories);
      if (input.markDelivered) {
        resolvedHoldsPassport = false;
        resolvedHoldsDocs = false;
        resolvedHeldCategories =
          normalized.length > 0
            ? normalized
            : normalizeHeldCategories(existing?.heldCategories);
      } else {
        resolvedHeldCategories = normalized;
        resolvedHoldsPassport = normalized.some(
          (c) => c.toLowerCase() === 'passport',
        );
        resolvedHoldsDocs = normalized.some(
          (c) => c.toLowerCase() !== 'passport',
        );
      }
    } else {
      resolvedHoldsPassport = input.markDelivered
        ? false
        : input.officeHoldsPassport;
      resolvedHoldsDocs = input.markDelivered ? false : input.officeHoldsDocs;
      const existingCats = normalizeHeldCategories(existing?.heldCategories);
      if (existingCats.length > 0) {
        resolvedHeldCategories = existingCats;
      } else {
        resolvedHeldCategories = [
          ...(input.officeHoldsPassport ? ['Passport'] : []),
          ...(input.officeHoldsDocs ? ['Office Document'] : []),
        ];
      }
    }

    const resolvedPassportReceived =
      input.passportReceived || resolvedHoldsPassport;
    const resolvedDocsReceived =
      input.docsReceivedInOffice || resolvedHoldsDocs;

    // Enforce branch-level requirePassportCustodyPhoto policy when enabled.
    // Only ownership/management roles may invoke skipPhotoPolicy bypass.
    const exceptionReason = input.photoPolicyExceptionReason?.trim() || null;
    const canBypassPhotoPolicy =
      !user ||
      Boolean(user.isOwnership) ||
      ['SUPER_ADMIN', 'CEO', 'MANAGEMENT', 'BRANCH_MANAGER'].includes(user.category);
    if (!(input.skipPhotoPolicy && canBypassPhotoPolicy)) {
      const policyMap = await this.getBranchCustodyPhotoPolicyMap(tenantId);
      const requirePhoto = policyMap.get(serviceCase.branchId) ?? false;
      if (requirePhoto) {
        if (input.markDelivered && !deliveryPhotoUrl && !exceptionReason) {
          throw new BadRequestException(
            'Branch policy requires a delivery proof photo (or an exception reason) to mark passport as delivered.',
          );
        }
        if (
          !input.markDelivered &&
          resolvedHoldsPassport &&
          !receivedPhotoUrl &&
          !exceptionReason
        ) {
          throw new BadRequestException(
            'Branch policy requires a received passport photo (or an exception reason) when holding a passport in office.',
          );
        }
      }
    }

    const cleanPassportNumber = input.passportNumber?.trim() || null;
    const cleanSubmittedBy =
      input.submittedByName !== undefined
        ? input.submittedByName.trim() || null
        : existing?.submittedByName ?? null;
    const cleanReceivedBy =
      input.receivedByName !== undefined
        ? input.receivedByName.trim() || null
        : existing?.receivedByName ?? null;
    const cleanRemarks = (() => {
      const base = input.internalRemarks?.trim() || '';
      if (!exceptionReason) return base || null;
      const tag = `[Photo Policy Exception: ${exceptionReason}]`;
      return base.includes(tag) ? base : base ? `${base}\n${tag}` : tag;
    })();

    const custodyPayload = {
      applicantId: targetApplicantId ?? existing?.applicantId ?? null,
      applicantName: input.applicantName.trim(),
      passportNumber: cleanPassportNumber,
      passportReceived: resolvedPassportReceived,
      docsReceivedInOffice: resolvedDocsReceived,
      officeHoldsPassport: resolvedHoldsPassport,
      officeHoldsDocs: resolvedHoldsDocs,
      heldCategories: resolvedHeldCategories,
      submittedByName: cleanSubmittedBy,
      receivedByName: cleanReceivedBy,
      deliveryRequired: input.deliveryRequired,
      receivedDate:
        resolvedPassportReceived || resolvedDocsReceived
          ? existing?.receivedDate ?? new Date()
          : existing?.receivedDate ?? null,
      receivedById:
        resolvedPassportReceived || resolvedDocsReceived
          ? existing?.receivedById ?? actorId
          : existing?.receivedById ?? null,
      receivedPhotoUrl,
      deliveredDate: input.markDelivered
        ? existing?.deliveredDate ?? new Date()
        : null,
      deliveredById: input.markDelivered
        ? existing?.deliveredById ?? actorId
        : null,
      deliveryMethod: input.deliveryMethod?.trim() || null,
      deliveryAddress: input.deliveryAddress?.trim() || null,
      deliveryPhotoUrl,
      receiverName: input.receiverName?.trim() || null,
      receiverPhone: input.receiverPhone?.trim() || null,
      barcodeCode,
      internalRemarks: cleanRemarks,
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

    // Two-way sync passportNumber back to Applicant / Customer when empty
    if (cleanPassportNumber) {
      if (targetApplicantId) {
        const linked = serviceCase.applicants.find(
          (a) => a.applicantId === targetApplicantId,
        )?.applicant;
        if (!linked?.passportNumber?.trim()) {
          await this.prisma.applicant.updateMany({
            where: {
              id: targetApplicantId,
              tenantId,
              OR: [{ passportNumber: null }, { passportNumber: '' }],
            },
            data: { passportNumber: cleanPassportNumber },
          });
        }
        const isPrimaryApplicant =
          serviceCase.applicants[0]?.applicantId === targetApplicantId ||
          (linked?.fullName ?? '').trim().toLowerCase() ===
            (serviceCase.customer?.fullName ?? '').trim().toLowerCase();
        if (isPrimaryApplicant && !serviceCase.customer?.passportNumber?.trim()) {
          await this.prisma.customer.updateMany({
            where: {
              id: serviceCase.customerId,
              tenantId,
              OR: [{ passportNumber: null }, { passportNumber: '' }],
            },
            data: { passportNumber: cleanPassportNumber },
          });
        }
      } else {
        if (!serviceCase.customer?.passportNumber?.trim()) {
          await this.prisma.customer.updateMany({
            where: {
              id: serviceCase.customerId,
              tenantId,
              OR: [{ passportNumber: null }, { passportNumber: '' }],
            },
            data: { passportNumber: cleanPassportNumber },
          });
        }
        const primaryApplicant = serviceCase.applicants[0]?.applicant;
        if (primaryApplicant && !primaryApplicant.passportNumber?.trim()) {
          await this.prisma.applicant.updateMany({
            where: {
              id: primaryApplicant.id,
              tenantId,
              OR: [{ passportNumber: null }, { passportNumber: '' }],
            },
            data: { passportNumber: cleanPassportNumber },
          });
        }
      }
    }

    // Synchronize ServiceCase status with Passport Custody delivery state
    const allCustodyRecords = await this.prisma.physicalDocumentCustody.findMany({
      where: { tenantId, serviceCaseId: serviceCase.id },
      select: { id: true, deliveredDate: true },
    });
    const allDelivered =
      allCustodyRecords.length > 0 &&
      allCustodyRecords.every((r) => Boolean(r.deliveredDate));

    const currentStatusNorm = (serviceCase.status ?? '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '_');
    const isTerminalExcluded = ['CANCELLED', 'REJECTED', 'REFUNDED'].includes(
      currentStatusNorm,
    );

    if (
      input.markDelivered &&
      allDelivered &&
      currentStatusNorm !== 'DELIVERED' &&
      !isTerminalExcluded
    ) {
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
        serviceCaseId: serviceCase.id,
        applicantId: custody.applicantId,
        barcodeCode,
        passportNumber: cleanPassportNumber,
        passportReceived: resolvedPassportReceived,
        officeHoldsPassport: resolvedHoldsPassport,
        officeHoldsDocs: resolvedHoldsDocs,
        heldCategories: resolvedHeldCategories,
        submittedByName: cleanSubmittedBy,
        receivedByName: cleanReceivedBy,
        deliveryMethod: custody.deliveryMethod,
        markDelivered: Boolean(input.markDelivered),
        ...(exceptionReason ? { photoPolicyExceptionReason: exceptionReason } : {}),
      },
    });

    return { ...custody, receivedPhotoUrl };
  }

  async getCustodyPhotoFile(
    tenantId: string,
    caseId: string,
    fileName: string,
    user?: AuthenticatedUser,
  ): Promise<{ buffer?: Buffer; filePath?: string; mimeType: string }> {
    const serviceCase = await this.prisma.serviceCase.findFirst({
      where: { id: caseId, tenantId },
      select: {
        id: true,
        branchId: true,
        assignedStaffId: true,
        assignedAgentId: true,
      },
    });
    if (!serviceCase) {
      throw new NotFoundException('Application not found');
    }

    await this.assertCustodyPermissionAndScope(
      tenantId,
      user,
      serviceCase,
      'view',
    );

    const clean = path.basename(fileName);
    const custodyRecords = await this.prisma.physicalDocumentCustody.findMany({
      where: { tenantId, serviceCaseId: serviceCase.id },
      select: {
        barcodeCode: true,
        receivedPhotoUrl: true,
        deliveryPhotoUrl: true,
      },
    });

    const matchesCase = custodyRecords.some(
      (pc) =>
        clean.startsWith(`${pc.barcodeCode}-received.`) ||
        clean.startsWith(`${pc.barcodeCode}-delivered.`) ||
        pc.receivedPhotoUrl?.endsWith(`/${clean}`) ||
        pc.deliveryPhotoUrl?.endsWith(`/${clean}`),
    );
    if (!matchesCase) {
      throw new NotFoundException('Custody picture not found for this case');
    }

    // Check inline data URL fallback (Vercel/cloud)
    for (const pc of custodyRecords) {
      const candidate = clean.includes('-received.')
        ? pc.receivedPhotoUrl
        : pc.deliveryPhotoUrl;
      if (candidate?.startsWith('data:image/')) {
        const m = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(
          candidate,
        );
        if (m) {
          return {
            buffer: Buffer.from(m[2], 'base64'),
            mimeType:
              m[1].toLowerCase() === 'image/jpg'
                ? 'image/jpeg'
                : m[1].toLowerCase(),
          };
        }
      }
    }

    const resolved = path.resolve(CUSTOMER_PHOTOS_ROOT, tenantId, 'custody', clean);
    if (!resolved.startsWith(CUSTOMER_PHOTOS_ROOT) || !fs.existsSync(resolved)) {
      throw new NotFoundException('Custody picture not found');
    }
    const ext = path.extname(clean).toLowerCase();
    const mimeType =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg';
    return { filePath: resolved, mimeType };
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
    user?: AuthenticatedUser,
  ) {
    if (!input.customerIds || input.customerIds.length === 0) {
      throw new BadRequestException('Select at least one customer to assign.');
    }
    if (!input.assignedEmployeeId && !input.assignedBranchId) {
      throw new BadRequestException('Select an employee or a branch to assign.');
    }

    const scope = resolveResourceScope(user, 'crm', input.assignedBranchId);
    let resolvedEmpId: string | undefined;
    if (input.assignedEmployeeId) {
      resolvedEmpId = await this.resolveEmployeeProfileId(
        tenantId,
        input.assignedEmployeeId,
      );
      if (!resolvedEmpId) {
        throw new BadRequestException('Selected employee was not found.');
      }
    }

    let resolvedBranchId: string | undefined;
    if (input.assignedBranchId) {
      const br = await this.prisma.branch.findFirst({
        where: { id: input.assignedBranchId, tenantId, deletedAt: null, isActive: true },
        select: { id: true },
      });
      if (!br) {
        throw new BadRequestException('Selected branch does not exist or is inactive.');
      }
      resolvedBranchId = br.id;
    }

    const ownIds = scope.ownUserIdOnly
      ? await this.resolveOwnIdentityIds(tenantId, scope.ownUserIdOnly)
      : undefined;

    const targetWhere: Prisma.CustomerWhereInput = {
      tenantId,
      id: { in: input.customerIds },
      status: { not: 'MERGED_ARCHIVED' },
      ...(scope.enforcedBranchId ? { assignedBranchId: scope.enforcedBranchId } : {}),
      ...(ownIds ? { assignedEmployeeId: { in: ownIds } } : {}),
    };

    const data: Prisma.CustomerUpdateManyMutationInput = {};
    if (resolvedEmpId) data.assignedEmployeeId = resolvedEmpId;
    if (resolvedBranchId) data.assignedBranchId = resolvedBranchId;

    const updatedCount = await this.prisma.$transaction(async (tx) => {
      const matching = await tx.customer.findMany({
        where: targetWhere,
        select: { id: true },
      });
      const validIds = matching.map((c) => c.id);
      if (validIds.length === 0) return 0;

      const updated = await tx.customer.updateMany({
        where: { tenantId, id: { in: validIds } },
        data,
      });

      // Keep open ServiceCases (and their active invoices on branch change) synchronized
      if (resolvedEmpId || resolvedBranchId) {
        const cases = await tx.serviceCase.findMany({
          where: {
            tenantId,
            customerId: { in: validIds },
          },
          select: { id: true },
        });
        const caseIds = cases.map((sc) => sc.id);
        if (caseIds.length > 0) {
          await tx.serviceCase.updateMany({
            where: { tenantId, id: { in: caseIds } },
            data: {
              ...(resolvedEmpId ? { assignedStaffId: resolvedEmpId } : {}),
              ...(resolvedBranchId ? { branchId: resolvedBranchId } : {}),
            },
          });
          if (resolvedBranchId) {
            await tx.invoice.updateMany({
              where: {
                tenantId,
                serviceCaseId: { in: caseIds },
                isCancelled: false,
              },
              data: { branchId: resolvedBranchId },
            });
          }
        }
      }
      return updated.count;
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOMERS_BULK_ASSIGNED',
      entityType: 'Customer',
      afterJson: {
        count: updatedCount,
        assignedEmployeeId: resolvedEmpId,
        assignedBranchId: resolvedBranchId,
      },
    });

    return { updatedCount };
  }

  async mergeDuplicateCustomers(
    tenantId: string,
    actorId: string,
    targetCustomerId: string,
    sourceDuplicateCustomerId: string,
    reason?: string,
    user?: AuthenticatedUser,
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
    await this.assertCustomerScope(tenantId, user, target, 'crm');
    await this.assertCustomerScope(tenantId, user, source, 'crm');
    if (target.status === 'MERGED_ARCHIVED' || source.status === 'MERGED_ARCHIVED') {
      throw new BadRequestException(
        'Cannot merge a customer record that has already been merged and archived.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const [targetSelf, sourceSelf] = await Promise.all([
        tx.applicant.findFirst({
          where: {
            tenantId,
            customerId: target.id,
            relationship: { equals: 'Self', mode: 'insensitive' },
          },
          select: { id: true },
        }),
        tx.applicant.findFirst({
          where: {
            tenantId,
            customerId: source.id,
            relationship: { equals: 'Self', mode: 'insensitive' },
          },
          select: { id: true },
        }),
      ]);

      // Remap ApplicationApplicant and PhysicalDocumentCustody from source Self -> target Self
      if (sourceSelf && targetSelf && sourceSelf.id !== targetSelf.id) {
        const sourceLinks = await tx.applicationApplicant.findMany({
          where: { applicantId: sourceSelf.id },
          select: { id: true, serviceCaseId: true },
        });
        for (const link of sourceLinks) {
          const alreadyLinked = await tx.applicationApplicant.findFirst({
            where: { serviceCaseId: link.serviceCaseId, applicantId: targetSelf.id },
            select: { id: true },
          });
          if (alreadyLinked) {
            await tx.applicationApplicant.delete({ where: { id: link.id } });
          } else {
            await tx.applicationApplicant.update({
              where: { id: link.id },
              data: { applicantId: targetSelf.id },
            });
          }
        }
        await tx.physicalDocumentCustody.updateMany({
          where: { tenantId, applicantId: sourceSelf.id },
          data: { applicantId: targetSelf.id },
        });
      }

      await tx.serviceCase.updateMany({
        where: { tenantId, customerId: source.id },
        data: { customerId: target.id },
      });
      await tx.applicant.updateMany({
        where: {
          tenantId,
          customerId: source.id,
          NOT: { relationship: { equals: 'Self', mode: 'insensitive' } },
        },
        data: { customerId: target.id },
      });
      await tx.lead.updateMany({
        where: { tenantId, customerId: source.id },
        data: { customerId: target.id },
      });
      await tx.supportTicket.updateMany({
        where: { tenantId, customerId: source.id },
        data: { customerId: target.id },
      });
      await tx.communicationLog.updateMany({
        where: { tenantId, customerId: source.id },
        data: { customerId: target.id },
      });
      await tx.documentRecord.updateMany({
        where: { tenantId, ownerType: 'CUSTOMER', ownerId: source.id },
        data: { ownerId: target.id },
      });
      await tx.customer.update({
        where: { id: source.id },
        data: {
          status: 'MERGED_ARCHIVED',
          internalNotes: `${source.internalNotes ?? ''}\n[MERGED INTO ${target.customerCode} on ${new Date().toISOString()}] ${reason ?? ''}`.trim(),
        },
      });

      const mergedCasesCount = await tx.serviceCase.count({
        where: { tenantId, customerId: target.id },
      });
      if (mergedCasesCount > 1 && target.customerType === 'NEW') {
        await tx.customer.update({
          where: { id: target.id },
          data: { customerType: 'EXISTING' },
        });
      }
    });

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
    user?: AuthenticatedUser,
  ) {
    if (!input.summary || !input.summary.trim()) {
      throw new BadRequestException('Communication summary cannot be empty.');
    }
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    await this.assertCustomerScope(tenantId, user, customer, 'crm');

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

    await this.prisma.$transaction(async (tx) => {
      await tx.documentRecord.update({
        where: { id: doc.id },
        data: {
          isTrashed: true,
          isCurrentVersion: false,
          trashedAt: new Date(),
          trashedById: actorId,
        },
      });
      if (doc.isCurrentVersion && doc.previousVersionId) {
        await tx.documentRecord.updateMany({
          where: {
            id: doc.previousVersionId,
            tenantId,
            isTrashed: false,
          },
          data: { isCurrentVersion: true },
        });
      }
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

  private isSuperAdminUser(user?: AuthenticatedUser): boolean {
    if (!user) return false;
    return (
      Boolean(user.isOwnership) ||
      user.category === UserCategory.SUPER_ADMIN ||
      Boolean(user.roleCodes?.includes('SUPER_ADMIN'))
    );
  }

  private buildCaseDeleteReversalDescription(
    originalDescription: string,
    originalEntryNumber: string,
    caseCode: string,
  ): string {
    const leadingTagsMatch = /^(?:\[[^\]]+\]\s*)+/.exec(originalDescription || '');
    const leadingTags = leadingTagsMatch ? leadingTagsMatch[0] : '';
    return `${leadingTags}Reversal of ${originalEntryNumber} — Service file ${caseCode} deleted`;
  }

  async getCaseDeletePreview(
    tenantId: string,
    caseId: string,
    user?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.serviceCase.findFirst({
      where: { id: caseId, tenantId },
      include: {
        customer: {
          select: {
            id: true,
            customerCode: true,
            fullName: true,
            _count: { select: { serviceCases: true } },
          },
        },
        invoices: {
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
            paidAmount: true,
            status: true,
            isCancelled: true,
          },
        },
        commissions: {
          select: {
            id: true,
            commissionAmt: true,
            status: true,
          },
        },
        passportCustody: {
          select: {
            id: true,
            officeHoldsPassport: true,
            officeHoldsDocs: true,
            deliveredDate: true,
          },
        },
      },
    });
    if (!existing) throw new NotFoundException('Service file not found');
    await this.assertCaseScope(tenantId, user, existing, 'travel_ops');

    const invoiceIds = existing.invoices.map((i) => i.id);
    const [payments, creditNotes] = await Promise.all([
      invoiceIds.length > 0
        ? this.prisma.payment.findMany({
            where: { tenantId, invoiceId: { in: invoiceIds } },
            select: { id: true, amount: true },
          })
        : Promise.resolve([]),
      invoiceIds.length > 0
        ? this.prisma.creditNote.findMany({
            where: { tenantId, invoiceId: { in: invoiceIds } },
            select: { id: true, kind: true, amount: true },
          })
        : Promise.resolve([]),
    ]);

    const activeInvoices = existing.invoices.filter(
      (i) => !i.isCancelled && i.status !== 'CANCELLED' && i.status !== 'REFUNDED',
    );
    const activeInvoiceTotal = activeInvoices.reduce(
      (sum, i) => sum + Number(i.totalAmount || 0),
      0,
    );
    const activePaidTotal = activeInvoices.reduce(
      (sum, i) => sum + Number(i.paidAmount || 0),
      0,
    );
    const paymentTotal = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const refundTotal = creditNotes
      .filter((cn) => cn.kind === 'REFUND')
      .reduce((sum, cn) => sum + Number(cn.amount || 0), 0);

    const activeCommissions = existing.commissions.filter(
      (c) => c.status !== 'VOIDED' && c.status !== 'REVERSED',
    );
    const settledCommissions = activeCommissions.filter((c) => c.status === 'SETTLED');
    const unsettledCommissions = activeCommissions.filter((c) => c.status !== 'SETTLED');
    const commissionTotal = activeCommissions.reduce(
      (sum, c) => sum + Number(c.commissionAmt || 0),
      0,
    );
    const settledCommissionTotal = settledCommissions.reduce(
      (sum, c) => sum + Number(c.commissionAmt || 0),
      0,
    );
    const unsettledCommissionTotal = unsettledCommissions.reduce(
      (sum, c) => sum + Number(c.commissionAmt || 0),
      0,
    );

    const passportHeld = existing.passportCustody.some(
      (pc) => pc.officeHoldsPassport && !pc.deliveredDate,
    );
    const docsHeld = existing.passportCustody.some(
      (pc) => pc.officeHoldsDocs && !pc.deliveredDate,
    );

    const hasLinkedFinancials =
      existing.invoices.length > 0 || existing.commissions.length > 0;
    const isSuperAdmin = this.isSuperAdminUser(user);

    return {
      id: existing.id,
      caseCode: existing.caseCode,
      orderCode: existing.orderCode,
      category: existing.category,
      status: existing.status,
      currency: existing.currency,
      customerId: existing.customer?.id ?? existing.customerId,
      customerCode: existing.customer?.customerCode ?? null,
      customerName: existing.customer?.fullName ?? null,
      remainingCustomerCaseCount: Math.max(
        0,
        (existing.customer?._count?.serviceCases ?? 1) - 1,
      ),
      sellingPrice: Number(existing.sellingPrice || 0),
      supplierCost: Number(existing.supplierCost || 0),
      profitAmount: Number(existing.profitAmount || 0),
      invoiceCount: existing.invoices.length,
      activeInvoiceTotal,
      activePaidTotal,
      paymentCount: payments.length,
      paymentTotal,
      creditNoteCount: creditNotes.length,
      refundTotal,
      commissionCount: activeCommissions.length,
      totalCommissionRecords: existing.commissions.length,
      commissionTotal,
      settledCommissionCount: settledCommissions.length,
      settledCommissionTotal,
      unsettledCommissionTotal,
      passportHeld,
      docsHeld,
      custodyCount: existing.passportCustody.length,
      requiresSuperAdmin: hasLinkedFinancials,
      canDelete: !hasLinkedFinancials || isSuperAdmin,
    };
  }

  async deleteCase(
    tenantId: string,
    actorId: string,
    caseId: string,
    user?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.serviceCase.findFirst({
      where: { id: caseId, tenantId },
      include: {
        invoices: {
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
            paidAmount: true,
            status: true,
            isCancelled: true,
          },
        },
        commissions: {
          select: {
            id: true,
            beneficiaryId: true,
            commissionAmt: true,
            status: true,
          },
        },
        passportCustody: {
          select: {
            id: true,
            officeHoldsPassport: true,
            officeHoldsDocs: true,
            deliveredDate: true,
          },
        },
      },
    });
    if (!existing) throw new NotFoundException('Service file not found');
    await this.assertCaseScope(tenantId, user, existing, 'travel_ops');

    const hasLinkedFinancials =
      existing.invoices.length > 0 || existing.commissions.length > 0;
    const isSuperAdmin = this.isSuperAdminUser(user);

    if (hasLinkedFinancials && !isSuperAdmin) {
      throw new ForbiddenException(
        'Only Super Admin can delete a service file with linked invoices, payments, or commissions.',
      );
    }

    const summary = await this.prisma.$transaction(async (tx) => {
      const invoices = await tx.invoice.findMany({
        where: { tenantId, serviceCaseId: existing.id },
        select: {
          id: true,
          invoiceNumber: true,
          totalAmount: true,
          paidAmount: true,
          status: true,
          isCancelled: true,
        },
      });
      const invoiceIds = invoices.map((i) => i.id);
      const invoiceNumbers = invoices.map((i) => i.invoiceNumber).filter(Boolean);

      const [payments, creditNotes, commissions] = await Promise.all([
        invoiceIds.length > 0
          ? tx.payment.findMany({
              where: { tenantId, invoiceId: { in: invoiceIds } },
              select: { id: true, amount: true },
            })
          : Promise.resolve([]),
        invoiceIds.length > 0
          ? tx.creditNote.findMany({
              where: { tenantId, invoiceId: { in: invoiceIds } },
              select: { id: true, creditNoteNumber: true, kind: true, amount: true },
            })
          : Promise.resolve([]),
        tx.commissionSnapshot.findMany({
          where: { tenantId, serviceCaseId: existing.id },
          select: { id: true, commissionAmt: true, status: true },
        }),
      ]);

      // Reverse any POSTED General Ledger journal entries tied to settled commissions
      // or refunds/credit notes on this service file so Cash, Expense, and Ledger stay 100% balanced.
      const reversedJournalNumbers: string[] = [];
      if (tx.journalEntry?.findMany) {
        const journalOrFilters: Prisma.JournalEntryWhereInput[] = [
          {
            description: { contains: `(${existing.caseCode})` },
            lines: { some: { account: { code: '5000-COMMISSION' } } },
          },
        ];
        for (const invNum of invoiceNumbers) {
          journalOrFilters.push({
            description: { contains: `on ${invNum}` },
            lines: { some: { account: { code: '4900-REFUNDS' } } },
          });
        }
        for (const cn of creditNotes) {
          if (cn.creditNoteNumber) {
            journalOrFilters.push({
              description: { contains: cn.creditNoteNumber },
              lines: { some: { account: { code: '4900-REFUNDS' } } },
            });
          }
        }

        const linkedJournals = await tx.journalEntry.findMany({
          where: {
            tenantId,
            companyId: existing.companyId,
            status: 'POSTED',
            reversalOfId: null,
            OR: journalOrFilters,
          },
          include: { lines: true },
        });

        for (const orig of linkedJournals) {
          await tx.journalEntry.update({
            where: { id: orig.id },
            data: { status: 'REVERSED' },
          });
          const revEntryNumber = `REV-${orig.entryNumber.slice(0, 38)}-${randomBytes(2)
            .toString('hex')
            .toUpperCase()}`;
          await tx.journalEntry.create({
            data: {
              tenantId,
              companyId: orig.companyId,
              entryNumber: revEntryNumber,
              entryDate: orig.entryDate,
              description: this.buildCaseDeleteReversalDescription(
                orig.description,
                orig.entryNumber,
                existing.caseCode,
              ),
              status: 'POSTED',
              reversalOfId: orig.id,
              createdById: actorId,
              lines: {
                create: orig.lines.map((l) => ({
                  accountId: l.accountId,
                  debit: l.credit,
                  credit: l.debit,
                  currency: l.currency,
                  exchangeRate: l.exchangeRate,
                })),
              },
            },
          });
          reversedJournalNumbers.push(orig.entryNumber);
        }
      }

      if (invoiceIds.length > 0) {
        await tx.payment.deleteMany({
          where: { invoiceId: { in: invoiceIds } },
        });
        await tx.creditNote.deleteMany({
          where: { tenantId, invoiceId: { in: invoiceIds } },
        });
      }

      await tx.invoice.deleteMany({
        where: { tenantId, serviceCaseId: existing.id },
      });
      await tx.commissionSnapshot.deleteMany({
        where: { tenantId, serviceCaseId: existing.id },
      });
      await tx.applicationTask.deleteMany({
        where: { tenantId, serviceCaseId: existing.id },
      });
      await tx.applicationApplicant.deleteMany({
        where: { serviceCaseId: existing.id },
      });
      await tx.applicationStatusHistory.deleteMany({
        where: { serviceCaseId: existing.id },
      });
      await tx.physicalDocumentCustody.deleteMany({
        where: { serviceCaseId: existing.id },
      });
      await tx.documentRecord.updateMany({
        where: {
          tenantId,
          ownerType: { in: ['CASE', 'SERVICE_CASE'] },
          ownerId: existing.id,
        },
        data: {
          isTrashed: true,
          trashedAt: new Date(),
          trashedById: actorId,
        },
      });
      await tx.serviceCase.delete({
        where: { id: existing.id },
      });

      const activeCommissions = commissions.filter(
        (c) => c.status !== 'VOIDED' && c.status !== 'REVERSED',
      );
      return {
        deletedInvoiceCount: invoices.length,
        deletedInvoiceTotal: invoices
          .filter((i) => !i.isCancelled && i.status !== 'CANCELLED' && i.status !== 'REFUNDED')
          .reduce((s, i) => s + Number(i.totalAmount || 0), 0),
        deletedPaymentCount: payments.length,
        deletedPaymentTotal: payments.reduce((s, p) => s + Number(p.amount || 0), 0),
        deletedCreditNoteCount: creditNotes.length,
        deletedRefundTotal: creditNotes
          .filter((cn) => cn.kind === 'REFUND')
          .reduce((s, cn) => s + Number(cn.amount || 0), 0),
        deletedCommissionCount: commissions.length,
        deletedCommissionTotal: activeCommissions.reduce(
          (s, c) => s + Number(c.commissionAmt || 0),
          0,
        ),
        settledCommissionCount: activeCommissions.filter((c) => c.status === 'SETTLED').length,
        reversedJournalCount: reversedJournalNumbers.length,
        reversedJournalNumbers,
        hadPassportHeld: existing.passportCustody.some(
          (pc) => pc.officeHoldsPassport && !pc.deliveredDate,
        ),
      };
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'SERVICE_CASE_DELETED',
      entityType: 'ServiceCase',
      entityId: existing.id,
      beforeJson: {
        caseCode: existing.caseCode,
        orderCode: existing.orderCode,
        customerId: existing.customerId,
        category: existing.category,
        sellingPrice: Number(existing.sellingPrice || 0),
        supplierCost: Number(existing.supplierCost || 0),
        profitAmount: Number(existing.profitAmount || 0),
        ...summary,
      },
      afterJson: {
        deleted: true,
        caseCode: existing.caseCode,
        orderCode: existing.orderCode,
        category: existing.category,
        ...summary,
      },
    });

    return {
      ok: true,
      id: existing.id,
      caseCode: existing.caseCode,
      ...summary,
    };
  }
}
