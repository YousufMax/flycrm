import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  CurrencyCode,
  EmploymentLevel,
  EmploymentType,
  OnboardingStatus,
  UserCategory,
} from '@fly-foreign/shared';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { OnboardingService } from './onboarding.service';

describe('OnboardingService', () => {
  const txMock = {
    user: {
      create: jest.fn(),
      update: jest.fn(),
    },
    employeeOnboarding: {
      create: jest.fn(),
      update: jest.fn(),
    },
    employeeProfile: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    employeeContractHistory: {
      create: jest.fn(),
    },
    employeeCompensationHistory: {
      create: jest.fn(),
    },
    documentRecord: {
      updateMany: jest.fn(),
    },
    role: {
      findFirst: jest.fn().mockResolvedValue({ id: 'role-emp' }),
      create: jest.fn(),
    },
    rolePermission: {
      createMany: jest.fn(),
    },
    userRoleAssignment: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
    },
    roleAssignmentHistory: {
      create: jest.fn(),
    },
    notificationMessage: {
      create: jest.fn(),
    },
  };

  const mockPrisma = {
    user: {
      findFirst: jest.fn(),
    },
    employeeOnboarding: {
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(async (cb: (tx: typeof txMock) => unknown) => cb(txMock)),
  } as unknown as PrismaService;

  const mockAudit = {
    log: jest.fn(),
  } as unknown as AuditService;

  let service: OnboardingService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new OnboardingService(mockPrisma, mockAudit);
  });

  it('rejects duplicate email registration within tenant', async () => {
    (mockPrisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'u-existing' });

    await expect(
      service.submitApplication('t1', undefined, {
        companyId: '00000000-0000-0000-0000-000000000001',
        branchId: '00000000-0000-0000-0000-000000000002',
        firstName: 'Rahim',
        lastName: 'Uddin',
        dateOfBirth: '1998-05-10',
        gender: 'MALE',
        email: 'dup@flyforeign.info',
        mobileCountryCode: 'BD',
        mobileNumber: '1711000000',
        whatsappSameAsMobile: true,
        presentAddress: 'Jessore',
        permanentSameAsPresent: true,
        permanentAddress: 'Jessore',
        nationality: 'Bangladeshi',
        nidOrPassport: '1234567890',
        educationLevel: "Bachelor's Degree",
        employeeCategory: UserCategory.EMPLOYEE,
        employmentLevel: EmploymentLevel.LEVEL_1,
        employmentType: EmploymentType.CONTRACT_3_MONTHS,
        joiningDate: '2026-12-03',
        probationMonths: 3,
        hasReference: false,
        nomineeName: 'Karim Uddin',
        nomineeRelation: 'Father',
        nomineeNid: '9876543210',
        nomineeContact: '01811000000',
        nomineeAddress: 'Jessore, Bangladesh',
        nomineeWhatsappCountryCode: 'BD',
        nomineeWhatsappNumber: '1811000000',
        emergencyContacts: [
          { name: 'A', relationship: 'FATHER', phone: '01700000001', whatsappSame: true, address: 'Jessore' },
          { name: 'B', relationship: 'BROTHER', phone: '01700000002', whatsappSame: true, address: 'Jessore' },
        ],
        bankName: 'DBBL',
        bankBranch: 'Jessore',
        accountHolderName: 'Rahim Uddin',
        accountNumber: '12345678',
        accountType: 'SAVINGS',
        basicSalary: '20000',
        currency: CurrencyCode.BDT,
        portalPassword: 'StrongPassword123',
        legalConsentAccepted: true,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('creates inactive user, onboarding record, and HR notification on valid submission', async () => {
    (mockPrisma.user.findFirst as jest.Mock).mockResolvedValue(null);
    txMock.user.create.mockResolvedValue({ id: 'u-new' });
    txMock.employeeOnboarding.create.mockResolvedValue({
      id: 'ob-new',
      generatedEmployeeId: 'FF-EMP-2026-1234',
      status: OnboardingStatus.SUBMITTED,
      fullName: 'Rahim Uddin',
      userId: 'u-new',
    });
    txMock.notificationMessage.create.mockResolvedValue({ id: 'notif-1' });

    const res = await service.submitApplication('t1', undefined, {
      companyId: '00000000-0000-0000-0000-000000000001',
      branchId: '00000000-0000-0000-0000-000000000002',
      firstName: 'Rahim',
      lastName: 'Uddin',
      dateOfBirth: '1998-05-10',
      gender: 'MALE',
      email: 'rahim@flyforeign.info',
      mobileCountryCode: 'BD',
      mobileNumber: '1711000000',
      whatsappSameAsMobile: true,
      presentAddress: 'Jessore',
      permanentSameAsPresent: true,
      permanentAddress: 'Jessore',
      nationality: 'Bangladeshi',
      nidOrPassport: '1234567890',
      educationLevel: "Bachelor's Degree",
      employeeCategory: UserCategory.EMPLOYEE,
      employmentLevel: EmploymentLevel.LEVEL_1,
      employmentType: EmploymentType.CONTRACT_3_MONTHS,
      joiningDate: '2026-12-03',
      probationMonths: 3,
      hasReference: false,
      nomineeName: 'Karim Uddin',
      nomineeRelation: 'Father',
      nomineeNid: '9876543210',
      nomineeContact: '01811000000',
      nomineeAddress: 'Jessore, Bangladesh',
      nomineeWhatsappCountryCode: 'BD',
      nomineeWhatsappNumber: '1811000000',
      emergencyContacts: [
        { name: 'A', relationship: 'FATHER', phone: '01700000001', whatsappSame: true, address: 'Jessore' },
        { name: 'B', relationship: 'BROTHER', phone: '01700000002', whatsappSame: true, address: 'Jessore' },
      ],
      bankName: 'DBBL',
      bankBranch: 'Jessore',
      accountHolderName: 'Rahim Uddin',
      accountNumber: '12345678',
      accountType: 'SAVINGS',
      basicSalary: '20000',
      currency: CurrencyCode.BDT,
      portalPassword: 'StrongPassword123',
      legalConsentAccepted: true,
    });

    expect(res.status).toBe(OnboardingStatus.SUBMITTED);
    expect(txMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'rahim@flyforeign.info',
          isActive: false,
        }),
      }),
    );
    expect(txMock.notificationMessage.create).toHaveBeenCalled();
  });

  it('rejects invalid transition from SUBMITTED directly to ACTIVE', async () => {
    (mockPrisma.employeeOnboarding.findFirst as jest.Mock).mockResolvedValue({
      id: 'ob-1',
      tenantId: 't1',
      status: OnboardingStatus.SUBMITTED,
    });

    await expect(
      service.transitionStatus('t1', 'admin-1', 'ob-1', OnboardingStatus.ACTIVE),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows valid transition from SUBMITTED to APPROVED, activates user, and logs audit', async () => {
    (mockPrisma.employeeOnboarding.findFirst as jest.Mock).mockResolvedValue({
      id: 'ob-1',
      tenantId: 't1',
      companyId: 'c1',
      branchId: 'b1',
      userId: 'u-1',
      generatedEmployeeId: 'FF-EMP-2026-0001',
      fullName: 'Rahim Uddin',
      email: 'rahim@flyforeign.info',
      mobileNumber: '+8801711000000',
      employeeCategory: UserCategory.EMPLOYEE,
      employmentLevel: EmploymentLevel.LEVEL_1,
      employmentType: EmploymentType.CONTRACT_3_MONTHS,
      joiningDate: new Date('2026-12-03'),
      probationMonths: 3,
      basicSalary: '20000',
      currency: CurrencyCode.BDT,
      hasReference: false,
      nomineeVerificationStatus: 'PENDING',
      status: OnboardingStatus.SUBMITTED,
      correctionNotes: null,
      rejectionReason: null,
      approvedById: null,
      approvedAt: null,
      ceoSignedAt: null,
    });
    txMock.employeeProfile.findUnique.mockResolvedValue(null);
    txMock.employeeProfile.create.mockResolvedValue({ id: 'emp-1' });
    txMock.employeeOnboarding.update.mockResolvedValue({
      id: 'ob-1',
      status: OnboardingStatus.APPROVED,
    });

    const result = await service.transitionStatus(
      't1',
      'admin-1',
      'ob-1',
      OnboardingStatus.APPROVED,
    );

    expect(result.status).toBe(OnboardingStatus.APPROVED);
    expect(txMock.user.update).toHaveBeenCalledWith({
      where: { id: 'u-1' },
      data: { isActive: true },
    });
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't1',
        actorId: 'admin-1',
        action: 'ONBOARDING_APPROVED',
      }),
    );
  });
});
