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
import { randomBytes, randomInt, randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { hashSecret, verifySecret } from './password.util';
import {
  isPasswordResetEmailConfigured,
  sendPasswordResetOtpEmail,
} from './password-reset-mailer';
import { AuditService } from '../audit/audit.service';
import { enforceContractExpiryForUser } from '../employees/contract-expiry.util';
import { Prisma } from '@prisma/client';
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
  private readonly otpTtlMinutes = 5;
  private readonly otpResendCooldownSeconds = 60;
  private readonly otpMaxAttempts = 5;
  private readonly resetTokenTtlMinutes = 10;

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

    const contractCheck = await enforceContractExpiryForUser(
      this.prisma,
      user.id,
      user.category,
    );
    if (contractCheck.expired) {
      await this.recordLoginAttempt(user.id, user.tenantId, dto.identifier, false, 'CONTRACT_EXPIRED', meta);
      const endLabel = contractCheck.contractEndDate
        ? ` (ended ${contractCheck.contractEndDate.toISOString().slice(0, 10)})`
        : '';
      throw new ForbiddenException(
        `Your employment contract has expired${endLabel}. Your account is now inactive. Please contact HR or Super Admin to renew and reactivate your account.`,
      );
    }

    if (!user.isActive) {
      await this.recordLoginAttempt(user.id, user.tenantId, dto.identifier, false, 'ACCOUNT_INACTIVE', meta);
      throw new ForbiddenException('Account is inactive or pending management approval.');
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
    const refreshToken = `${sessionId}.${randomUUID()}.${randomUUID()}`;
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

  async refreshSession(
    refreshToken: string | undefined,
    meta: { ipAddress?: string; userAgent?: string },
  ) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token missing');
    }

    const now = new Date();
    const tokenParts = refreshToken.split('.');
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let matchedSession: Prisma.UserSessionGetPayload<{ include: { user: true } }> | null = null;

    if (tokenParts.length === 3 && uuidRe.test(tokenParts[0])) {
      // O(1) direct session lookup by embedded sessionId prefix
      const candidate = await this.prisma.userSession.findFirst({
        where: {
          id: tokenParts[0],
          revokedAt: null,
          expiresAt: { gt: now },
        },
        include: { user: true },
      });
      if (candidate && (await verifySecret(candidate.refreshTokenHash, refreshToken))) {
        matchedSession = candidate;
      }
    } else if (tokenParts.length === 2) {
      // Bounded backward-compatible fallback for pre-upgrade 2-part tokens (rotated below)
      const sessions = await this.prisma.userSession.findMany({
        where: {
          revokedAt: null,
          expiresAt: { gt: now },
        },
        include: { user: true },
        orderBy: { lastActiveAt: 'desc' },
        take: 10,
      });
      for (const s of sessions) {
        if (await verifySecret(s.refreshTokenHash, refreshToken)) {
          matchedSession = s;
          break;
        }
      }
    }

    if (!matchedSession) {
      throw new UnauthorizedException('Invalid or expired session');
    }

    const user = matchedSession.user;
    if (!user || user.deletedAt || !user.isActive || user.isSuspended) {
      throw new UnauthorizedException('User account is suspended or inactive');
    }

    const refreshContractCheck = await enforceContractExpiryForUser(
      this.prisma,
      user.id,
      user.category,
    );
    if (refreshContractCheck.expired) {
      throw new UnauthorizedException(
        'Employment contract has expired. Please contact HR or Super Admin to renew your account.',
      );
    }

    // Rotate refresh token on every successful refresh (upgrades legacy tokens to 3-part O(1) format)
    const rotatedRefreshToken = `${matchedSession.id}.${randomUUID()}.${randomUUID()}`;
    const rotatedRefreshHash = await hashSecret(rotatedRefreshToken);

    await this.prisma.userSession.update({
      where: { id: matchedSession.id },
      data: {
        refreshTokenHash: rotatedRefreshHash,
        lastActiveAt: now,
        ...(meta.ipAddress ? { ipAddress: meta.ipAddress } : {}),
        ...(meta.userAgent ? { userAgent: meta.userAgent } : {}),
      },
    });

    const payload: Omit<AuthenticatedUser, 'permissions'> = {
      userId: user.id,
      tenantId: user.tenantId,
      username: user.username,
      email: user.email,
      category: user.category as UserCategory,
      sessionId: matchedSession.id,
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
      refreshToken: rotatedRefreshToken,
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
    if (user.mfaEnabled) {
      throw new BadRequestException(
        'MFA is already enabled. Disable existing MFA before configuring a new authenticator.',
      );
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

  async requestPasswordResetOtp(emailRaw: string, meta: RequestMeta) {
    if (process.env.SKIP_DB_CONNECT === 'true') {
      throw new ServiceUnavailableException(
        'Database is not connected yet. Please try again later.',
      );
    }

    if (!isPasswordResetEmailConfigured()) {
      throw new ServiceUnavailableException(
        'Email delivery is currently unavailable. Please configure email service or contact administrator.',
      );
    }

    const email = emailRaw.trim().toLowerCase();
    const genericMessage =
      'If an account with this email exists, a 6-digit verification code has been sent.';
    const genericResponse = {
      ok: true,
      message: genericMessage,
      resendAfterSeconds: this.otpResendCooldownSeconds,
      expiresInSeconds: this.otpTtlMinutes * 60,
    };

    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
        deletedAt: null,
      },
      select: {
        id: true,
        tenantId: true,
        email: true,
        isActive: true,
        isSuspended: true,
      },
    });

    // Generic response prevents account enumeration
    if (!user || !user.isActive || user.isSuspended) {
      return genericResponse;
    }

    const now = new Date();
    const recentCooldown = await this.prisma.passwordResetOtp.findFirst({
      where: {
        userId: user.id,
        invalidatedAt: null,
        consumedAt: null,
        resendAvailableAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
      select: { resendAvailableAt: true },
    });

    if (recentCooldown) {
      const remaining = Math.max(
        1,
        Math.ceil((recentCooldown.resendAvailableAt.getTime() - now.getTime()) / 1000),
      );
      return {
        ...genericResponse,
        resendAfterSeconds: remaining,
      };
    }

    const otp = String(randomInt(100000, 1000000));
    const otpHash = await hashSecret(otp);
    const expiresAt = new Date(now.getTime() + this.otpTtlMinutes * 60 * 1000);
    const resendAvailableAt = new Date(
      now.getTime() + this.otpResendCooldownSeconds * 1000,
    );

    const companySetting = await this.prisma.systemSetting.findFirst({
      where: {
        tenantId: user.tenantId,
        settingKey: 'COMPANY_SETTINGS',
      },
      select: { valueJson: true },
    });
    const companyJson =
      companySetting?.valueJson && typeof companySetting.valueJson === 'object'
        ? (companySetting.valueJson as Record<string, unknown>)
        : null;
    const companyName =
      typeof companyJson?.companyName === 'string' && companyJson.companyName.trim()
        ? companyJson.companyName.trim()
        : 'Fly Foreign';
    const logoUrl =
      typeof companyJson?.logoUrl === 'string' && companyJson.logoUrl.trim()
        ? companyJson.logoUrl.trim()
        : null;

    const createdRecord = await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetOtp.updateMany({
        where: {
          userId: user.id,
          invalidatedAt: null,
          consumedAt: null,
        },
        data: { invalidatedAt: now },
      });

      return tx.passwordResetOtp.create({
        data: {
          tenantId: user.tenantId,
          userId: user.id,
          email: user.email.toLowerCase(),
          otpHash,
          attempts: 0,
          maxAttempts: this.otpMaxAttempts,
          resendAvailableAt,
          expiresAt,
          requestIp: meta.ipAddress?.slice(0, 64) ?? null,
        },
        select: { id: true },
      });
    });

    const emailResult = await sendPasswordResetOtpEmail({
      to: user.email,
      otp,
      companyName,
      logoUrl,
      expiresMinutes: this.otpTtlMinutes,
    });

    if (!emailResult.sent) {
      await this.prisma.passwordResetOtp.update({
        where: { id: createdRecord.id },
        data: { invalidatedAt: new Date() },
      });
      await this.auditService.log({
        tenantId: user.tenantId,
        actorId: user.id,
        action: 'PASSWORD_RESET_OTP_DELIVERY_FAILED',
        entityType: 'PasswordResetOtp',
        entityId: createdRecord.id,
        ipAddress: meta.ipAddress,
        afterJson: { provider: emailResult.provider },
      });
      throw new ServiceUnavailableException(
        'Email delivery is currently unavailable. Please configure email service or contact administrator.',
      );
    }

    await this.auditService.log({
      tenantId: user.tenantId,
      actorId: user.id,
      action: 'PASSWORD_RESET_OTP_REQUESTED',
      entityType: 'PasswordResetOtp',
      entityId: createdRecord.id,
      ipAddress: meta.ipAddress,
      afterJson: { provider: emailResult.provider },
    });

    return genericResponse;
  }

  async verifyPasswordResetOtp(
    emailRaw: string,
    otpRaw: string,
    meta: RequestMeta,
  ) {
    const email = emailRaw.trim().toLowerCase();
    const otp = otpRaw.trim();
    const now = new Date();

    const record = await this.prisma.passwordResetOtp.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
        invalidatedAt: null,
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.verifiedAt) {
      throw new BadRequestException('Invalid or expired verification code.');
    }

    if (record.expiresAt <= now) {
      await this.prisma.passwordResetOtp.update({
        where: { id: record.id },
        data: { invalidatedAt: now },
      });
      throw new BadRequestException(
        'Verification code has expired. Please request a new code.',
      );
    }

    if (record.attempts >= record.maxAttempts) {
      await this.prisma.passwordResetOtp.update({
        where: { id: record.id },
        data: { invalidatedAt: now },
      });
      throw new BadRequestException(
        'Maximum verification attempts reached. Please request a new code.',
      );
    }

    const isValid = await verifySecret(record.otpHash, otp);
    if (!isValid) {
      const nextAttempts = record.attempts + 1;
      const exhausted = nextAttempts >= record.maxAttempts;
      await this.prisma.passwordResetOtp.update({
        where: { id: record.id },
        data: {
          attempts: nextAttempts,
          invalidatedAt: exhausted ? now : null,
        },
      });
      await this.auditService.log({
        tenantId: record.tenantId,
        actorId: record.userId,
        action: 'PASSWORD_RESET_OTP_FAILED',
        entityType: 'PasswordResetOtp',
        entityId: record.id,
        ipAddress: meta.ipAddress,
        afterJson: { attempts: nextAttempts, exhausted },
      });
      if (exhausted) {
        throw new BadRequestException(
          'Maximum verification attempts reached. Please request a new code.',
        );
      }
      const remaining = record.maxAttempts - nextAttempts;
      throw new BadRequestException(
        `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      );
    }

    const resetToken = `${record.id}.${randomBytes(32).toString('hex')}`;
    const resetTokenHash = await hashSecret(resetToken);
    const resetTokenExpiresAt = new Date(
      now.getTime() + this.resetTokenTtlMinutes * 60 * 1000,
    );

    const updated = await this.prisma.passwordResetOtp.updateMany({
      where: {
        id: record.id,
        verifiedAt: null,
        invalidatedAt: null,
        consumedAt: null,
      },
      data: {
        verifiedAt: now,
        resetTokenHash,
        resetTokenExpiresAt,
      },
    });

    if (updated.count !== 1) {
      throw new BadRequestException('Verification code has already been used.');
    }

    await this.auditService.log({
      tenantId: record.tenantId,
      actorId: record.userId,
      action: 'PASSWORD_RESET_OTP_VERIFIED',
      entityType: 'PasswordResetOtp',
      entityId: record.id,
      ipAddress: meta.ipAddress,
    });

    return {
      ok: true,
      resetToken,
      expiresInSeconds: this.resetTokenTtlMinutes * 60,
    };
  }

  async resetPasswordWithToken(
    resetTokenRaw: string,
    newPassword: string,
    meta: RequestMeta,
  ) {
    const token = resetTokenRaw.trim();
    const parts = token.split('.');
    const recordId = parts[0];
    if (
      parts.length !== 2 ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        recordId,
      )
    ) {
      throw new BadRequestException('Invalid or expired password reset session.');
    }

    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/\d/.test(newPassword)
    ) {
      throw new BadRequestException(
        'Password must be at least 8 characters and include uppercase, lowercase, and a number.',
      );
    }

    const now = new Date();
    const record = await this.prisma.passwordResetOtp.findFirst({
      where: {
        id: recordId,
        verifiedAt: { not: null },
        consumedAt: null,
        invalidatedAt: null,
      },
    });

    if (
      !record ||
      !record.resetTokenHash ||
      !record.resetTokenExpiresAt ||
      record.resetTokenExpiresAt <= now
    ) {
      throw new BadRequestException(
        'Password reset session has expired. Please start over.',
      );
    }

    const tokenValid = await verifySecret(record.resetTokenHash, token);
    if (!tokenValid) {
      throw new BadRequestException('Invalid or expired password reset session.');
    }

    const newPasswordHash = await hashSecret(newPassword);

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetOtp.updateMany({
        where: {
          id: record.id,
          consumedAt: null,
          invalidatedAt: null,
        },
        data: {
          consumedAt: now,
          invalidatedAt: now,
        },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException('Reset session has already been used.');
      }

      await tx.passwordResetOtp.updateMany({
        where: {
          userId: record.userId,
          invalidatedAt: null,
        },
        data: { invalidatedAt: now },
      });

      await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash: newPasswordHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      await tx.userSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });

    await this.auditService.log({
      tenantId: record.tenantId,
      actorId: record.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'User',
      entityId: record.userId,
      ipAddress: meta.ipAddress,
    });

    return {
      ok: true,
      message: 'Your password has been reset successfully.',
    };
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
