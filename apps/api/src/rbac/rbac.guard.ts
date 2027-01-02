import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataScope, expandResourceAliases, UserCategory } from '@fly-foreign/shared';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import {
  REQUIRED_PERMISSION_KEY,
  RequiredPermissionMetadata,
} from './rbac.decorator';

const OWNERSHIP_PROTECTED_RESOURCES = new Set(['ownership', 'system_config']);

@Injectable()
export class RbacGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<RequiredPermissionMetadata>(
      REQUIRED_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!required) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Missing authenticated user context');
    }

    // Ownership-level authority is separate from Super Admin:
    // Super Admin cannot bypass ownership-protected resources unless explicitly granted.
    if (user.isOwnership) {
      return true;
    }

    if (
      user.category === UserCategory.SUPER_ADMIN &&
      !OWNERSHIP_PROTECTED_RESOURCES.has(required.resource)
    ) {
      return true;
    }

    const acceptedResources = OWNERSHIP_PROTECTED_RESOURCES.has(required.resource)
      ? [required.resource]
      : expandResourceAliases(required.resource);

    const matching = user.permissions.filter(
      (p) =>
        acceptedResources.includes(p.resource) && p.action === required.action,
    );

    if (matching.length === 0) {
      throw new ForbiddenException(
        `Insufficient permission: ${required.action} on ${required.resource}`,
      );
    }

    const body = (request.body as Record<string, unknown> | undefined) ?? {};
    const targetCompanyId =
      (request.params?.companyId as string | undefined) ||
      (request.query?.companyId as string | undefined) ||
      (body.companyId as string | undefined);

    const targetBranchId =
      (request.params?.branchId as string | undefined) ||
      (request.query?.branchId as string | undefined) ||
      (body.branchId as string | undefined);

    const targetDepartmentId =
      (request.params?.departmentId as string | undefined) ||
      (request.query?.departmentId as string | undefined) ||
      (body.departmentId as string | undefined);

    const targetUserId =
      (request.params?.userId as string | undefined) ||
      (request.query?.userId as string | undefined) ||
      (body.userId as string | undefined);

    const hasScopeAccess = matching.some((perm) => {
      switch (perm.scope) {
        case DataScope.GLOBAL:
        case DataScope.ALL_BRANCHES:
          return true;
        case DataScope.COMPANY:
          return !targetCompanyId || !perm.companyId || perm.companyId === targetCompanyId;
        case DataScope.BRANCH: {
          const companyOk = !targetCompanyId || !perm.companyId || perm.companyId === targetCompanyId;
          const branchOk = !targetBranchId || (Boolean(perm.branchId) && perm.branchId === targetBranchId);
          return companyOk && branchOk;
        }
        case DataScope.DEPARTMENT: {
          const companyOk = !targetCompanyId || !perm.companyId || perm.companyId === targetCompanyId;
          const branchOk = !targetBranchId || (Boolean(perm.branchId) && perm.branchId === targetBranchId);
          const deptOk = !targetDepartmentId || (Boolean(perm.departmentId) && perm.departmentId === targetDepartmentId);
          return companyOk && branchOk && deptOk;
        }
        case DataScope.TEAM:
        case DataScope.ASSIGNED:
        case DataScope.OWN:
          return !targetUserId || targetUserId === user.userId;
        default:
          return false;
      }
    });

    if (!hasScopeAccess) {
      throw new ForbiddenException(
        'Access denied for target organization, branch, department, or ownership scope',
      );
    }

    return true;
  }
}
