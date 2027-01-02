import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  DataScope,
  PermissionAction,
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

  describe('Passport Custody & Barcode A-to-Z', () => {
    function makeCustodyPrisma(overrides: Record<string, any> = {}): any {
      return makePrisma({
        serviceCase: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'sc-1',
            tenantId: 'tenant-1',
            branchId: 'branch-1',
            customerId: 'cus-1',
            status: 'NEW_APPLICATION',
            assignedStaffId: 'user-1',
            assignedAgentId: null,
            customer: { id: 'cus-1', fullName: 'Yousuf Ali', passportNumber: null },
            applicants: [
              {
                applicantId: 'apl-1',
                applicant: { id: 'apl-1', fullName: 'Yousuf Ali', passportNumber: null },
              },
            ],
          }),
          update: jest.fn().mockResolvedValue({ id: 'sc-1', status: 'DELIVERED' }),
        },
        physicalDocumentCustody: {
          findFirst: jest.fn().mockResolvedValue(null),
          findMany: jest.fn().mockResolvedValue([]),
          create: jest.fn().mockImplementation(async ({ data }: any) => ({
            id: 'cust-1',
            ...data,
          })),
          update: jest.fn().mockImplementation(async ({ data }: any) => ({
            id: 'cust-1',
            ...data,
          })),
        },
        systemSetting: {
          findUnique: jest.fn().mockResolvedValue(null),
        },
        customer: {
          findFirst: jest.fn().mockResolvedValue(null),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        applicant: {
          findFirst: jest.fn().mockResolvedValue({ id: 'apl-1' }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        ...overrides,
      });
    }

    it('blocks cross-branch users from modifying passport custody', async () => {
      const p = makeCustodyPrisma();
      const service = new OperationsService(p, mockAudit);

      await expect(
        service.upsertPassportCustody(
          'tenant-1',
          'user-2',
          'sc-1',
          {
            applicantName: 'Yousuf Ali',
            passportReceived: true,
            docsReceivedInOffice: false,
            officeHoldsPassport: true,
            officeHoldsDocs: false,
            deliveryRequired: false,
          },
          {
            userId: 'user-2',
            tenantId: 'tenant-1',
            category: UserCategory.OFFICE_ADMIN,
            isOwnership: false,
            permissions: [
              {
                resource: 'travel_ops',
                action: PermissionAction.EDIT,
                scope: DataScope.BRANCH,
                branchId: 'branch-other',
              },
            ],
          } as any,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('enforces branch requirePassportCustodyPhoto policy and allows audited exception reason', async () => {
      const p = makeCustodyPrisma({
        systemSetting: {
          findUnique: jest.fn().mockResolvedValue({
            valueJson: {
              'branch-1': { requirePassportCustodyPhoto: true },
            },
          }),
        },
      });
      const service = new OperationsService(p, mockAudit);

      await expect(
        service.upsertPassportCustody('tenant-1', 'user-1', 'sc-1', {
          applicantName: 'Yousuf Ali',
          passportNumber: 'A01234567',
          passportReceived: true,
          docsReceivedInOffice: false,
          officeHoldsPassport: true,
          officeHoldsDocs: false,
          deliveryRequired: false,
        }),
      ).rejects.toThrow(BadRequestException);

      const saved = await service.upsertPassportCustody('tenant-1', 'user-1', 'sc-1', {
        applicantName: 'Yousuf Ali',
        passportNumber: 'A01234567',
        passportReceived: true,
        docsReceivedInOffice: true,
        officeHoldsPassport: true,
        officeHoldsDocs: true,
        deliveryRequired: false,
        photoPolicyExceptionReason: 'Webcam offline at desk',
      });

      expect(saved.barcodeCode).toMatch(/^FF-DOC-[A-F0-9]{8}$/);
      expect(saved.officeHoldsDocs).toBe(true);
      expect(saved.internalRemarks).toContain('[Photo Policy Exception: Webcam offline at desk]');
      // Verify two-way sync to Customer & primary Applicant
      expect(p.customer.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { passportNumber: 'A01234567' } }),
      );
      expect(p.applicant.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { passportNumber: 'A01234567' } }),
      );
    });

    it('matches FF-DOC custody barcode in findCustomerByBarcode', async () => {
      const p = makeCustodyPrisma({
        customer: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'cus-1',
            customerCode: 'FF-CUS-111111',
            fullName: 'Yousuf Ali',
          }),
        },
      });
      const service = new OperationsService(p, mockAudit);

      const found = await service.findCustomerByBarcode('tenant-1', 'FF-DOC-ABCD1234');
      expect(found.id).toBe('cus-1');
      const queryArg = p.customer.findFirst.mock.calls[0][0];
      expect(JSON.stringify(queryArg.where)).toContain('passportCustody');
      expect(queryArg.where.status).toEqual({ not: 'MERGED_ARCHIVED' });
    });

    it('persists Held by Fly Foreign categories (4 presets + custom), submittedByName, and receivedByName', async () => {
      const p = makeCustodyPrisma();
      const service = new OperationsService(p, mockAudit);

      const saved = await service.upsertPassportCustody('tenant-1', 'user-1', 'sc-1', {
        applicantName: 'Yousuf Ali',
        submittedByName: 'Md. Karim (Brother)',
        receivedByName: 'Desk Officer Arif',
        heldCategories: [
          'Office Document',
          'Original Certificate',
          'Result',
          'Passport',
          'Police Clearance',
          'passport',
        ],
        passportReceived: true,
        docsReceivedInOffice: true,
        officeHoldsPassport: false,
        officeHoldsDocs: false,
        deliveryRequired: false,
      });

      expect(saved.submittedByName).toBe('Md. Karim (Brother)');
      expect(saved.receivedByName).toBe('Desk Officer Arif');
      expect(saved.heldCategories).toEqual([
        'Office Document',
        'Original Certificate',
        'Result',
        'Passport',
        'Police Clearance',
      ]);
      expect(saved.officeHoldsPassport).toBe(true);
      expect(saved.officeHoldsDocs).toBe(true);
    });
  });

  describe('CRM & Lead Hardening Regression Tests', () => {
    it('auto-promotes NEW customer to EXISTING when a second ServiceCase is added', async () => {
      const tx: any = makePrisma({
        customer: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'cus-1',
            companyId: 'comp-1',
            status: 'ACTIVE',
            customerType: 'NEW',
            assignedBranchId: 'branch-1',
            assignedEmployeeId: 'emp-1',
            _count: { serviceCases: 1 },
          }),
          update: jest.fn().mockResolvedValue({ id: 'cus-1', customerType: 'EXISTING' }),
        },
        employeeProfile: {
          findFirst: jest.fn().mockResolvedValue({ id: 'emp-1' }),
        },
        invoice: {
          create: jest.fn().mockResolvedValue({ id: 'inv-1' }),
        },
        payment: {
          create: jest.fn().mockResolvedValue({ id: 'pay-1' }),
        },
        systemSetting: {
          findUnique: jest.fn().mockResolvedValue(null),
        },
      });
      prismaRef = makePrisma({
        tx,
        customer: tx.customer,
        employeeProfile: tx.employeeProfile,
        branch: {
          findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', companyId: 'comp-1' }),
        },
      });
      const service = new OperationsService(prismaRef, mockAudit);

      await service.createServiceCase('tenant-1', 'user-1', {
        customerId: 'cus-1',
        category: 'TOURIST_VISA',
        supplierCost: '1000',
        sellingPrice: '5000',
      });

      expect(tx.customer.update).toHaveBeenCalledWith({
        where: { id: 'cus-1' },
        data: { customerType: 'EXISTING' },
      });
    });

    it('enforces server-side Air Ticket pricing when details.airTicket is sent on createServiceCase', async () => {
      const tx: any = makePrisma({
        customer: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'cus-1',
            companyId: 'comp-1',
            status: 'ACTIVE',
            customerType: 'EXISTING',
            assignedBranchId: 'branch-1',
            assignedEmployeeId: 'emp-1',
            _count: { serviceCases: 1 },
          }),
        },
        airTicketRoutePrice: {
          findFirst: jest.fn().mockResolvedValue(null),
        },
      });
      prismaRef = makePrisma({
        tx,
        customer: tx.customer,
        airTicketRoutePrice: tx.airTicketRoutePrice,
        branch: {
          findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', companyId: 'comp-1' }),
        },
      });
      const service = new OperationsService(prismaRef, mockAudit);

      await expect(
        service.createServiceCase('tenant-1', 'user-1', {
          customerId: 'cus-1',
          category: 'AIR_TICKET',
          supplierCost: '0',
          sellingPrice: '100',
          details: {
            airTicket: {
              fromCountry: 'Bangladesh',
              toCountry: 'Malaysia',
              ticketType: 'ONE_WAY',
            },
          },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('syncs Passport Custody as delivered when ServiceCase status is updated to DELIVERED', async () => {
      const custodyUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
      const tx: any = makePrisma({
        serviceCase: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'sc-1',
            branchId: 'branch-1',
            status: 'PASSPORT_READY_FOR_DELIVERY',
            assignedStaffId: 'emp-1',
            assignedAgentId: null,
          }),
          update: jest.fn().mockResolvedValue({ id: 'sc-1', status: 'DELIVERED' }),
        },
        physicalDocumentCustody: {
          updateMany: custodyUpdateMany,
        },
      });
      prismaRef = makePrisma({
        tx,
        serviceCase: tx.serviceCase,
      });
      const service = new OperationsService(prismaRef, mockAudit);

      await service.updateCaseStatus('tenant-1', 'user-1', 'sc-1', {
        newStatus: 'DELIVERED',
      });

      expect(custodyUpdateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            serviceCaseId: 'sc-1',
            deliveredDate: null,
          }),
          data: expect.objectContaining({
            officeHoldsPassport: false,
            officeHoldsDocs: false,
          }),
        }),
      );
    });

    it('blocks merging an already MERGED_ARCHIVED customer record', async () => {
      prismaRef = makePrisma({
        customer: {
          findFirst: jest
            .fn()
            .mockResolvedValueOnce({ id: 'cus-target', status: 'ACTIVE' })
            .mockResolvedValueOnce({ id: 'cus-source', status: 'MERGED_ARCHIVED' }),
        },
      });
      const service = new OperationsService(prismaRef, mockAudit);

      await expect(
        service.mergeDuplicateCustomers('tenant-1', 'user-1', 'cus-target', 'cus-source'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Super Admin Service File Cascade Delete & Accounting Integrity', () => {
    const superAdminUser: any = {
      userId: 'u-sa',
      sessionId: 'sess-sa',
      tenantId: 'tenant-1',
      username: 'superadmin',
      email: 'sa@flyforeign.com',
      category: UserCategory.SUPER_ADMIN,
      isOwnership: true,
      permissions: [{ resource: '*', action: PermissionAction.DELETE, scope: DataScope.GLOBAL }],
      roleCodes: ['SUPER_ADMIN'],
    };

    const branchManagerUser: any = {
      userId: 'u-bm',
      sessionId: 'sess-bm',
      tenantId: 'tenant-1',
      username: 'manager',
      email: 'bm@flyforeign.com',
      category: UserCategory.BRANCH_MANAGER,
      isOwnership: false,
      permissions: [
        {
          resource: 'travel_ops',
          action: PermissionAction.DELETE,
          scope: DataScope.BRANCH,
          branchId: 'branch-1',
        },
      ],
      roleCodes: ['BRANCH_MANAGER'],
    };

    it('blocks non-Super Admin from deleting a service file with linked invoices or commissions', async () => {
      prismaRef = makePrisma({
        serviceCase: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'sc-1',
            tenantId: 'tenant-1',
            companyId: 'comp-1',
            branchId: 'branch-1',
            caseCode: 'FF-APP-AF557D',
            orderCode: 'FF-ORD-AF557D',
            customerId: 'cus-1',
            category: 'AIRPORT_PICKUPS',
            sellingPrice: 20000,
            supplierCost: 10000,
            profitAmount: 10000,
            invoices: [{ id: 'inv-1', invoiceNumber: 'FF-INV-2027-AA11', totalAmount: 20000, paidAmount: 20000, status: 'PAID', isCancelled: false }],
            commissions: [{ id: 'com-1', beneficiaryId: 'emp-1', commissionAmt: 2000, status: 'APPROVED' }],
            passportCustody: [],
          }),
        },
      });
      const service = new OperationsService(prismaRef, mockAudit);

      await expect(
        service.deleteCase('tenant-1', 'u-bm', 'sc-1', branchManagerUser),
      ).rejects.toThrow(ForbiddenException);
    });

    it('returns exact financial, commission, passport, and remaining sibling preview before delete', async () => {
      prismaRef = makePrisma({
        serviceCase: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'sc-1',
            tenantId: 'tenant-1',
            companyId: 'comp-1',
            branchId: 'branch-1',
            caseCode: 'FF-APP-AF557D',
            orderCode: 'FF-ORD-AF557D',
            customerId: 'cus-1',
            category: 'AIRPORT_PICKUPS',
            status: 'New Application',
            currency: 'BDT',
            sellingPrice: 20000,
            supplierCost: 10000,
            profitAmount: 10000,
            customer: {
              id: 'cus-1',
              customerCode: 'FF-CUS-58A142',
              fullName: 'Mr. yousuf ali',
              _count: { serviceCases: 2 },
            },
            invoices: [
              { id: 'inv-1', invoiceNumber: 'FF-INV-2027-AA11', totalAmount: 20000, paidAmount: 20000, status: 'PAID', isCancelled: false },
            ],
            commissions: [
              { id: 'com-1', commissionAmt: 2000, status: 'SETTLED' },
              { id: 'com-2', commissionAmt: 500, status: 'APPROVED' },
            ],
            passportCustody: [
              { id: 'pc-1', officeHoldsPassport: true, officeHoldsDocs: false, deliveredDate: null },
            ],
          }),
        },
        payment: {
          findMany: jest.fn().mockResolvedValue([{ id: 'pay-1', amount: 20000 }]),
        },
        creditNote: {
          findMany: jest.fn().mockResolvedValue([]),
        },
      });
      const service = new OperationsService(prismaRef, mockAudit);

      const preview = await service.getCaseDeletePreview('tenant-1', 'sc-1', superAdminUser);
      expect(preview.sellingPrice).toBe(20000);
      expect(preview.supplierCost).toBe(10000);
      expect(preview.profitAmount).toBe(10000);
      expect(preview.paymentTotal).toBe(20000);
      expect(preview.commissionCount).toBe(2);
      expect(preview.commissionTotal).toBe(2500);
      expect(preview.settledCommissionCount).toBe(1);
      expect(preview.settledCommissionTotal).toBe(2000);
      expect(preview.unsettledCommissionTotal).toBe(500);
      expect(preview.remainingCustomerCaseCount).toBe(1);
      expect(preview.passportHeld).toBe(true);
      expect(preview.canDelete).toBe(true);

      const nonSaPreview = await service.getCaseDeletePreview('tenant-1', 'sc-1', branchManagerUser);
      expect(nonSaPreview.requiresSuperAdmin).toBe(true);
      expect(nonSaPreview.canDelete).toBe(false);
    });

    it('cascades deletion of invoices, payments, credit notes, commissions, custody and reverses settled commission/refund journals cleanly for Super Admin', async () => {
      const entryDate = new Date('2027-01-02T00:00:00.000Z');
      const txJournalUpdate = jest.fn().mockResolvedValue({});
      const txJournalCreate = jest.fn().mockResolvedValue({});
      const txPaymentDeleteMany = jest.fn().mockResolvedValue({ count: 1 });
      const txCreditNoteDeleteMany = jest.fn().mockResolvedValue({ count: 1 });
      const txInvoiceDeleteMany = jest.fn().mockResolvedValue({ count: 1 });
      const txCommissionDeleteMany = jest.fn().mockResolvedValue({ count: 1 });
      const txTaskDeleteMany = jest.fn().mockResolvedValue({ count: 0 });
      const txAppApplicantDeleteMany = jest.fn().mockResolvedValue({ count: 1 });
      const txHistoryDeleteMany = jest.fn().mockResolvedValue({ count: 1 });
      const txCustodyDeleteMany = jest.fn().mockResolvedValue({ count: 1 });
      const txDocUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
      const txCaseDelete = jest.fn().mockResolvedValue({ id: 'sc-1' });

      const tx: any = {
        invoice: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'inv-1',
              invoiceNumber: 'FF-INV-2027-AA11',
              totalAmount: 20000,
              paidAmount: 20000,
              status: 'PAID',
              isCancelled: false,
            },
          ]),
          deleteMany: txInvoiceDeleteMany,
        },
        payment: {
          findMany: jest.fn().mockResolvedValue([{ id: 'pay-1', amount: 20000 }]),
          deleteMany: txPaymentDeleteMany,
        },
        creditNote: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'cn-1', creditNoteNumber: 'FF-CN-2027-BB22', kind: 'REFUND', amount: 3000 },
          ]),
          deleteMany: txCreditNoteDeleteMany,
        },
        commissionSnapshot: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'com-1', commissionAmt: 2000, status: 'SETTLED' },
          ]),
          deleteMany: txCommissionDeleteMany,
        },
        journalEntry: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'je-comm-1',
              companyId: 'comp-1',
              entryNumber: 'JE-1700000000001-AA11',
              entryDate,
              description: '[EXPENSE] [JSR-L3] Commission Payout — Arif (FF-APP-AF557D) [CASH]',
              lines: [
                { accountId: 'acc-comm', debit: 2000, credit: 0, currency: 'BDT', exchangeRate: 1 },
                { accountId: 'acc-cash', debit: 0, credit: 2000, currency: 'BDT', exchangeRate: 1 },
              ],
            },
            {
              id: 'je-ref-1',
              companyId: 'comp-1',
              entryNumber: 'JE-1700000000002-BB22',
              entryDate,
              description: '[REFUND] [JSR-L3] FF-CN-2027-BB22 on FF-INV-2027-AA11 — Partial refund',
              lines: [
                { accountId: 'acc-ref', debit: 3000, credit: 0, currency: 'BDT', exchangeRate: 1 },
                { accountId: 'acc-cash', debit: 0, credit: 3000, currency: 'BDT', exchangeRate: 1 },
              ],
            },
          ]),
          update: txJournalUpdate,
          create: txJournalCreate,
        },
        applicationTask: { deleteMany: txTaskDeleteMany },
        applicationApplicant: { deleteMany: txAppApplicantDeleteMany },
        applicationStatusHistory: { deleteMany: txHistoryDeleteMany },
        physicalDocumentCustody: { deleteMany: txCustodyDeleteMany },
        documentRecord: { updateMany: txDocUpdateMany },
        serviceCase: { delete: txCaseDelete },
      };

      prismaRef = makePrisma({
        tx,
        serviceCase: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'sc-1',
            tenantId: 'tenant-1',
            companyId: 'comp-1',
            branchId: 'branch-1',
            caseCode: 'FF-APP-AF557D',
            orderCode: 'FF-ORD-AF557D',
            customerId: 'cus-1',
            category: 'AIRPORT_PICKUPS',
            sellingPrice: 20000,
            supplierCost: 10000,
            profitAmount: 10000,
            invoices: [{ id: 'inv-1', invoiceNumber: 'FF-INV-2027-AA11', totalAmount: 20000, paidAmount: 20000, status: 'PAID', isCancelled: false }],
            commissions: [{ id: 'com-1', beneficiaryId: 'emp-1', commissionAmt: 2000, status: 'SETTLED' }],
            passportCustody: [{ id: 'pc-1', officeHoldsPassport: true, officeHoldsDocs: false, deliveredDate: null }],
          }),
        },
      });
      const service = new OperationsService(prismaRef, mockAudit);

      const res = await service.deleteCase('tenant-1', 'u-sa', 'sc-1', superAdminUser);

      expect(res.ok).toBe(true);
      expect(res.deletedInvoiceCount).toBe(1);
      expect(res.deletedInvoiceTotal).toBe(20000);
      expect(res.deletedPaymentCount).toBe(1);
      expect(res.deletedPaymentTotal).toBe(20000);
      expect(res.deletedCreditNoteCount).toBe(1);
      expect(res.deletedRefundTotal).toBe(3000);
      expect(res.deletedCommissionCount).toBe(1);
      expect(res.deletedCommissionTotal).toBe(2000);
      expect(res.reversedJournalCount).toBe(2);
      expect(res.hadPassportHeld).toBe(true);

      // Verify exact deletion sequence and isolation (only sc-1 and its inv-1)
      expect(txPaymentDeleteMany).toHaveBeenCalledWith({ where: { invoiceId: { in: ['inv-1'] } } });
      expect(txCreditNoteDeleteMany).toHaveBeenCalledWith({
        where: { tenantId: 'tenant-1', invoiceId: { in: ['inv-1'] } },
      });
      expect(txInvoiceDeleteMany).toHaveBeenCalledWith({
        where: { tenantId: 'tenant-1', serviceCaseId: 'sc-1' },
      });
      expect(txCommissionDeleteMany).toHaveBeenCalledWith({
        where: { tenantId: 'tenant-1', serviceCaseId: 'sc-1' },
      });
      expect(txCaseDelete).toHaveBeenCalledWith({ where: { id: 'sc-1' } });

      // Verify both journals were marked REVERSED and mirrored with preserved branch & type tags
      expect(txJournalUpdate).toHaveBeenCalledTimes(2);
      expect(txJournalCreate).toHaveBeenCalledTimes(2);
      const commRevCall = txJournalCreate.mock.calls[0][0].data;
      expect(commRevCall.reversalOfId).toBe('je-comm-1');
      expect(commRevCall.entryDate).toEqual(entryDate);
      expect(commRevCall.description).toContain('[EXPENSE] [JSR-L3]');
      expect(commRevCall.description).toContain('FF-APP-AF557D');
      expect(commRevCall.lines.create).toEqual([
        { accountId: 'acc-comm', debit: 0, credit: 2000, currency: 'BDT', exchangeRate: 1 },
        { accountId: 'acc-cash', debit: 2000, credit: 0, currency: 'BDT', exchangeRate: 1 },
      ]);

      const refRevCall = txJournalCreate.mock.calls[1][0].data;
      expect(refRevCall.reversalOfId).toBe('je-ref-1');
      expect(refRevCall.description).toContain('[REFUND] [JSR-L3]');
      expect(refRevCall.lines.create).toEqual([
        { accountId: 'acc-ref', debit: 0, credit: 3000, currency: 'BDT', exchangeRate: 1 },
        { accountId: 'acc-cash', debit: 3000, credit: 0, currency: 'BDT', exchangeRate: 1 },
      ]);

      expect(mockAudit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SERVICE_CASE_DELETED',
          entityId: 'sc-1',
        }),
      );
    });
  });
});
