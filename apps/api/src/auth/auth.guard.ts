import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataScope, PermissionAction } from '@fly-foreign/shared';
import { Request } from 'express';
import { enforceContractExpiryForUser } from '../employees/contract-expiry.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, EffectivePermission } from './auth.types';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException('Authentication token is required');
    }

    try {
      const jwtSecret = this.configService.get<string>('JWT_ACCESS_SECRET');
      if (!jwtSecret && process.env.NODE_ENV === 'production') {
        throw new UnauthorizedException('JWT configuration missing in production');
      }
      const payload = await this.jwtService.verifyAsync<
        Omit<AuthenticatedUser, 'permissions'> & { permissions?: EffectivePermission[] }
      >(token, {
        secret: jwtSecret || 'dev_access_secret_change_me',
      });

      const [userRecord, sessionRecord, empRecord] = await Promise.all([
        this.prisma.user.findFirst({
          where: { id: payload.userId, deletedAt: null },
          select: { isActive: true, isSuspended: true, category: true },
        }),
        payload.sessionId
          ? this.prisma.userSession.findFirst({
              where: { id: payload.sessionId, userId: payload.userId },
              select: { revokedAt: true, expiresAt: true },
            })
          : null,
        this.prisma.employeeProfile.findFirst({
          where: { tenantId: payload.tenantId, userId: payload.userId },
          select: { branchId: true, companyId: true },
        }),
      ]);

      if (!userRecord || !userRecord.isActive || userRecord.isSuspended) {
        throw new UnauthorizedException('User account is suspended or inactive');
      }
      if (
        payload.sessionId &&
        (!sessionRecord || sessionRecord.revokedAt !== null || sessionRecord.expiresAt <= new Date())
      ) {
        throw new UnauthorizedException('Session has been revoked or expired');
      }

      const liveCategory = userRecord.category as AuthenticatedUser['category'];

      const guardContractCheck = await enforceContractExpiryForUser(
        this.prisma,
        payload.userId,
        liveCategory,
      );
      if (guardContractCheck.expired) {
        throw new UnauthorizedException(
          'Your employment contract has expired. Account is now inactive.',
        );
      }

      // Always resolve live permissions & role metadata from DB on every request
      // so role/permission revocations take effect immediately even for existing JWTs.
      const now = new Date();
      const assignments = await this.prisma.userRoleAssignment.findMany({
        where: {
          userId: payload.userId,
          isActive: true,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        include: {
          role: {
            include: {
              permissions: { where: { isEnabled: true } },
            },
          },
        },
      });

      const activeAssignments = assignments.filter((a) => a.role.isActive);
      const isOwnership = activeAssignments.some((a) => a.role.isOwnership);
      const sensitiveFieldsVisible = activeAssignments.some(
        (a) => a.role.sensitiveFieldsVisible || a.role.isOwnership,
      );
      const roleCodes = activeAssignments.map((a) => a.role.code);

      const permissions: EffectivePermission[] = activeAssignments.flatMap((ra) =>
        ra.role.permissions.map((p) => ({
          resource: p.resource,
          action: p.action as PermissionAction,
          scope: p.scope as DataScope,
          companyId: ra.companyId ?? empRecord?.companyId ?? null,
          branchId: ra.branchId ?? empRecord?.branchId ?? null,
          departmentId: ra.departmentId,
        })),
      );

      request.user = {
        ...payload,
        category: liveCategory,
        isOwnership,
        sensitiveFieldsVisible,
        roleCodes,
        permissions,
      };
      return true;
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException('Invalid or expired authentication token');
    }
  }

  private extractToken(request: Request): string | undefined {
    const cookieToken = request.cookies?.access_token as string | undefined;
    if (cookieToken) {
      return cookieToken;
    }

    const authHeader = request.headers.authorization;
    if (!authHeader) {
      return undefined;
    }
    const [type, token] = authHeader.split(' ');
    return type === 'Bearer' ? token : undefined;
  }
}
