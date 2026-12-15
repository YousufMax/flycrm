import { describe, it, expect, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

describe('PostgreSQL Real DB Integration', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('connects to PostgreSQL and verifies Super Admin, PayrollRun, and Custody tables', async () => {
    const admin = await prisma.user.findFirst({
      where: { email: 'yousuf91013@gmail.com' },
      select: { id: true, email: true, category: true },
    });
    expect(admin).toBeTruthy();
    expect(admin?.category).toBe('SUPER_ADMIN');

    const payrollRuns = await prisma.payrollRun.count();
    expect(payrollRuns).toBeGreaterThan(0);

    const custodyCount = await prisma.physicalDocumentCustody.count();
    expect(custodyCount).toBeGreaterThanOrEqual(0);
  });
});
