import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  NomineeVerificationStatus,
  OnboardingStatus,
  onboardingSubmitSchema,
  PermissionAction,
  verifyNomineeSchema,
} from '@fly-foreign/shared';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { resolveResourceScope } from '../rbac/scope.util';
import { OnboardingService } from './onboarding.service';

class TransitionOnboardingDto {
  @IsEnum(OnboardingStatus)
  status: OnboardingStatus;

  @IsOptional()
  @IsString()
  notes?: string;
}

@ApiTags('Onboarding')
@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  /**
   * Public self-registration endpoint for prospective Employees & Agents.
   * Creates an inactive User + SUBMITTED EmployeeOnboarding pending Management Approval.
   */
  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  registerPublic(@Body() rawBody: unknown) {
    const parsed = onboardingSubmitSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.onboardingService.registerPublic(parsed.data);
  }

  @Post(':id/documents')
  @Throttle({ default: { limit: 25, ttl: 60000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  uploadDocument(
    @Param('id') id: string,
    @Body('documentType') documentType: string,
    @UploadedFile()
    file?: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  ) {
    if (!file) {
      throw new BadRequestException('File is required');
    }
    return this.onboardingService.uploadOnboardingDocument(
      id,
      documentType || 'OTHER_DOCUMENT',
      file,
    );
  }

  @Get()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('onboarding', PermissionAction.VIEW)
  list(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('companyId') companyId?: string,
  ) {
    const scope = resolveResourceScope(req.user, 'onboarding');
    return this.onboardingService.listApplications(req.user.tenantId, companyId, scope);
  }

  @Get(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('onboarding', PermissionAction.VIEW)
  getById(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    const scope = resolveResourceScope(req.user, 'onboarding');
    return this.onboardingService.getApplicationById(req.user.tenantId, id, scope);
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('onboarding', PermissionAction.CREATE)
  submit(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body() rawBody: unknown,
  ) {
    const parsed = onboardingSubmitSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.onboardingService.submitApplication(
      req.user.tenantId,
      req.user.userId,
      parsed.data,
    );
  }

  @Patch(':id/status')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('onboarding', PermissionAction.APPROVE)
  transition(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: TransitionOnboardingDto,
  ) {
    const scope = resolveResourceScope(req.user, 'onboarding');
    return this.onboardingService.transitionStatus(
      req.user.tenantId,
      req.user.userId,
      id,
      body.status,
      body.notes,
      scope,
    );
  }

  @Patch(':id/nominee-verification')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermission('onboarding', PermissionAction.APPROVE)
  verifyNominee(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = verifyNomineeSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const scope = resolveResourceScope(req.user, 'onboarding');
    return this.onboardingService.verifyNominee(
      req.user.tenantId,
      req.user.userId,
      id,
      parsed.data.status as NomineeVerificationStatus,
      parsed.data.notes,
      scope,
    );
  }
}
