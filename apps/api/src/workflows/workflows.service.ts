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
    if (!Array.isArray(input.approverRoles) || input.approverRoles.length === 0) {
      throw new BadRequestException('At least one approver role is required to start a workflow.');
    }
    const mode = input.mode ?? 'SEQUENTIAL';
    if (mode !== 'SEQUENTIAL' && mode !== 'PARALLEL') {
      throw new BadRequestException('Workflow mode must be SEQUENTIAL or PARALLEL.');
    }
    const company = await this.prisma.company.findFirst({
      where: { id: input.companyId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!company) {
      throw new NotFoundException('Company not found in this tenant.');
    }

    const instance = await this.prisma.workflowInstance.create({
      data: {
        tenantId,
        companyId: input.companyId,
        entityType: input.entityType,
        entityId: input.entityId,
        mode,
        requestedBy,
        steps: {
          create: input.approverRoles.map((role, idx) => ({
            stepOrder: idx + 1,
            approverRole: String(role || '').trim().toUpperCase(),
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
    actorContext?: {
      roleCodes?: string[];
      isOwnership?: boolean;
      category?: string;
    },
  ) {
    if (decision !== 'APPROVED' && decision !== 'REJECTED') {
      throw new BadRequestException('Decision must be APPROVED or REJECTED.');
    }

    const instance = await this.prisma.workflowInstance.findFirst({
      where: { id: instanceId, tenantId },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });
    if (!instance) {
      throw new NotFoundException('Workflow instance not found');
    }
    if (instance.status === 'APPROVED' || instance.status === 'REJECTED') {
      throw new BadRequestException('Workflow has already been finalized.');
    }

    // Maker-Checker: prevent self-approval
    if (instance.requestedBy === actorId) {
      throw new ForbiddenException(
        'Segregation of duties violation: requester cannot approve their own workflow.',
      );
    }

    const actorRoles = new Set(
      [
        ...(actorContext?.roleCodes ?? []),
        ...(actorContext?.category ? [actorContext.category] : []),
      ].map((r) => r.trim().toUpperCase()),
    );
    const hasRoleMatch = (approverRole?: string | null) => {
      if (!actorContext || actorContext.isOwnership) return true;
      const reqRole = String(approverRole || '').trim().toUpperCase();
      return !reqRole || actorRoles.has(reqRole);
    };

    const isParallel = instance.mode === 'PARALLEL';
    const pendingStep = isParallel
      ? instance.steps.find((s) => s.status === 'PENDING' && hasRoleMatch(s.approverRole)) ??
        instance.steps.find((s) => s.status === 'PENDING')
      : instance.steps.find(
          (s) => s.status === 'PENDING' && s.stepOrder === instance.currentStep,
        );

    if (!pendingStep) {
      throw new BadRequestException('No active pending step in workflow');
    }

    if (!hasRoleMatch(pendingStep.approverRole)) {
      throw new ForbiddenException(
        `Approver role mismatch: this step requires role "${pendingStep.approverRole}".`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // Optimistic concurrency guard: only update if still PENDING
      const claim = await tx.workflowStep.updateMany({
        where: { id: pendingStep.id, status: 'PENDING' },
        data: {
          status: decision,
          approverId: actorId,
          comments,
          decidedAt: new Date(),
        },
      });
      if (claim.count === 0) {
        throw new BadRequestException('This workflow step has already been decided.');
      }

      const freshSteps = await tx.workflowStep.findMany({
        where: { instanceId: instance.id },
        orderBy: { stepOrder: 'asc' },
      });
      const remainingPending = freshSteps.filter((s) => s.status === 'PENDING');
      const nextInstanceStatus =
        decision === 'REJECTED'
          ? 'REJECTED'
          : remainingPending.length === 0
            ? 'APPROVED'
            : 'PENDING';
      const nextStepOrder =
        decision === 'APPROVED' && remainingPending.length > 0
          ? remainingPending[0].stepOrder
          : instance.currentStep;

      return tx.workflowInstance.update({
        where: { id: instance.id },
        data: {
          status: nextInstanceStatus,
          currentStep: nextStepOrder,
        },
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
      });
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
