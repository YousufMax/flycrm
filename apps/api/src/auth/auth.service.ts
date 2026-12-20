import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataScope, PermissionAction, UserCategory } from '@fly-foreign/shared';
import { randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { hashSecret, verifySecret } from './password.util';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, EffectivePermission } from './auth.types';

export interface LoginDto {
  identifier: string;
  password: string;
  mfaCode?: string;
}

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
  deviceName?: string;
}

@Injectable()
export class AuthService {
  private readonly lockoutEnabled = process.env.AUTH_LOCKOUT_ENABLED === 'true';
  private readonly maxFailedAttempts = 5;
  private readonly lockoutMinutes = 15;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  async login(dto: LoginDto, meta: RequestMeta) {
    if (process.env.SKIP_DB_CONNECT === 'true') {
      throw new ServiceUnavailableException(
        'Database is not connected yet. Start PostgreSQL / Docker to log in.',
      );
    }

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: dto.identifier }, { username: dto.identifier }],
        deletedAt: null,
      },
      include: {
        roleAssignments: {
          include: {
            role: {
              include: { permissions: true },
            },
          },
        },
      },
    });

    if (!user) {
      await this.recordLoginAttempt(null, null, dto.identifier, false, 'USER_NOT_FOUND', meta);
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.isSuspended) {
      await this.recordLoginAttempt(user.id, user.tenantId, dto.identifier, false, 'ACCOUNT_SUSPENDED', meta);
      throw new ForbiddenException('Account is suspended. Contact administrator.');
    }

    if (!user.isActive) {
      await this.recordLoginAttempt(user.id, user.tenantId, dto.identifier, false, 'ACCOUNT_INACTIVE', meta);
      throw new ForbiddenException('Account is pending management approval.');
    }

    if (this.lockoutEnabled && user.lockedUntil && user.lockedUntil > new Date()) {
      await this.recordLoginAttempt(user.id, user.tenantId, dto.identifier, false, 'ACCOUNT_LOCKED', meta);
      throw new ForbiddenException('Account temporarily locked due to failed login attempts.');
    }

    const passwordValid = await verifySecret(user.passwordHash, dto.password);
    if (!passwordValid) {
      if (this.lockoutEnabled) {
        const nextAttempts = user.failedLoginAttempts + 1;
        const shouldLock = nextAttempts >= this.maxFailedAttempts;
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: nextAttempts,
            lockedUntil: shouldLock
              ? new Date(Date.now() + this.lockoutMinutes * 60 * 1000)
              : null,
          },
        });
      }
      await this.recordLoginAttempt(user.id, user.tenantId, dto.identifier, false, 'INVALID_PASSWORD', meta);
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.mfaEnabled) {
      if (!dto.mfaCode) {
        throw new UnauthorizedException('MFA verification code required');
      }
      const mfaOk = user.mfaSecretEncrypted
        ? authenticator.verify({ token: dto.mfaCode, secret: user.mfaSecretEncrypted })
        : false;
      if (!mfaOk) {
        await this.recordLoginAttempt(user.id, user.tenantId, dto.identifier, false, 'INVALID_MFA', meta);
        throw new UnauthorizedException('Invalid MFA code');
      }
    }

    const permissions: EffectivePermission[] = user.roleAssignments.flatMap((ra) =>
      ra.role.permissions.map((p) => ({
        resource: p.resource,
        action: p.action as PermissionAction,
        scope: p.scope as DataScope,
        companyId: ra.companyId,
        branchId: ra.branchId,
        departmentId: ra.departmentId,
      })),
    );

    const sessionId = randomUUID();
    const refreshToken = randomUUID() + '.' + randomUUID();
    const refreshTokenHash = await hashSecret(refreshToken);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
        },
      }),
      this.prisma.userSession.create({
        data: {
          id: sessionId,
          userId: user.id,
          refreshTokenHash,
          deviceName: meta.deviceName,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      }),
    ]);

    await this.recordLoginAttempt(user.id, user.tenantId, dto.identifier, true, undefined, meta);

    const payload: Omit<AuthenticatedUser, 'permissions'> = {
      userId: user.id,
      tenantId: user.tenantId,
      username: user.username,
      email: user.email,
      category: user.category as UserCategory,
      sessionId,
    };

    const jwtSecret = this.configService.get<string>('JWT_ACCESS_SECRET');
    if (!jwtSecret && process.env.NODE_ENV === 'production') {
      throw new Error('JWT_ACCESS_SECRET must be set in production');
    }
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: jwtSecret || 'dev_access_secret_change_me',
      expiresIn: this.configService.get<string>('JWT_ACCESS_TTL', '15m'),
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        tenantId: user.tenantId,
        username: user.username,
        email: user.email,
        category: user.category,
        preferredLocale: user.preferredLocale,
        mfaEnabled: user.mfaEnabled,
      },
    };
  }

  async setupMfa(userId: string, tenantId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId, deletedAt: null },
    });
    if (!user) {
      throw new BadRequestException('User not found');
    }
    const secret = authenticator.generateSecret();
    const issuer = this.configService.get<string>('MFA_ISSUER', 'FlyForeignERP');
    const otpauthUrl = authenticator.keyuri(user.email, issuer, secret);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { mfaSecretEncrypted: secret },
    });

    return { secret, otpauthUrl };
  }

  async enableMfa(userId: string, tenantId: string, code: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId, deletedAt: null },
    });
    if (!user || !user.mfaSecretEncrypted) {
      throw new BadRequestException('MFA setup not initiated');
    }
    const valid = authenticator.verify({
      token: code,
      secret: user.mfaSecretEncrypted,
    });
    if (!valid) {
      throw new BadRequestException('Invalid verification code');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: { mfaEnabled: true },
    });
    await this.auditService.log({
      tenantId,
      actorId: userId,
      action: 'MFA_ENABLED',
      entityType: 'User',
      entityId: userId,
    });
    return { mfaEnabled: true };
  }

  async listSessions(userId: string) {
    return this.prisma.userSession.findMany({
      where: { userId, revokedAt: null },
      select: {
        id: true,
        deviceName: true,
        ipAddress: true,
        userAgent: true,
        lastActiveAt: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { lastActiveAt: 'desc' },
    });
  }

  async revokeSession(userId: string, tenantId: string, sessionId: string) {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.auditService.log({
      tenantId,
      actorId: userId,
      action: 'SESSION_REVOKED',
      entityType: 'UserSession',
      entityId: sessionId,
    });
    return { revoked: true };
  }

  private async recordLoginAttempt(
    userId: string | null,
    tenantId: string | null,
    identifier: string,
    success: boolean,
    failReason: string | undefined,
    meta: RequestMeta,
  ) {
    await this.prisma.loginHistory.create({
      data: {
        userId,
        tenantId,
        identifier,
        success,
        failReason,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });
  }
}
