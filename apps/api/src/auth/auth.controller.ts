import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsOptional, IsString, Length, Matches, MinLength } from 'class-validator';
import { Request, Response } from 'express';
import { JwtAuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';

class LoginRequestDto {
  @IsString()
  @MinLength(3)
  identifier: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsOptional()
  @IsString()
  @Length(6, 6)
  mfaCode?: string;
}

class VerifyMfaDto {
  @IsString()
  @Length(6, 6)
  code: string;
}

class ForgotPasswordRequestDto {
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email: string;
}

class VerifyResetOtpDto {
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Verification code must be exactly 6 digits.' })
  otp: string;
}

class ResetPasswordDto {
  @IsString()
  @MinLength(20)
  resetToken: string;

  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters long.' })
  newPassword: string;
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() body: LoginRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      deviceName: (req.headers['x-device-name'] as string | undefined) ?? 'Web Browser',
    });

    const isProd = process.env.NODE_ENV === 'production';
    const cookieSameSite =
      (process.env.COOKIE_SAMESITE as 'lax' | 'none' | 'strict' | undefined) ?? 'lax';
    const cookieSecure =
      process.env.COOKIE_SECURE !== undefined
        ? process.env.COOKIE_SECURE === 'true'
        : isProd || cookieSameSite === 'none';

    res.cookie('access_token', result.accessToken, {
      httpOnly: true,
      secure: cookieSecure,
      sameSite: cookieSameSite,
      path: '/',
      maxAge: 12 * 60 * 60 * 1000,
    });
    res.cookie('refresh_token', result.refreshToken, {
      httpOnly: true,
      secure: cookieSecure,
      sameSite: cookieSameSite,
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return {
      user: result.user,
      accessToken: result.accessToken,
    };
  }

  @Post('refresh')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = (req as Request & { cookies?: Record<string, string> }).cookies?.refresh_token;
    const result = await this.authService.refreshSession(refreshToken, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    const isProd = process.env.NODE_ENV === 'production';
    const cookieSameSite =
      (process.env.COOKIE_SAMESITE as 'lax' | 'none' | 'strict' | undefined) ?? 'lax';
    const cookieSecure =
      process.env.COOKIE_SECURE !== undefined
        ? process.env.COOKIE_SECURE === 'true'
        : isProd || cookieSameSite === 'none';

    res.cookie('access_token', result.accessToken, {
      httpOnly: true,
      secure: cookieSecure,
      sameSite: cookieSameSite,
      path: '/',
      maxAge: 12 * 60 * 60 * 1000,
    });
    if (result.refreshToken) {
      res.cookie('refresh_token', result.refreshToken, {
        httpOnly: true,
        secure: cookieSecure,
        sameSite: cookieSameSite,
        path: '/',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
    }

    return {
      user: result.user,
      refreshed: true,
    };
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() req: Request & { user: AuthenticatedUser },
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.revokeSession(
      req.user.userId,
      req.user.tenantId,
      req.user.sessionId,
    );
    const isProd = process.env.NODE_ENV === 'production';
    const cookieSameSite =
      (process.env.COOKIE_SAMESITE as 'lax' | 'none' | 'strict' | undefined) ?? 'lax';
    const cookieSecure =
      process.env.COOKIE_SECURE !== undefined
        ? process.env.COOKIE_SECURE === 'true'
        : isProd || cookieSameSite === 'none';
    res.clearCookie('access_token', {
      httpOnly: true,
      secure: cookieSecure,
      sameSite: cookieSameSite,
      path: '/',
    });
    res.clearCookie('refresh_token', {
      httpOnly: true,
      secure: cookieSecure,
      sameSite: cookieSameSite,
      path: '/',
    });
    return { loggedOut: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  me(@Req() req: Request & { user: AuthenticatedUser }) {
    return req.user;
  }

  @Post('mfa/setup')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  setupMfa(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.authService.setupMfa(req.user.userId, req.user.tenantId);
  }

  @Post('mfa/enable')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  enableMfa(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() body: VerifyMfaDto,
  ) {
    return this.authService.enableMfa(req.user.userId, req.user.tenantId, body.code);
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  listSessions(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.authService.listSessions(req.user.userId);
  }

  @Delete('sessions/:sessionId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  revokeSession(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('sessionId') sessionId: string,
  ) {
    return this.authService.revokeSession(
      req.user.userId,
      req.user.tenantId,
      sessionId,
    );
  }

  @Post('forgot-password/request')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  requestPasswordResetOtp(
    @Body() body: ForgotPasswordRequestDto,
    @Req() req: Request,
  ) {
    return this.authService.requestPasswordResetOtp(body.email, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('forgot-password/verify-otp')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  verifyPasswordResetOtp(
    @Body() body: VerifyResetOtpDto,
    @Req() req: Request,
  ) {
    return this.authService.verifyPasswordResetOtp(body.email, body.otp, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('forgot-password/reset')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  resetPasswordWithToken(
    @Body() body: ResetPasswordDto,
    @Req() req: Request,
  ) {
    return this.authService.resetPasswordWithToken(
      body.resetToken,
      body.newPassword,
      {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      },
    );
  }
}
