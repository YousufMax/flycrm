import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class WorkflowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async startWorkflow(
    tenantId: string,
    requestedBy: string,
    input: {
      companyId: string;
      entityType: string;
      entityId: string;
      mode?: 'SEQUENTIAL' | 'PARALLEL';
      approverRoles: string[];
    },
  ) {
    const instance = await this.prisma.workflowInstance.create({
      data: {
        tenantId,
        companyId: input.companyId,
        entityType: input.entityType,
        entityId: input.entityId,
        mode: input.mode ?? 'SEQUENTIAL',
        requestedBy,
        steps: {
          create: input.approverRoles.map((role, idx) => ({
            stepOrder: idx + 1,
            approverRole: role,
          })),
        },
      },
      include: { steps: true },
    });

    await this.auditService.log({
      tenantId,
      actorId: requestedBy,
      action: 'WORKFLOW_STARTED',
      entityType: input.entityType,
      entityId: input.entityId,
    });

    return instance;
  }

  async decideStep(
    tenantId: string,
    actorId: string,
    instanceId: string,
    decision: 'APPROVED' | 'REJECTED',
    comments?: string,
  ) {
    const instance = await this.prisma.workflowInstance.findFirst({
      where: { id: instanceId, tenantId },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });
    if (!instance) {
      throw new NotFoundException('Workflow instance not found');
    }

    // Maker-Checker: prevent self-approval
    if (instance.requestedBy === actorId) {
      throw new ForbiddenException(
        'Segregation of duties violation: requester cannot approve their own workflow.',
      );
    }

    const pendingStep = instance.steps.find(
      (s) => s.status === 'PENDING' && s.stepOrder === instance.currentStep,
    );
    if (!pendingStep) {
      throw new BadRequestException('No active pending step in workflow');
    }

    await this.prisma.workflowStep.update({
      where: { id: pendingStep.id },
      data: {
        status: decision,
        approverId: actorId,
        comments,
        decidedAt: new Date(),
      },
    });

    const isLastStep = instance.currentStep >= instance.steps.length;
    const nextInstanceStatus =
      decision === 'REJECTED'
        ? 'REJECTED'
        : isLastStep
          ? 'APPROVED'
          : 'PENDING';

    const updated = await this.prisma.workflowInstance.update({
      where: { id: instance.id },
      data: {
        status: nextInstanceStatus,
        currentStep:
          decision === 'APPROVED' && !isLastStep
            ? instance.currentStep + 1
            : instance.currentStep,
      },
      include: { steps: true },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: `WORKFLOW_${decision}`,
      entityType: instance.entityType,
      entityId: instance.entityId,
      afterJson: { step: pendingStep.stepOrder, comments },
    });

    return updated;
  }
}
