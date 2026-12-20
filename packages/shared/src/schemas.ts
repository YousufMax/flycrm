import { z } from 'zod';
import {
  AccessRequestStatus,
  BenefitClaimStatus,
  CurrencyCode,
  DataScope,
  EmploymentLevel,
  EmploymentType,
  NomineeVerificationStatus,
  PermissionAction,
  RoleCategory,
  UserCategory,
} from './enums';
import { validatePhoneForCountry } from './countries';

export const loginSchema = z.object({
  identifier: z.string().min(3, 'Email or Username is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  mfaCode: z.string().length(6).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const emergencyContactSchema = z.object({
  name: z.string().min(2),
  relationship: z.string().min(2),
  phoneCountryCode: z.string().min(2).max(4).optional(),
  phone: z.string().min(6),
  whatsappSame: z.boolean().default(true),
  whatsappCountryCode: z.string().min(2).max(4).optional(),
  whatsapp: z.string().optional(),
  address: z.string().min(4),
});

export const onboardingDocumentMetaSchema = z.object({
  documentType: z.string().min(2),
  degreeType: z.string().optional(),
  fileName: z.string().min(1),
  fileSizeKb: z.number().int().positive().optional(),
});

export const onboardingSubmitSchema = z
  .object({
    companyId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    branchName: z.string().optional(),
    // Section A: Personal
    firstName: z.string().min(2),
    lastName: z.string().min(2),
    dateOfBirth: z.string().min(8),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
    email: z.string().email(),
    mobileCountryCode: z.string().min(2).max(4).default('BD'),
    mobileNumber: z.string().min(6),
    whatsappSameAsMobile: z.boolean().default(true),
    whatsappCountryCode: z.string().min(2).max(4).optional(),
    whatsappNumber: z.string().optional(),
    presentAddress: z.string().min(4),
    permanentSameAsPresent: z.boolean().default(false),
    permanentAddress: z.string().min(4).optional(),
    nationality: z.string().min(2),
    nidOrPassport: z.string().min(5),
    educationLevel: z.string().min(2).max(120),
    // Section B & C: Employment & Contract
    employeeCategory: z.nativeEnum(UserCategory),
    departmentId: z.string().uuid().optional(),
    departmentName: z.string().optional(),
    jobCategory: z.string().min(2).optional(),
    position: z.string().min(2).optional(),
    reportingManagerId: z.string().uuid().optional(),
    reportingManager: z.string().optional(),
    employmentLevel: z.nativeEnum(EmploymentLevel).default(EmploymentLevel.LEVEL_1),
    employmentType: z.nativeEnum(EmploymentType).default(EmploymentType.CONTRACT_3_MONTHS),
    contractTypeId: z.string().uuid().optional(),
    joiningDate: z.string().min(8),
    probationMonths: z.number().int().min(0).max(24).default(3),
    agentLocation: z.string().optional(),
    commissionCategory: z.string().optional(),
    // Reference Information
    hasReference: z.boolean().default(false),
    referenceName: z.string().optional(),
    referenceContactCountryCode: z.string().min(2).max(4).optional(),
    referenceContact: z.string().optional(),
    referenceRelationship: z.string().optional(),
    referenceNotes: z.string().optional(),
    // Section D: Family & Nominee
    nomineeName: z.string().min(2),
    nomineeRelation: z.string().min(2),
    nomineeNid: z.string().min(5),
    nomineeContactCountryCode: z.string().min(2).max(4).optional(),
    nomineeContact: z.string().min(6),
    nomineeAddress: z.string().min(4),
    nomineeWhatsappCountryCode: z.string().min(2).max(4).default('BD'),
    nomineeWhatsappNumber: z.string().min(6),
    nomineeOtherInfo: z.string().optional(),
    // Section E: Two Emergency Contacts
    emergencyContacts: z.array(emergencyContactSchema).length(2),
    // Section F: Bank Information
    bankName: z.string().min(2),
    bankBranch: z.string().min(2),
    accountHolderName: z.string().min(2),
    accountNumber: z.string().min(4),
    routingNumber: z.string().optional(),
    accountType: z.string().min(2),
    // Section G: Document Metadata
    documents: z.array(onboardingDocumentMetaSchema).optional(),
    // Section H: Compensation (Admin-configurable; optional on public self-registration) & Portal Password
    basicSalary: z
      .string()
      .regex(/^\d+(\.\d{1,4})?$/)
      .default('0'),
    currency: z.nativeEnum(CurrencyCode).default(CurrencyCode.BDT),
    portalPassword: z.string().min(8, 'Password must be at least 8 characters').optional(),
    // Legal, Terms & Conditions Consent
    legalConsentAccepted: z.literal(true, {
      errorMap: () => ({
        message: 'You must accept the company terms and conditions before submitting.',
      }),
    }),
  })
  .superRefine((data, ctx) => {
    const mobileCheck = validatePhoneForCountry(data.mobileNumber, data.mobileCountryCode);
    if (!mobileCheck.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mobileNumber'],
        message: mobileCheck.error ?? 'Invalid mobile number for selected country.',
      });
    }
    if (!data.whatsappSameAsMobile) {
      const waCheck = validatePhoneForCountry(
        data.whatsappNumber ?? '',
        data.whatsappCountryCode ?? data.mobileCountryCode,
      );
      if (!waCheck.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['whatsappNumber'],
          message: waCheck.error ?? 'Invalid WhatsApp number for selected country.',
        });
      }
    }
    if (!data.permanentSameAsPresent) {
      if (!data.permanentAddress || data.permanentAddress.trim().length < 4) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['permanentAddress'],
          message: 'Permanent address is required.',
        });
      }
    }
    const nomineeWaCheck = validatePhoneForCountry(
      data.nomineeWhatsappNumber,
      data.nomineeWhatsappCountryCode,
    );
    if (!nomineeWaCheck.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['nomineeWhatsappNumber'],
        message: nomineeWaCheck.error ?? 'Invalid nominee WhatsApp number for selected country.',
      });
    }
    if (data.hasReference) {
      if (!data.referenceName || data.referenceName.trim().length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['referenceName'],
          message: 'Reference person name is required.',
        });
      }
      if (!data.referenceContact || data.referenceContact.trim().length < 6) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['referenceContact'],
          message: 'Reference contact number is required.',
        });
      }
      if (!data.referenceRelationship || data.referenceRelationship.trim().length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['referenceRelationship'],
          message: 'Reference relationship is required.',
        });
      }
    }
  });

export type OnboardingSubmitInput = z.infer<typeof onboardingSubmitSchema>;

export const createCompanySchema = z.object({
  code: z.string().min(2).max(20),
  legalName: z.string().min(2).max(200),
  brandName: z.string().min(2).max(200),
  baseCurrency: z.nativeEnum(CurrencyCode).default(CurrencyCode.BDT),
  taxRegistrationNo: z.string().optional(),
  invoicePrefix: z.string().min(1).max(15).default('INV'),
  primaryColor: z.string().default('#0f172a'),
});

export const createBranchSchema = z.object({
  companyId: z.string().uuid(),
  code: z.string().min(2).max(20),
  name: z.string().min(2).max(150),
  country: z.string().min(2),
  city: z.string().min(2),
  address: z.string().min(4),
  timezone: z.string().default('Asia/Dhaka'),
});

export const updateBranchSchema = z.object({
  name: z.string().min(2).max(150).optional(),
  country: z.string().min(2).optional(),
  city: z.string().min(2).optional(),
  address: z.string().min(4).optional(),
  timezone: z.string().optional(),
  isActive: z.boolean().optional(),
});

export const createContractTypeSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  description: z.string().max(400).optional(),
  defaultMonths: z.number().int().min(1).max(120).default(3),
  claimCycleDays: z.number().int().min(1).max(365).default(30),
  isActive: z.boolean().default(true),
});

export const updateContractTypeSchema = createContractTypeSchema.partial();

export const assignSalarySchema = z.object({
  basicSalary: z.string().regex(/^\d+(\.\d{1,4})?$/, 'Invalid salary amount'),
  currency: z.nativeEnum(CurrencyCode).default(CurrencyCode.BDT),
  effectiveFrom: z.string().min(8),
  notes: z.string().max(400).optional(),
});

export const assignCommissionSchema = z.object({
  ratePercent: z.string().regex(/^\d+(\.\d{1,4})?$/, 'Invalid commission rate'),
  category: z.string().min(2).max(120),
  effectiveFrom: z.string().min(8),
  notes: z.string().max(400).optional(),
});

export const assignAllowanceSchema = z.object({
  kind: z.enum(['ALLOWANCE', 'OTHER_BENEFIT']).default('ALLOWANCE'),
  title: z.string().min(2).max(120),
  amount: z.string().regex(/^\d+(\.\d{1,4})?$/, 'Invalid amount'),
  currency: z.nativeEnum(CurrencyCode).default(CurrencyCode.BDT),
  frequency: z.enum(['MONTHLY', 'BI_WEEKLY', 'ONE_TIME']).default('MONTHLY'),
  notes: z.string().max(400).optional(),
});

export const assignContractSchema = z.object({
  employmentLevel: z.nativeEnum(EmploymentLevel),
  contractTypeId: z.string().uuid().optional(),
  contractMonths: z.number().int().min(1).max(120).optional(),
  startDate: z.string().min(8),
  claimCycleDays: z.number().int().min(1).max(365).optional(),
  notes: z.string().max(400).optional(),
});

export const verifyNomineeSchema = z.object({
  status: z.nativeEnum(NomineeVerificationStatus),
  notes: z.string().max(400).optional(),
});

export const createBenefitClaimSchema = z.object({
  periodStart: z.string().min(8),
  periodEnd: z.string().min(8),
  amount: z.string().regex(/^\d+(\.\d{1,4})?$/, 'Invalid claim amount'),
  currency: z.nativeEnum(CurrencyCode).default(CurrencyCode.BDT),
  notes: z.string().max(400).optional(),
});

export const updateBenefitClaimStatusSchema = z.object({
  status: z.nativeEnum(BenefitClaimStatus),
  notes: z.string().max(400).optional(),
});

export const rolePermissionInputSchema = z.object({
  resource: z.string().min(2).max(80),
  action: z.nativeEnum(PermissionAction),
  scope: z.nativeEnum(DataScope).default(DataScope.OWN),
  isEnabled: z.boolean().default(true),
});

export const createRoleSchema = z.object({
  code: z.string().min(2).max(50),
  name: z.string().min(2).max(120),
  category: z.nativeEnum(RoleCategory).default(RoleCategory.CUSTOM),
  description: z.string().max(500).optional(),
  isOwnership: z.boolean().default(false),
  sensitiveFieldsVisible: z.boolean().default(false),
  permissions: z.array(rolePermissionInputSchema).default([]),
});

export const updateRoleSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  category: z.nativeEnum(RoleCategory).optional(),
  description: z.string().max(500).optional(),
  isActive: z.boolean().optional(),
  sensitiveFieldsVisible: z.boolean().optional(),
  permissions: z.array(rolePermissionInputSchema).optional(),
});

export const assignUserRoleSchema = z.object({
  userId: z.string().uuid(),
  roleId: z.string().uuid(),
  companyId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  expiresAt: z.string().optional().nullable(),
  reason: z.string().max(300).optional(),
});

export const createCustomPermissionSchema = z.object({
  code: z.string().min(2).max(80),
  resource: z.string().min(2).max(80),
  action: z.nativeEnum(PermissionAction),
  description: z.string().max(300).optional(),
  isSensitive: z.boolean().default(false),
});

export const createAccessRequestSchema = z.object({
  targetUserId: z.string().uuid(),
  roleId: z.string().uuid().optional(),
  requestedPermissions: z.array(rolePermissionInputSchema).optional(),
  reason: z.string().min(4).max(500),
});

export const reviewAccessRequestSchema = z.object({
  status: z.enum([AccessRequestStatus.APPROVED, AccessRequestStatus.REJECTED]),
  notes: z.string().max(400).optional(),
});
