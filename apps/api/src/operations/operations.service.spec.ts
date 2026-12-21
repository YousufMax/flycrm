import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  UserCategory,
  findCountryByNameOrCode,
  validatePhoneForCountry,
} from '@fly-foreign/shared';
import { OperationsService } from './operations.service';

describe('OperationsService (Part 01 Customer & Applicant Management)', () => {
  const mockAudit = { log: jest.fn().mockResolvedValue(undefined) } as any;

  function makePrisma(overrides: Record<string, any> = {}) {
    return {
      customer: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
      applicant: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
      applicantRelationshipOption: {
        count: jest.fn().mockResolvedValue(10),
        createMany: jest.fn().mockResolvedValue({ count: 10 }),
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn(),
      },
      company: {
        findFirst: jest.fn().mockResolvedValue({ id: 'comp-1' }),
      },
      branch: {
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', companyId: 'comp-1' }),
      },
      serviceCase: {
        create: jest.fn().mockResolvedValue({
          id: 'sc-1',
          caseCode: 'FF-APP-123456',
          orderCode: 'FF-ORD-123456',
        }),
        count: jest.fn().mockResolvedValue(0),
      },
      applicationApplicant: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      applicationStatusHistory: {
        create: jest.fn().mockResolvedValue({ id: 'hist-1' }),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (cb: any) => cb(overrides.tx ?? prismaRef)),
      ...overrides,
    };
  }

  let prismaRef: any;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('generates unique Customer ID, Barcode, WhatsApp sync, and Order ID on registration', async () => {
    const tx = makePrisma();
    tx.customer.create.mockImplementation(async ({ data }: any) => ({
      id: 'cus-1',
      ...data,
    }));
    tx.applicant.create.mockImplementation(async ({ data }: any) => ({
      id: 'apl-1',
      ...data,
    }));
    prismaRef = makePrisma({ tx });
    const service = new OperationsService(prismaRef, mockAudit);

    const res = await service.createOrFindCustomer('tenant-1', 'user-1', {
      title: 'Mr.',
      firstName: 'Rahim',
      lastName: 'Uddin',
      fullName: 'Rahim Uddin',
      countryCode: '+880',
      phone: '01711223344',
      whatsappSameAsMobile: true,
      applicationMode: 'SINGLE',
      createOrder: true,
    });

    expect(res.deduplicated).toBe(false);
    expect(res.customer.customerCode).toMatch(/^FF-CUS-[A-F0-9]{6}$/);
    expect(res.customer.barcodeCode).toMatch(/^FFBC-[A-F0-9]{6}-[A-F0-9]{4}$/);
    expect(res.customer.whatsappNumber).toBe('01711223344');
    expect(res.order?.orderCode).toMatch(/^FF-ORD-/);
  });

  it('prevents duplicate customer creation unless forceCreate is true', async () => {
    prismaRef = makePrisma();
    prismaRef.customer.findMany.mockResolvedValue([
      { id: 'cus-existing', customerCode: 'FF-CUS-EXIST1', phone: '01711223344' },
    ]);
    const service = new OperationsService(prismaRef, mockAudit);

    const res = await service.createOrFindCustomer('tenant-1', 'user-1', {
      fullName: 'Rahim Uddin',
      phone: '01711223344',
    });

    expect(res.deduplicated).toBe(true);
    expect(res.requiresReview).toBe(true);
    expect(res.duplicates).toHaveLength(1);
    expect(prismaRef.customer.create).not.toHaveBeenCalled();
  });

  it('blocks Customer category users from viewing customer photos', async () => {
    prismaRef = makePrisma();
    const service = new OperationsService(prismaRef, mockAudit);

    await expect(
      service.getCustomerPhoto('tenant-1', 'cus-1', {
        userId: 'u-cust',
        sessionId: 'sess-1',
        tenantId: 'tenant-1',
        username: 'cust',
        email: 'cust@example.com',
        category: UserCategory.CUSTOMER,
        isOwnership: false,
        permissions: [],
        roleCodes: [],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents deleting primary Self applicant or applicant linked to an application', async () => {
    prismaRef = makePrisma();
    const service = new OperationsService(prismaRef, mockAudit);

    prismaRef.applicant.findFirst.mockResolvedValueOnce({
      id: 'apl-self',
      relationship: 'Self',
      _count: { applications: 0 },
    });
    await expect(
      service.deleteApplicant('tenant-1', 'user-1', 'cus-1', 'apl-self'),
    ).rejects.toThrow(BadRequestException);

    prismaRef.applicant.findFirst.mockResolvedValueOnce({
      id: 'apl-linked',
      relationship: 'Wife',
      _count: { applications: 1 },
    });
    await expect(
      service.deleteApplicant('tenant-1', 'user-1', 'cus-1', 'apl-linked'),
    ).rejects.toThrow(BadRequestException);
  });

  it('auto-populates country and dial code from assigned branch country without guessing when missing', async () => {
    const tx = makePrisma();
    tx.customer.create.mockImplementation(async ({ data }: any) => ({
      id: 'cus-my',
      ...data,
    }));
    tx.applicant.create.mockImplementation(async ({ data }: any) => ({
      id: 'apl-my',
      ...data,
    }));
    prismaRef = makePrisma({
      tx,
      branch: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'branch-my',
          companyId: 'comp-1',
          country: 'Malaysia',
        }),
      },
    });
    const service = new OperationsService(prismaRef, mockAudit);

    const res = await service.createOrFindCustomer('tenant-1', 'user-1', {
      fullName: 'Aiman Hakim',
      phone: '123456789',
      assignedBranchId: 'branch-my',
    });

    expect(res.customer.country).toBe('Malaysia');
    expect(res.customer.countryCode).toBe('+60');
    expect(res.customer.whatsappCountryCode).toBe('+60');
    expect(res.customer.emergencyCountryCode).toBe('+60');
  });

  it('resolves branch countries, shared +1 dial codes, aliases, and rejects missing countries', () => {
    expect(findCountryByNameOrCode('Malaysia')?.dialCode).toBe('+60');
    expect(findCountryByNameOrCode('United States')?.code).toBe('US');
    expect(findCountryByNameOrCode('United States')?.dialCode).toBe('+1');
    expect(findCountryByNameOrCode('Canada')?.code).toBe('CA');
    expect(findCountryByNameOrCode('Canada')?.dialCode).toBe('+1');
    expect(findCountryByNameOrCode('USA')?.code).toBe('US');
    expect(findCountryByNameOrCode('UK')?.code).toBe('GB');
    expect(findCountryByNameOrCode('United Kingdom')?.dialCode).toBe('+44');
    expect(findCountryByNameOrCode('Saudi Arabia')?.dialCode).toBe('+966');
    expect(findCountryByNameOrCode('Bangladesh')?.dialCode).toBe('+880');
    expect(findCountryByNameOrCode('')).toBeNull();
    expect(findCountryByNameOrCode('   ')).toBeNull();
    expect(findCountryByNameOrCode('Unknownland')).toBeNull();

    expect(validatePhoneForCountry('123456789', 'MY').valid).toBe(true);
    expect(validatePhoneForCountry('123456789', 'MY').e164).toBe('+60123456789');
    expect(validatePhoneForCountry('12345', 'US').valid).toBe(false);
    expect(validatePhoneForCountry('2025550147', 'US').e164).toBe('+12025550147');
  });
});
