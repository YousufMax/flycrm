import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PermissionAction } from '@fly-foreign/shared';
import { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/auth.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { RequirePermission } from '../rbac/rbac.decorator';
import { RbacGuard } from '../rbac/rbac.guard';
import { DocumentsService } from './documents.service';

@ApiTags('Documents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get()
  @RequirePermission('documents', PermissionAction.VIEW)
  list(
    @Req() req: Request & { user: AuthenticatedUser },
    @Query('ownerId') ownerId?: string,
    @Query('ownerType') ownerType?: string,
    @Query('documentType') documentType?: string,
  ) {
    return this.documentsService.listDocuments(req.user.tenantId, req.user, {
      ownerId,
      ownerType,
      documentType,
    });
  }

  @Get(':id/file')
  async downloadFile(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Query('download') download?: string,
    @Query('includeTrashed') includeTrashed?: string,
    @Res() res?: Response,
  ) {
    const { doc, absPath } = await this.documentsService.getDocumentFile(
      req.user.tenantId,
      req.user,
      id,
      includeTrashed === '1' || includeTrashed === 'true',
    );
    const safeInlineMimes = new Set([
      'application/pdf',
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/gif',
    ]);
    const normalizedMime = (doc.mimeType || '').trim().toLowerCase();
    const isSafeInline = safeInlineMimes.has(normalizedMime);
    res!.setHeader('X-Content-Type-Options', 'nosniff');
    res!.setHeader(
      'Content-Type',
      isSafeInline ? (normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime) : 'application/octet-stream',
    );
    const forceAttachment = !isSafeInline || download === '1' || download === 'true';
    const disp = forceAttachment ? 'attachment' : 'inline';
    res!.setHeader('Content-Disposition', `${disp}; filename="${encodeURIComponent(doc.fileName)}"`);
    return res!.sendFile(absPath);
  }

  @Post()
  @RequirePermission('documents', PermissionAction.CREATE)
  upload(
    @Req() req: Request & { user: AuthenticatedUser },
    @Body()
    body: {
      companyId: string;
      ownerType: string;
      ownerId: string;
      documentType: string;
      fileName: string;
      mimeType: string;
      fileSizeBytes: number;
      storageKey: string;
      expiresAt?: string;
    },
  ) {
    return this.documentsService.registerDocument(req.user.tenantId, req.user.userId, body, req.user);
  }

  @Get('trash')
  @RequirePermission('documents', PermissionAction.VIEW)
  listTrash(@Req() req: Request & { user: AuthenticatedUser }) {
    return this.documentsService.listTrash(req.user.tenantId, req.user);
  }

  @Delete(':id')
  @RequirePermission('documents', PermissionAction.DELETE)
  moveToTrash(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.documentsService.moveToTrash(req.user.tenantId, req.user.userId, id, req.user);
  }

  @Post(':id/restore')
  @RequirePermission('documents', PermissionAction.MANAGE)
  restore(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.documentsService.restoreFromTrash(req.user.tenantId, req.user.userId, id, req.user);
  }

  @Delete(':id/permanent')
  @RequirePermission('documents', PermissionAction.MANAGE)
  purge(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.documentsService.purgeFromTrash(req.user.tenantId, req.user.userId, id, req.user);
  }

  @Patch(':id/review-status')
  @RequirePermission('documents', PermissionAction.EDIT)
  updateReviewStatus(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { reviewStatus: string; changeReason?: string; expiresAt?: string | null },
  ) {
    return this.documentsService.updateReviewStatus(
      req.user.tenantId,
      req.user.userId,
      id,
      body,
      req.user,
    );
  }

  @Get(':id/versions')
  @RequirePermission('documents', PermissionAction.VIEW)
  listVersions(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.documentsService.listVersionHistory(req.user.tenantId, id, req.user);
  }

  @Post(':id/restore-version')
  @RequirePermission('documents', PermissionAction.EDIT)
  restoreVersion(
    @Req() req: Request & { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { reason?: string },
  ) {
    return this.documentsService.restoreOlderVersion(
      req.user.tenantId,
      req.user.userId,
      id,
      body?.reason,
      req.user,
    );
  }
}
