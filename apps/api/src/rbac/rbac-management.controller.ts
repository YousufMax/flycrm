import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  assignUserRoleSchema,
  createAccessRequestSchema,
  createCustomPermissionSchema,
  createRoleSchema,
  PermissionAction,
  reviewAccessRequestSchema,
  updateRoleSchema,
} from '@fly-foreign/shared';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { RequirePermission } from './rbac.decorator';
import { RbacGuard } from './rbac.guard';
import { RbacManagementService } from './rbac-management.service';

@ApiTags('RBAC & Permissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('rbac')
export class RbacManagementController {
  constructor(private readonly rbacService: RbacManagementService) {}

  @Get('catalog')
  getCatalog() {
    return this.rbacService.getCatalog();
  }

  @Get('me')
  getMyPermissions(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.rbacService.getMyPermissions(req.user);
  }

  @Get('roles')
  @RequirePermission('roles_permissions', PermissionAction.VIEW)
  listRoles(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('search') search?: string,
    @Query('category') category?: string,
  ) {
    return this.rbacService.listRoles(req.user.tenantId, search, category);
  }

  @Post('roles')
  @RequirePermission('roles_permissions', PermissionAction.CREATE)
  createRole(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() rawBody: unknown,
  ) {
    const parsed = createRoleSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.rbacService.createRole(req.user.tenantId, req.user, parsed.data);
  }

  @Patch('roles/:id')
  @RequirePermission('roles_permissions', PermissionAction.EDIT)
  updateRole(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateRoleSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.rbacService.updateRole(req.user.tenantId, req.user, id, parsed.data);
  }

  @Post('roles/:id/clone')
  @RequirePermission('roles_permissions', PermissionAction.CREATE)
  cloneRole(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { name: string; code: string },
  ) {
    if (!body?.name || !body?.code) {
      throw new BadRequestException('name and code are required');
    }
    return this.rbacService.cloneRole(req.user.tenantId, req.user, id, body.name, body.code);
  }

  @Delete('roles/:id')
  @RequirePermission('roles_permissions', PermissionAction.DELETE)
  deleteRole(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.rbacService.deleteRole(req.user.tenantId, req.user, id);
  }

  @Get('custom-permissions')
  @RequirePermission('roles_permissions', PermissionAction.VIEW)
  listCustomPermissions(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.rbacService.listCustomPermissions(req.user.tenantId);
  }

  @Post('custom-permissions')
  @RequirePermission('roles_permissions', PermissionAction.CONFIGURE)
  createCustomPermission(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() rawBody: unknown,
  ) {
    const parsed = createCustomPermissionSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.rbacService.createCustomPermission(req.user.tenantId, req.user, parsed.data);
  }

  @Get('users')
  @RequirePermission('users', PermissionAction.VIEW)
  listUsers(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.rbacService.listUsersWithRoles(req.user.tenantId);
  }

  @Post('assignments')
  @RequirePermission('roles_permissions', PermissionAction.ASSIGN)
  assignRole(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() rawBody: unknown,
  ) {
    const parsed = assignUserRoleSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.rbacService.assignRoleToUser(req.user.tenantId, req.user, parsed.data);
  }

  @Delete('assignments/:assignmentId')
  @RequirePermission('roles_permissions', PermissionAction.ASSIGN)
  revokeAssignment(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('assignmentId') assignmentId: string,
    @Query('reason') reason?: string,
  ) {
    return this.rbacService.revokeRoleAssignment(
      req.user.tenantId,
      req.user,
      assignmentId,
      reason,
    );
  }

  @Get('assignment-history')
  @RequirePermission('roles_permissions', PermissionAction.VIEW)
  listAssignmentHistory(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.rbacService.listAssignmentHistory(req.user.tenantId);
  }

  @Post('users/:userId/suspend')
  @RequirePermission('users', PermissionAction.MANAGE)
  suspendUser(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('userId') userId: string,
  ) {
    return this.rbacService.setUserActiveStatus(req.user.tenantId, req.user, userId, false);
  }

  @Post('users/:userId/activate')
  @RequirePermission('users', PermissionAction.MANAGE)
  activateUser(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('userId') userId: string,
  ) {
    return this.rbacService.setUserActiveStatus(req.user.tenantId, req.user, userId, true);
  }

  @Post('users/:userId/revoke-sessions')
  @RequirePermission('users', PermissionAction.MANAGE)
  revokeSessions(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('userId') userId: string,
  ) {
    return this.rbacService.revokeUserSessions(req.user.tenantId, req.user, userId);
  }

  @Get('access-requests')
  @RequirePermission('roles_permissions', PermissionAction.VIEW)
  listAccessRequests(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.rbacService.listAccessRequests(req.user.tenantId);
  }

  @Post('access-requests')
  @RequirePermission('roles_permissions', PermissionAction.VIEW)
  createAccessRequest(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() rawBody: unknown,
  ) {
    const parsed = createAccessRequestSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.rbacService.createAccessRequest(req.user.tenantId, req.user, parsed.data);
  }

  @Patch('access-requests/:id')
  @RequirePermission('roles_permissions', PermissionAction.APPROVE)
  reviewAccessRequest(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = reviewAccessRequestSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.rbacService.reviewAccessRequest(
      req.user.tenantId,
      req.user,
      id,
      parsed.data.status,
      parsed.data.notes,
    );
  }

  @Get('audit-logs')
  @RequirePermission('audit', PermissionAction.VIEW)
  listAuditLogs(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.rbacService.listAuditLogs(req.user.tenantId);
  }
}

@ApiTags('RBAC Public')
@Controller('rbac')
export class PublicRbacController {
  constructor(private readonly rbacService: RbacManagementService) {}

  /**
   * Public read-only catalog of active, non-privileged roles for Employee Registration.
   * Excludes Ownership, Executive, Super Admin, and Security Admin roles.
   */
  @Get('roles/public')
  listPublicRoles() {
    return this.rbacService.listPublicRoles();
  }
}
