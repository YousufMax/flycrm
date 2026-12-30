import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PermissionAction } from '@fly-foreign/shared';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { WorkflowsService } from './workflows.service';

@ApiTags('Workflows')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('workflows')
export class WorkflowsController {
  constructor(private readonly workflowsService: WorkflowsService) {}

  @Post()
  @RequirePermission('workflows', PermissionAction.CREATE)
  start(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId: string;
      entityType: string;
      entityId: string;
      mode?: 'SEQUENTIAL' | 'PARALLEL';
      approverRoles: string[];
    },
  ) {
    return this.workflowsService.startWorkflow(req.user.tenantId, req.user.userId, body);
  }

  @Post(':id/decide')
  @RequirePermission('workflows', PermissionAction.APPROVE)
  decide(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED'; comments?: string },
  ) {
    return this.workflowsService.decideStep(
      req.user.tenantId,
      req.user.userId,
      id,
      body.decision,
      body.comments,
      {
        roleCodes: req.user.roleCodes ?? [],
        isOwnership: Boolean(req.user.isOwnership),
        category: req.user.category,
      },
    );
  }
}
