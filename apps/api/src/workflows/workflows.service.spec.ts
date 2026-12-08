import { ForbiddenException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { WorkflowsService } from './workflows.service';

describe('WorkflowsService', () => {
  const mockPrisma = {
    workflowInstance: {
      findFirst: jest.fn(),
    },
  } as unknown as PrismaService;

  const mockAudit = { log: jest.fn() } as unknown as AuditService;

  it('blocks maker-checker self-approval', async () => {
    (mockPrisma.workflowInstance.findFirst as jest.Mock).mockResolvedValue({
      id: 'wf-1',
      tenantId: 't1',
      requestedBy: 'user-1',
      currentStep: 1,
      steps: [{ id: 's-1', stepOrder: 1, status: 'PENDING' }],
    });

    const service = new WorkflowsService(mockPrisma, mockAudit);

    await expect(
      service.decideStep('t1', 'user-1', 'wf-1', 'APPROVED'),
    ).rejects.toThrow(ForbiddenException);
  });
});
