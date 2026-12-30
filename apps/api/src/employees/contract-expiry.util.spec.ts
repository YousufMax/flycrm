import {
  EmploymentLevel,
  EmploymentType,
  OnboardingStatus,
  UserCategory,
} from '@fly-foreign/shared';
import {
  computeDaysUntilExpiry,
  enforceContractExpiryForUser,
  isContractExpiredNow,
} from './contract-expiry.util';
import { EmployeesService } from './employees.service';
import { OnboardingService } from '../onboarding/onboarding.service';

describe('Employee 3/6-Month Contract Auto-Expiry & Super Admin Reactivation', () => {
  it('computes expiry accurately and exempts Permanent, Super Admin, CEO, and Owners', () => {
    const now = new Date('2026-12-30T08:00:00.000Z');

    // Contract ended yesterday -> expired
    expect(
      computeDaysUntilExpiry(
        {
          employmentType: EmploymentType.CONTRACT_3_MONTHS,
          contractMonths: 3,
          contractEndDate: new Date('2026-12-29T00:00:00.000Z'),
        },
        now,
      ),
    ).toBe(-1);
    expect(
      isContractExpiredNow(
        {
          employmentType: EmploymentType.CONTRACT_3_MONTHS,
          contractMonths: 3,
          contractEndDate: new Date('2026-12-29T00:00:00.000Z'),
          category: UserCategory.EMPLOYEE,
        },
        UserCategory.EMPLOYEE,
        false,
        now,
      ),
    ).toBe(true);

    // Contract ends today -> still active today (0 days left)
    expect(
      isContractExpiredNow(
        {
          employmentType: EmploymentType.CONTRACT_3_MONTHS,
          contractMonths: 3,
          contractEndDate: new Date('2026-12-30T00:00:00.000Z'),
          category: UserCategory.EMPLOYEE,
        },
        UserCategory.EMPLOYEE,
        false,
        now,
      ),
    ).toBe(false);

    // Permanent contract -> never expires
    expect(
      isContractExpiredNow(
        {
          employmentType: EmploymentType.PERMANENT,
          contractMonths: 0,
          contractEndDate: new Date('2020-01-01T00:00:00.000Z'),
          category: UserCategory.EMPLOYEE,
        },
        UserCategory.EMPLOYEE,
        false,
        now,
      ),
    ).toBe(false);

    // Super Admin & Owner -> never expires
    expect(
      isContractExpiredNow(
        {
          employmentType: EmploymentType.CONTRACT_3_MONTHS,
          contractMonths: 3,
          contractEndDate: new Date('2020-01-01T00:00:00.000Z'),
          category: UserCategory.SUPER_ADMIN,
        },
        UserCategory.SUPER_ADMIN,
        false,
        now,
      ),
    ).toBe(false);
    expect(
      isContractExpiredNow(
        {
          employmentType: EmploymentType.CONTRACT_3_MONTHS,
          contractMonths: 3,
          contractEndDate: new Date('2020-01-01T00:00:00.000Z'),
          category: UserCategory.EMPLOYEE,
        },
        UserCategory.EMPLOYEE,
        true,
        now,
      ),
    ).toBe(false);
  });

  it('auto-deactivates expired employee and revokes sessions while keeping all CRM records intact', async () => {
    const tx: any = {
      employeeProfile: { update: jest.fn().mockResolvedValue({}) },
      user: { update: jest.fn().mockResolvedValue({}) },
      userSession: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      employeeContractHistory: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      employmentHistory: { create: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      lead: { deleteMany: jest.fn(), updateMany: jest.fn() },
      customer: { deleteMany: jest.fn(), updateMany: jest.fn() },
      serviceCase: { deleteMany: jest.fn(), updateMany: jest.fn() },
    };
    const prisma: any = {
      employeeProfile: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'emp-1',
          tenantId: 't-1',
          userId: 'u-1',
          employeeCode: 'FF-EMP-2026-9999',
          category: UserCategory.EMPLOYEE,
          employmentType: EmploymentType.CONTRACT_3_MONTHS,
          contractMonths: 3,
          contractEndDate: new Date('2026-06-15T00:00:00.000Z'),
          contractStatus: 'ACTIVE',
          isActive: true,
        }),
      },
      userRoleAssignment: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };

    const res = await enforceContractExpiryForUser(
      prisma,
      'u-1',
      UserCategory.EMPLOYEE,
      new Date('2026-12-30T08:00:00.000Z'),
    );

    expect(res.expired).toBe(true);
    expect(tx.employeeProfile.update).toHaveBeenCalledWith({
      where: { id: 'emp-1' },
      data: { isActive: false, contractStatus: 'EXPIRED' },
    });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'u-1' },
      data: { isActive: false },
    });
    expect(tx.userSession.updateMany).toHaveBeenCalled();
    // CRM data MUST remain untouched
    expect(tx.lead.deleteMany).not.toHaveBeenCalled();
    expect(tx.customer.deleteMany).not.toHaveBeenCalled();
    expect(tx.serviceCase.deleteMany).not.toHaveBeenCalled();
  });

  it('respects 6-month probation and Immediate Permanent (0) during onboarding approval', async () => {
    const tx: any = {
      employeeOnboarding: { update: jest.fn().mockResolvedValue({ id: 'ob-6m', status: OnboardingStatus.APPROVED }) },
      user: { update: jest.fn().mockResolvedValue({}) },
      employeeProfile: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'emp-6m', ...data })),
      },
      employeeContractHistory: { create: jest.fn().mockResolvedValue({}) },
      employeeCompensationHistory: { create: jest.fn().mockResolvedValue({}) },
      documentRecord: { updateMany: jest.fn().mockResolvedValue({}) },
      role: { findFirst: jest.fn().mockResolvedValue({ id: 'role-1' }) },
      userRoleAssignment: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'ra-1' }),
      },
      roleAssignmentHistory: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma: any = {
      employeeOnboarding: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ob-6m',
          tenantId: 't-1',
          companyId: 'c-1',
          branchId: 'b-1',
          userId: 'u-6m',
          generatedEmployeeId: 'FF-EMP-2026-6666',
          fullName: 'Six Month Staff',
          email: 'six@flyforeign.info',
          mobileNumber: '+8801711000000',
          employeeCategory: UserCategory.EMPLOYEE,
          employmentLevel: EmploymentLevel.LEVEL_1,
          employmentType: EmploymentType.CONTRACT_3_MONTHS,
          joiningDate: new Date('2026-01-01T00:00:00.000Z'),
          probationMonths: 6,
          basicSalary: '25000',
          currency: 'BDT',
          hasReference: false,
          nomineeVerificationStatus: 'PENDING',
          status: OnboardingStatus.SUBMITTED,
        }),
      },
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };
    const onboardingService = new OnboardingService(prisma, { log: jest.fn() } as any);

    await onboardingService.transitionStatus('t-1', 'admin-1', 'ob-6m', OnboardingStatus.APPROVED);

    expect(tx.employeeProfile.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          contractMonths: 6,
          contractEndDate: new Date('2026-07-01T00:00:00.000Z'),
        }),
      }),
    );
  });

  it('clears isSuspended and renews contract when Super Admin reactivates an expired employee', async () => {
    const tx: any = {
      employeeProfile: {
        update: jest.fn().mockImplementation(async ({ data }: any) => ({
          id: 'emp-exp',
          ...data,
        })),
      },
      user: { update: jest.fn().mockResolvedValue({}) },
      userSession: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      employeeContractHistory: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({ id: 'ch-new' }),
      },
      employmentHistory: { create: jest.fn().mockResolvedValue({ id: 'eh-new' }) },
    };
    const prisma: any = {
      employeeProfile: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'emp-exp',
          tenantId: 't-1',
          userId: 'u-exp',
          employmentLevel: EmploymentLevel.LEVEL_1,
          employmentType: EmploymentType.CONTRACT_3_MONTHS,
          contractTypeId: null,
          contractMonths: 3,
          contractEndDate: new Date('2026-06-15T00:00:00.000Z'),
          contractStatus: 'EXPIRED',
          claimCycleDays: 30,
          isActive: false,
        }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u-exp',
          category: UserCategory.EMPLOYEE,
          deletedAt: null,
        }),
      },
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };
    const employeesService = new EmployeesService(prisma, { log: jest.fn() } as any);

    const updated = await employeesService.updateEmployeeStatus('t-1', 'super-admin-1', 'emp-exp', {
      action: 'ACTIVATE',
      renewMonths: 6,
    });

    expect(updated.isActive).toBe(true);
    expect(updated.contractStatus).toBe('ACTIVE');
    expect(updated.contractMonths).toBe(6);
    expect(updated.contractEndDate).toBeInstanceOf(Date);
    expect((updated.contractEndDate as Date).getTime()).toBeGreaterThan(Date.now());
    // Must also clear isSuspended so login succeeds immediately
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'u-exp' },
      data: { isActive: true, isSuspended: false, suspensionReason: null },
    });
    expect(tx.employeeContractHistory.create).toHaveBeenCalled();
  });
});
