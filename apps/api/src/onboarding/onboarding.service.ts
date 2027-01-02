import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EmploymentLevel,
  EmploymentType,
  NomineeVerificationStatus,
  OnboardingStatus,
  OnboardingSubmitInput,
  PermissionAction,
  UserCategory,
  validatePhoneForCountry,
} from '@fly-foreign/shared';
import { Prisma } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { AuditService } from '../audit/audit.service';
import { RESTRICTED_PUBLIC_ROLE_CODES } from '../rbac/rbac-management.service';
import { hashSecret } from '../auth/password.util';
import { DOCUMENTS_UPLOAD_ROOT } from '../documents/documents.service';
import { PrismaService } from '../prisma/prisma.service';
import { ResolvedDataScope, validateBinaryFileSignature } from '../rbac/scope.util';
import {
  buildPayrollItemPayload,
  parsePayrollSchedule,
} from '../finance/payroll.util';

const PUBLIC_SELF_REGISTRATION_CATEGORIES = new Set<UserCategory>([
  UserCategory.EMPLOYEE,
  UserCategory.B2B_AGENT,
  UserCategory.FIELD_AGENT,
  UserCategory.REFERENCE_AGENT,
]);

@Injectable()
export class OnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async registerPublic(input: OnboardingSubmitInput) {
    if (!PUBLIC_SELF_REGISTRATION_CATEGORIES.has(input.employeeCategory)) {
      throw new ForbiddenException(
        'Public registration is restricted to Employee and Agent categories. Privileged roles must be assigned by an administrator.',
      );
    }

    const defaultBranch = await this.prisma.branch.findFirst({
      where: {
        ...(input.branchId ? { id: input.branchId } : { isActive: true }),
        ...(input.companyId ? { companyId: input.companyId } : {}),
        deletedAt: null,
      },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
      include: { company: true },
    });

    if (!defaultBranch) {
      throw new BadRequestException(
        'No active company/branch configured. Run database seed first.',
      );
    }

    return this.submitApplication(
      defaultBranch.tenantId,
      undefined,
      {
        ...input,
        companyId: input.companyId ?? defaultBranch.companyId,
        branchId: input.branchId ?? defaultBranch.id,
      },
    );
  }

  async submitApplication(
    tenantId: string,
    actorId: string | undefined,
    input: OnboardingSubmitInput,
  ) {
    if (!input.legalConsentAccepted) {
      throw new BadRequestException(
        'Legal, Immediate Termination, NDA, and 1-month notice consent must be accepted.',
      );
    }

    if (!input.companyId || !input.branchId) {
      throw new BadRequestException('Company and Branch are required.');
    }

    const existingUser = await this.prisma.user.findFirst({
      where: { tenantId, email: input.email, deletedAt: null },
    });
    if (existingUser) {
      throw new ConflictException(
        'An account with this email already exists in the organization.',
      );
    }

    const normalizedMobile = validatePhoneForCountry(
      input.mobileNumber,
      input.mobileCountryCode ?? 'BD',
    ).e164;

    const whatsappNumber = input.whatsappSameAsMobile
      ? normalizedMobile
      : validatePhoneForCountry(
          input.whatsappNumber ?? '',
          input.whatsappCountryCode ?? input.mobileCountryCode ?? 'BD',
        ).e164;

    const permanentAddress = input.permanentSameAsPresent
      ? input.presentAddress
      : input.permanentAddress ?? '';

    const normalizedNomineeWa = validatePhoneForCountry(
      input.nomineeWhatsappNumber,
      input.nomineeWhatsappCountryCode ?? 'BD',
    ).e164;

    const isAgent = [
      UserCategory.B2B_AGENT,
      UserCategory.FIELD_AGENT,
      UserCategory.REFERENCE_AGENT,
    ].includes(input.employeeCategory);

    const year = new Date().getFullYear();
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const generatedEmployeeId = `FF-${isAgent ? 'AGT' : 'EMP'}-${year}-${randomSuffix}`;

    const passwordHash = await hashSecret(
      input.portalPassword ?? `Tmp#${randomSuffix}Pass`,
    );

    const record = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          tenantId,
          username: generatedEmployeeId.toLowerCase(),
          email: input.email,
          passwordHash,
          category: input.employeeCategory,
          isActive: false, // Remains inactive until Management Approval
        },
      });

      const onboarding = await tx.employeeOnboarding.create({
        data: {
          tenantId,
          companyId: input.companyId!,
          branchId: input.branchId!,
          userId: user.id,
          generatedEmployeeId,
          status: OnboardingStatus.SUBMITTED,
          firstName: input.firstName,
          lastName: input.lastName,
          fullName: `${input.firstName} ${input.lastName}`.trim(),
          dateOfBirth: new Date(input.dateOfBirth),
          gender: input.gender,
          email: input.email,
          mobileCountryCode: input.mobileCountryCode ?? 'BD',
          mobileNumber: normalizedMobile,
          whatsappSameAsMobile: input.whatsappSameAsMobile,
          whatsappNumber,
          presentAddress: input.presentAddress,
          permanentSameAsPresent: input.permanentSameAsPresent ?? false,
          permanentAddress,
          nationality: input.nationality,
          nidOrPassport: input.nidOrPassport,
          educationLevel: input.educationLevel,
          employeeCategory: input.employeeCategory,
          departmentId: input.departmentId,
          departmentName: input.departmentName,
          jobCategory: input.jobCategory,
          position: input.position,
          reportingManagerId: input.reportingManagerId,
          reportingManager: input.reportingManager,
          employmentLevel: input.employmentLevel,
          employmentType: input.employmentType,
          contractTypeId: input.contractTypeId,
          joiningDate: new Date(input.joiningDate),
          probationMonths: input.probationMonths,
          agentLocation: input.agentLocation,
          commissionCategory: input.commissionCategory,
          hasReference: input.hasReference ?? false,
          referenceName: input.hasReference ? input.referenceName : null,
          referenceContact: input.hasReference ? input.referenceContact : null,
          referenceRelationship: input.hasReference ? input.referenceRelationship : null,
          referenceNotes: input.hasReference ? input.referenceNotes : null,
          nomineeName: input.nomineeName,
          nomineeRelation: input.nomineeRelation,
          nomineeNid: input.nomineeNid,
          nomineeContact: input.nomineeContact,
          nomineeAddress: input.nomineeAddress,
          nomineeWhatsappCountryCode: input.nomineeWhatsappCountryCode ?? 'BD',
          nomineeWhatsappNumber: normalizedNomineeWa,
          nomineeOtherInfo: input.nomineeOtherInfo,
          nomineeVerificationStatus: NomineeVerificationStatus.PENDING,
          emergencyContacts: input.emergencyContacts as unknown as Prisma.InputJsonValue,
          bankDetails: {
            bankName: input.bankName,
            bankBranch: input.bankBranch,
            accountHolderName: input.accountHolderName,
            accountNumber: input.accountNumber,
            routingNumber: input.routingNumber,
            accountType: input.accountType,
          } as Prisma.InputJsonValue,
          documentsMeta: (input.documents ?? []) as unknown as Prisma.InputJsonValue,
          basicSalary: new Prisma.Decimal(input.basicSalary),
          currency: input.currency,
          legalConsentAccepted: true,
          legalConsentAt: new Date(),
          employeeSignedAt: new Date(),
        },
      });

      await tx.notificationMessage.create({
        data: {
          tenantId,
          channel: 'IN_APP',
          subject: `New Registration Submitted: ${onboarding.fullName} (${generatedEmployeeId})`,
          body: `${onboarding.fullName} applied as ${input.employeeCategory}. Waiting for Management Approval.`,
          status: 'QUEUED',
        },
      });

      return onboarding;
    });

    await this.auditService.log({
      tenantId,
      actorId: actorId ?? record.userId ?? undefined,
      action: 'ONBOARDING_SUBMITTED',
      entityType: 'EmployeeOnboarding',
      entityId: record.id,
      afterJson: {
        generatedEmployeeId: record.generatedEmployeeId,
        status: record.status,
      },
    });

    return record;
  }

  async transitionStatus(
    tenantId: string,
    actorId: string,
    onboardingId: string,
    nextStatus: OnboardingStatus,
    notes?: string,
    scope?: ResolvedDataScope,
  ) {
    const existing = await this.prisma.employeeOnboarding.findFirst({
      where: { id: onboardingId, tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Onboarding record not found');
    }
    if (scope && !scope.isGlobal) {
      if (scope.enforcedBranchId && existing.branchId !== scope.enforcedBranchId) {
        throw new ForbiddenException(
          'Access denied: you cannot review onboarding applications from another branch.',
        );
      }
      if (!scope.enforcedBranchId && scope.ownUserIdOnly && existing.userId !== scope.ownUserIdOnly) {
        throw new ForbiddenException('Access denied: you cannot review another employee onboarding application.');
      }
    }

    const allowedTransitions: Record<string, OnboardingStatus[]> = {
      [OnboardingStatus.DRAFT]: [OnboardingStatus.SUBMITTED],
      [OnboardingStatus.SUBMITTED]: [
        OnboardingStatus.UNDER_REVIEW,
        OnboardingStatus.CORRECTION_REQUIRED,
        OnboardingStatus.APPROVED,
        OnboardingStatus.REJECTED,
      ],
      [OnboardingStatus.UNDER_REVIEW]: [
        OnboardingStatus.CORRECTION_REQUIRED,
        OnboardingStatus.APPROVED,
        OnboardingStatus.REJECTED,
      ],
      [OnboardingStatus.CORRECTION_REQUIRED]: [OnboardingStatus.SUBMITTED],
      [OnboardingStatus.APPROVED]: [OnboardingStatus.ACTIVE],
    };

    const allowed = allowedTransitions[existing.status] ?? [];
    if (!allowed.includes(nextStatus)) {
      throw new BadRequestException(
        `Invalid onboarding transition from ${existing.status} to ${nextStatus}`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const ob = await tx.employeeOnboarding.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          correctionNotes:
            nextStatus === OnboardingStatus.CORRECTION_REQUIRED
              ? notes
              : existing.correctionNotes,
          rejectionReason:
            nextStatus === OnboardingStatus.REJECTED
              ? notes
              : existing.rejectionReason,
          approvedById:
            nextStatus === OnboardingStatus.APPROVED
              ? actorId
              : existing.approvedById,
          approvedAt:
            nextStatus === OnboardingStatus.APPROVED
              ? new Date()
              : existing.approvedAt,
          ceoSignedAt:
            nextStatus === OnboardingStatus.APPROVED
              ? new Date()
              : existing.ceoSignedAt,
        },
      });

      if (
        (nextStatus === OnboardingStatus.APPROVED ||
          nextStatus === OnboardingStatus.ACTIVE) &&
        existing.userId
      ) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { isActive: true },
        });

        const levelMonthsMap: Record<string, number> = {
          [EmploymentLevel.LEVEL_1]: 3,
          [EmploymentLevel.LEVEL_2]: 6,
          [EmploymentLevel.LEVEL_3]: 12,
        };
        const isImmediatePermanent =
          existing.employmentType === EmploymentType.PERMANENT ||
          existing.probationMonths === 0;
        const contractMonths = isImmediatePermanent
          ? 0
          : existing.probationMonths && existing.probationMonths > 0
            ? existing.probationMonths
            : levelMonthsMap[existing.employmentLevel] ?? 3;
        const claimCycleDays =
          existing.employmentLevel === EmploymentLevel.LEVEL_2 || contractMonths === 6
            ? 15
            : 30;
        const startDate = existing.joiningDate;
        let endDate: Date | null = null;
        if (!isImmediatePermanent && contractMonths > 0) {
          endDate = new Date(startDate);
          endDate.setUTCMonth(endDate.getUTCMonth() + contractMonths);
        }
        const resolvedEmploymentType = isImmediatePermanent
          ? EmploymentType.PERMANENT
          : existing.employmentType;

        const existingProfile = await tx.employeeProfile.findUnique({
          where: { userId: existing.userId },
        });
        let approvedProfileId: string | null = existingProfile?.id ?? null;

        if (!existingProfile) {
          const profile = await tx.employeeProfile.create({
            data: {
              tenantId: existing.tenantId,
              companyId: existing.companyId,
              branchId: existing.branchId,
              userId: existing.userId,
              employeeCode:
                existing.generatedEmployeeId ?? `FF-EMP-${Date.now()}`,
              fullName: existing.fullName,
              email: existing.email,
              mobileNumber: existing.mobileNumber,
              nationality: existing.nationality,
              educationLevel: existing.educationLevel,
              presentAddress: existing.presentAddress,
              permanentAddress: existing.permanentAddress,
              category: existing.employeeCategory,
              jobCategory: existing.jobCategory,
              position: existing.position,
              reportingManagerId: existing.reportingManagerId,
              reportingManagerName: existing.reportingManager,
              employmentLevel: existing.employmentLevel,
              employmentType: resolvedEmploymentType,
              contractTypeId: existing.contractTypeId,
              contractMonths,
              contractStartDate: startDate,
              contractEndDate: endDate,
              contractStatus: 'ACTIVE',
              claimCycleDays,
              basicSalary: existing.basicSalary,
              currency: existing.currency,
              salesCommissionCategory: existing.commissionCategory,
              hasReference: existing.hasReference,
              referenceName: existing.referenceName,
              referenceContact: existing.referenceContact,
              referenceRelationship: existing.referenceRelationship,
              referenceNotes: existing.referenceNotes,
              nomineeName: existing.nomineeName,
              nomineeRelation: existing.nomineeRelation,
              nomineeContact: existing.nomineeContact,
              nomineeAddress: existing.nomineeAddress,
              nomineeWhatsapp: existing.nomineeWhatsappNumber,
              nomineeNid: existing.nomineeNid,
              nomineeOtherInfo: existing.nomineeOtherInfo,
              nomineeVerificationStatus: existing.nomineeVerificationStatus,
              joiningDate: startDate,
              isActive: true,
            },
          });
          approvedProfileId = profile.id;

          await tx.employeeContractHistory.create({
            data: {
              tenantId: existing.tenantId,
              employeeId: profile.id,
              level: existing.employmentLevel,
              contractTypeId: existing.contractTypeId,
              contractMonths,
              claimCycleDays,
              startDate,
              endDate,
              status: 'ACTIVE',
              approvedById: actorId,
              notes: 'Initial contract created upon onboarding approval.',
            },
          });

          await tx.employeeCompensationHistory.create({
            data: {
              tenantId: existing.tenantId,
              employeeId: profile.id,
              changeKind: 'BASIC_SALARY',
              title: 'Initial Basic Salary',
              amount: existing.basicSalary,
              currency: existing.currency,
              effectiveFrom: startDate,
              createdById: actorId,
              notes: 'Initial salary at onboarding approval.',
            },
          });

          // Link all uploaded onboarding DocumentRecords to the approved EmployeeProfile
          await tx.documentRecord.updateMany({
            where: {
              tenantId: existing.tenantId,
              ownerType: 'ONBOARDING',
              ownerId: existing.id,
            },
            data: {
              ownerType: 'EMPLOYEE',
              ownerId: profile.id,
            },
          });

          // Match the applicant's selected job position to a safe, non-privileged active RBAC role;
          // fall back to default EMPLOYEE role if no safe match exists.
          const posRaw = (existing.position ?? '').trim();
          const posCode = posRaw.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
          let matchedRole = posRaw
            ? await tx.role.findFirst({
                where: {
                  tenantId: existing.tenantId,
                  isActive: true,
                  isOwnership: false,
                  isEmergencyRecovery: false,
                  code: { notIn: Array.from(RESTRICTED_PUBLIC_ROLE_CODES) },
                  OR: [
                    ...(posCode ? [{ code: posCode }] : []),
                    { name: { equals: posRaw, mode: 'insensitive' } },
                  ],
                },
              })
            : null;

          if (!matchedRole) {
            matchedRole = await tx.role.findFirst({
              where: { tenantId: existing.tenantId, code: 'EMPLOYEE' },
            });
          }
          if (!matchedRole) {
            matchedRole = await tx.role.create({
              data: {
                tenantId: existing.tenantId,
                code: 'EMPLOYEE',
                name: 'Employee Self-Service',
                isSystem: true,
              },
            });
            await tx.rolePermission.createMany({
              data: [
                { roleId: matchedRole.id, resource: 'documents', action: PermissionAction.VIEW, scope: 'OWN' },
                { roleId: matchedRole.id, resource: 'onboarding', action: PermissionAction.VIEW, scope: 'OWN' },
              ],
              skipDuplicates: true,
            });
          }
          const existingAssignment = await tx.userRoleAssignment.findFirst({
            where: { userId: existing.userId, roleId: matchedRole.id, isActive: true },
          });
          if (!existingAssignment) {
            await tx.userRoleAssignment.create({
              data: {
                userId: existing.userId,
                roleId: matchedRole.id,
                companyId: existing.companyId,
                branchId: existing.branchId,
                assignedById: actorId,
                reason:
                  matchedRole.code !== 'EMPLOYEE'
                    ? `Matched from onboarding position: ${posRaw}`
                    : 'Default role assigned upon onboarding approval',
              },
            });
            await tx.roleAssignmentHistory.create({
              data: {
                tenantId: existing.tenantId,
                userId: existing.userId,
                roleId: matchedRole.id,
                action: 'ASSIGNED',
                companyId: existing.companyId,
                branchId: existing.branchId,
                performedById: actorId,
                reason:
                  matchedRole.code !== 'EMPLOYEE'
                    ? `Matched from onboarding position: ${posRaw}`
                    : 'Default role assigned upon onboarding approval',
              },
            });
          }
        }

        if (approvedProfileId) {
          await this.syncProfileIntoPayrollRuns(
            tx,
            existing.tenantId,
            existing.companyId,
            approvedProfileId,
          );
        }
      }

      return ob;
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: `ONBOARDING_${nextStatus}`,
      entityType: 'EmployeeOnboarding',
      entityId: updated.id,
      beforeJson: { status: existing.status },
      afterJson: { status: updated.status, notes },
    });

    return updated;
  }

  /**
   * Adds a newly approved employee to every existing payroll sheet from the
   * joining month onward, so the person is visible in Salary Payroll at once.
   * Existing items (including already paid ones) are never touched.
   */
  private async syncProfileIntoPayrollRuns(
    tx: Prisma.TransactionClient,
    tenantId: string,
    companyId: string,
    employeeId: string,
  ) {
    const profile = await tx.employeeProfile.findUnique({
      where: { id: employeeId },
    });
    if (!profile || !profile.isActive || !profile.joiningDate) return;

    const joinMonth = `${profile.joiningDate.getUTCFullYear()}-${String(
      profile.joiningDate.getUTCMonth() + 1,
    ).padStart(2, '0')}`;

    const runs = await tx.payrollRun.findMany({
      where: {
        tenantId,
        companyId,
        periodMonth: { gte: joinMonth },
        status: { not: 'REVERSED' },
      },
      orderBy: { periodMonth: 'asc' },
    });
    if (runs.length === 0) return;

    const setting = await tx.systemSetting.findUnique({
      where: {
        tenantId_settingKey: { tenantId, settingKey: 'FINANCE_PAYROLL_SCHEDULE' },
      },
    });
    const scheduleCfg = parsePayrollSchedule(setting?.valueJson);

    for (const run of runs) {
      const existingItem = await tx.payrollItem.findUnique({
        where: {
          payrollRunId_employeeId: {
            payrollRunId: run.id,
            employeeId: profile.id,
          },
        },
      });
      if (existingItem) continue;

      const payload = buildPayrollItemPayload({
        employee: profile,
        periodMonth: run.periodMonth,
        scheduleCfg,
        customBonus: new Prisma.Decimal(0),
        customDeduction: new Prisma.Decimal(0),
      });

      await tx.payrollItem.create({
        data: { payrollRunId: run.id, ...payload },
      });
      const agg = await tx.payrollItem.aggregate({
        where: { payrollRunId: run.id },
        _sum: { netPayable: true },
      });
      await tx.payrollRun.update({
        where: { id: run.id },
        data: { totalNetPay: agg._sum.netPayable ?? new Prisma.Decimal(0) },
      });
    }
  }

  async verifyNominee(
    tenantId: string,
    actorId: string,
    onboardingId: string,
    status: NomineeVerificationStatus,
    notes?: string,
    scope?: ResolvedDataScope,
  ) {
    const existing = await this.prisma.employeeOnboarding.findFirst({
      where: { id: onboardingId, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Onboarding record not found');
    }
    if (scope && !scope.isGlobal) {
      if (scope.enforcedBranchId && existing.branchId !== scope.enforcedBranchId) {
        throw new ForbiddenException(
          'Access denied: you cannot verify nominees from another branch.',
        );
      }
      if (!scope.enforcedBranchId && scope.ownUserIdOnly && existing.userId !== scope.ownUserIdOnly) {
        throw new ForbiddenException('Access denied: you cannot verify another employee nominee.');
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const ob = await tx.employeeOnboarding.update({
        where: { id: existing.id },
        data: {
          nomineeVerificationStatus: status,
          nomineeVerifiedById: actorId,
          nomineeVerifiedAt: new Date(),
          nomineeVerificationNotes: notes,
        },
      });
      if (existing.userId) {
        await tx.employeeProfile.updateMany({
          where: { userId: existing.userId, tenantId },
          data: {
            nomineeVerificationStatus: status,
            nomineeVerificationNotes: notes,
          },
        });
      }
      return ob;
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'NOMINEE_VERIFICATION_UPDATED',
      entityType: 'EmployeeOnboarding',
      entityId: updated.id,
      beforeJson: { nomineeVerificationStatus: existing.nomineeVerificationStatus },
      afterJson: { nomineeVerificationStatus: status, notes },
    });

    return updated;
  }

  async uploadOnboardingDocument(
    onboardingId: string,
    documentType: string,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  ) {
    const onboarding = await this.prisma.employeeOnboarding.findFirst({
      where: { id: onboardingId },
    });
    if (!onboarding) {
      throw new NotFoundException('Onboarding application not found');
    }

    if (
      onboarding.status !== OnboardingStatus.DRAFT &&
      onboarding.status !== OnboardingStatus.SUBMITTED &&
      onboarding.status !== OnboardingStatus.CORRECTION_REQUIRED
    ) {
      throw new ForbiddenException(
        'Document uploads are closed for already processed onboarding applications.',
      );
    }

    const existingDocCount = await this.prisma.documentRecord.count({
      where: {
        tenantId: onboarding.tenantId,
        ownerType: { in: ['ONBOARDING', 'EMPLOYEE_ONBOARDING'] },
        ownerId: onboarding.id,
        isTrashed: false,
      },
    });
    if (existingDocCount >= 20) {
      throw new BadRequestException(
        'Maximum document upload limit (20) reached for this onboarding application.',
      );
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException('Uploaded document exceeds 5 MB limit');
    }
    const { detectedMime } = validateBinaryFileSignature(
      file.buffer,
      file.originalname,
      file.mimetype || '',
      'PDF,JPG,JPEG,PNG,WEBP',
    );

    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const relKey = path
      .join(onboarding.tenantId, onboarding.id, `${Date.now()}_${safeName}`)
      .replace(/\\/g, '/');
    const absPath = path.resolve(DOCUMENTS_UPLOAD_ROOT, relKey);
    if (!absPath.startsWith(DOCUMENTS_UPLOAD_ROOT + path.sep)) {
      throw new BadRequestException('Invalid upload path');
    }
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, file.buffer);

    return this.prisma.documentRecord.create({
      data: {
        tenantId: onboarding.tenantId,
        companyId: onboarding.companyId,
        ownerType: 'ONBOARDING',
        ownerId: onboarding.id,
        documentType,
        fileName: file.originalname,
        mimeType: detectedMime,
        fileSizeBytes: file.size,
        storageKey: relKey,
        uploadedById: onboarding.userId ?? onboarding.id,
      },
    });
  }

  async listApplications(tenantId: string, companyId?: string, scope?: ResolvedDataScope) {
    const apps = await this.prisma.employeeOnboarding.findMany({
      where: {
        tenantId,
        ...(companyId ? { companyId } : {}),
        ...(scope && !scope.isGlobal && scope.enforcedBranchId
          ? { branchId: scope.enforcedBranchId }
          : {}),
        ...(scope && !scope.isGlobal && !scope.enforcedBranchId && scope.ownUserIdOnly
          ? { userId: scope.ownUserIdOnly }
          : {}),
      },
      include: {
        branch: { select: { id: true, code: true, name: true, city: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (apps.length === 0) return [];

    const appIds = apps.map((a) => a.id);
    const docs = await this.prisma.documentRecord.findMany({
      where: {
        tenantId,
        ownerType: 'ONBOARDING',
        ownerId: { in: appIds },
        isTrashed: false,
      },
      select: {
        id: true,
        ownerId: true,
        documentType: true,
      },
    });

    const docsByOwner = new Map<string, Array<{ id: string; documentType: string }>>();
    for (const d of docs) {
      const list = docsByOwner.get(d.ownerId) ?? [];
      list.push({ id: d.id, documentType: d.documentType });
      docsByOwner.set(d.ownerId, list);
    }

    return apps.map((app) => {
      const ownerDocs = docsByOwner.get(app.id) ?? [];
      const photo = ownerDocs.find((d) => d.documentType === 'PERSONAL_PHOTO');
      return {
        ...app,
        documentCount: ownerDocs.length,
        personalPhotoId: photo?.id ?? null,
      };
    });
  }

  async getApplicationById(tenantId: string, id: string, scope?: ResolvedDataScope) {
    const app = await this.prisma.employeeOnboarding.findFirst({
      where: { id, tenantId },
      include: {
        branch: { select: { id: true, code: true, name: true, city: true, address: true } },
      },
    });

    if (!app) {
      throw new NotFoundException('Onboarding application not found');
    }
    if (scope && !scope.isGlobal) {
      if (scope.enforcedBranchId && app.branchId !== scope.enforcedBranchId) {
        throw new ForbiddenException(
          'Access denied: you cannot view onboarding applications from another branch.',
        );
      }
      if (!scope.enforcedBranchId && scope.ownUserIdOnly && app.userId !== scope.ownUserIdOnly) {
        throw new ForbiddenException('Access denied: you can only view your own onboarding application.');
      }
    }

    const [documents, contractType] = await Promise.all([
      this.prisma.documentRecord.findMany({
        where: {
          tenantId,
          ownerType: 'ONBOARDING',
          ownerId: app.id,
          isTrashed: false,
        },
        select: {
          id: true,
          documentType: true,
          fileName: true,
          mimeType: true,
          fileSizeBytes: true,
          reviewStatus: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      app.contractTypeId
        ? this.prisma.contractType.findFirst({
            where: { id: app.contractTypeId, tenantId },
            select: { id: true, code: true, name: true, defaultMonths: true, claimCycleDays: true },
          })
        : Promise.resolve(null),
    ]);

    const photo = documents.find((d) => d.documentType === 'PERSONAL_PHOTO');

    return {
      ...app,
      basicSalary: app.basicSalary.toString(),
      contractType,
      documents,
      documentCount: documents.length,
      personalPhotoId: photo?.id ?? null,
    };
  }
}
