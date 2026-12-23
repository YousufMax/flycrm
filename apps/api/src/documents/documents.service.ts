import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserCategory } from '@fly-foreign/shared';
import * as fs from 'fs';
import * as path from 'path';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { canViewSensitiveMedical } from '../rbac/scope.util';

export const ALLOWED_DOC_REVIEW_STATUSES = new Set([
  'MISSING',
  'UPLOADED',
  'UNDER_REVIEW',
  'VERIFIED',
  'REJECTED',
  'EXPIRED',
  'REUPLOAD_REQUIRED',
  'NOT_APPLICABLE',
]);

const ADMIN_CATEGORIES = new Set<string>([
  UserCategory.SUPER_ADMIN,
  UserCategory.CEO,
  UserCategory.MANAGEMENT,
  UserCategory.HR_ADMIN,
  UserCategory.FINANCE_ADMIN,
  UserCategory.BRANCH_MANAGER,
  UserCategory.OFFICE_ADMIN,
]);

const UPLOAD_BASE_DIR = process.env.VERCEL ? '/tmp' : process.cwd();

export const DOCUMENTS_UPLOAD_ROOT = path.resolve(
  UPLOAD_BASE_DIR,
  'uploads',
  'documents',
);

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async registerDocument(
    tenantId: string,
    actorId: string,
    input: {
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
    const doc = await this.prisma.documentRecord.create({
      data: {
        tenantId,
        companyId: input.companyId,
        ownerType: input.ownerType,
        ownerId: input.ownerId,
        documentType: input.documentType,
        fileName: input.fileName,
        mimeType: input.mimeType,
        fileSizeBytes: input.fileSizeBytes,
        storageKey: input.storageKey,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        uploadedById: actorId,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DOCUMENT_UPLOADED',
      entityType: 'DocumentRecord',
      entityId: doc.id,
      afterJson: { fileName: doc.fileName, documentType: doc.documentType },
    });

    return doc;
  }

  async moveToTrash(tenantId: string, actorId: string, documentId: string) {
    const doc = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId, isTrashed: false },
    });
    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.documentRecord.update({
        where: { id: doc.id },
        data: {
          isTrashed: true,
          trashedAt: new Date(),
          trashedById: actorId,
        },
      }),
      this.prisma.notificationMessage.create({
        data: {
          tenantId,
          channel: 'IN_APP',
          subject: `Document Moved to Trash: ${doc.fileName}`,
          body: `Document "${doc.fileName}" (${doc.documentType}) was moved to Trash by user ${actorId}.`,
          status: 'QUEUED',
        },
      }),
    ]);

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DOCUMENT_TRASHED',
      entityType: 'DocumentRecord',
      entityId: doc.id,
    });

    return updated;
  }

  async listDocuments(
    tenantId: string,
    user: AuthenticatedUser,
    filters?: { ownerId?: string; ownerType?: string; documentType?: string },
  ) {
    const isAdmin = ADMIN_CATEGORIES.has(user.category) || user.isOwnership;
    let ownFilter: Record<string, unknown> = {};
    if (!isAdmin) {
      const ownProfile = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: user.userId },
        select: { id: true },
      });
      ownFilter = {
        OR: [
          { uploadedById: user.userId },
          ...(ownProfile ? [{ ownerId: ownProfile.id }] : []),
        ],
      };
    }

    return this.prisma.documentRecord.findMany({
      where: {
        tenantId,
        isTrashed: false,
        ...(isAdmin && filters?.ownerId ? { ownerId: filters.ownerId } : {}),
        ...(filters?.ownerType ? { ownerType: filters.ownerType } : {}),
        ...(filters?.documentType ? { documentType: filters.documentType } : {}),
        ...ownFilter,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getDocumentFile(
    tenantId: string,
    user: AuthenticatedUser,
    documentId: string,
    allowTrashed = false,
  ) {
    const doc = await this.prisma.documentRecord.findFirst({
      where: {
        id: documentId,
        tenantId,
        ...(allowTrashed ? {} : { isTrashed: false }),
      },
    });
    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    if (
      doc.documentType.toUpperCase().includes('MEDICAL') &&
      !canViewSensitiveMedical(user)
    ) {
      throw new ForbiddenException(
        'Access denied: Medical records require restricted medical data clearance.',
      );
    }

    const isAdmin = Boolean(user.isOwnership) || ADMIN_CATEGORIES.has(user.category);
    if (!isAdmin) {
      const ownProfile = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: user.userId },
        select: { id: true },
      });
      if (!ownProfile || (doc.ownerId !== ownProfile.id && doc.uploadedById !== user.userId)) {
        throw new ForbiddenException('You do not have permission to view this document');
      }
    }

    const absPath = path.resolve(DOCUMENTS_UPLOAD_ROOT, doc.storageKey);
    if (!absPath.startsWith(DOCUMENTS_UPLOAD_ROOT) || !fs.existsSync(absPath)) {
      throw new NotFoundException('Stored document file not found on disk');
    }

    await this.auditService.log({
      tenantId,
      actorId: user.userId,
      action: 'DOCUMENT_DOWNLOADED',
      entityType: 'DocumentRecord',
      entityId: doc.id,
      afterJson: {
        documentType: doc.documentType,
        ownerType: doc.ownerType,
        ownerId: doc.ownerId,
        version: doc.version,
      },
    });

    return { doc, absPath };
  }

  async listTrash(tenantId: string, user?: AuthenticatedUser) {
    const isAdmin = !user || ADMIN_CATEGORIES.has(user.category) || user.isOwnership;
    let ownFilter: Record<string, unknown> = {};
    if (!isAdmin && user) {
      const ownProfile = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: user.userId },
        select: { id: true },
      });
      ownFilter = {
        OR: [
          { uploadedById: user.userId },
          ...(ownProfile ? [{ ownerId: ownProfile.id }] : []),
        ],
      };
    }
    return this.prisma.documentRecord.findMany({
      where: { tenantId, isTrashed: true, ...ownFilter },
      orderBy: { trashedAt: 'desc' },
    });
  }

  async restoreFromTrash(tenantId: string, actorId: string, documentId: string) {
    const doc = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId, isTrashed: true },
    });
    if (!doc) {
      throw new NotFoundException('Trashed document not found');
    }

    const restored = await this.prisma.documentRecord.update({
      where: { id: doc.id },
      data: { isTrashed: false, trashedAt: null, trashedById: null },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DOCUMENT_RESTORED',
      entityType: 'DocumentRecord',
      entityId: doc.id,
    });

    return restored;
  }

  async purgeFromTrash(tenantId: string, actorId: string, documentId: string) {
    const doc = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId, isTrashed: true },
    });
    if (!doc) {
      throw new NotFoundException('Trashed document not found');
    }

    const absPath = path.resolve(DOCUMENTS_UPLOAD_ROOT, doc.storageKey);
    if (absPath.startsWith(DOCUMENTS_UPLOAD_ROOT) && fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }

    await this.prisma.documentRecord.delete({ where: { id: doc.id } });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DOCUMENT_PERMANENTLY_DELETED',
      entityType: 'DocumentRecord',
      entityId: doc.id,
      beforeJson: { fileName: doc.fileName, documentType: doc.documentType },
    });
    return { deleted: true, id: doc.id };
  }

  async updateReviewStatus(
    tenantId: string,
    actorId: string,
    documentId: string,
    input: { reviewStatus: string; changeReason?: string; expiresAt?: string | null },
  ) {
    const status = (input.reviewStatus || '').trim().toUpperCase();
    if (!ALLOWED_DOC_REVIEW_STATUSES.has(status)) {
      throw new BadRequestException(`Invalid document review status: ${input.reviewStatus}`);
    }
    const existing = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId, isTrashed: false },
    });
    if (!existing) throw new NotFoundException('Document not found');

    const updated = await this.prisma.documentRecord.update({
      where: { id: existing.id },
      data: {
        reviewStatus: status,
        isVerified: status === 'VERIFIED',
        ...(input.changeReason !== undefined ? { changeReason: input.changeReason } : {}),
        ...(input.expiresAt !== undefined
          ? { expiresAt: input.expiresAt ? new Date(input.expiresAt) : null }
          : {}),
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DOCUMENT_STATUS_UPDATED',
      entityType: 'DocumentRecord',
      entityId: updated.id,
      beforeJson: { reviewStatus: existing.reviewStatus, isVerified: existing.isVerified },
      afterJson: { reviewStatus: updated.reviewStatus, reason: input.changeReason },
    });

    return updated;
  }

  async listVersionHistory(tenantId: string, documentId: string) {
    const target = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId },
    });
    if (!target) throw new NotFoundException('Document not found');

    return this.prisma.documentRecord.findMany({
      where: {
        tenantId,
        ownerType: target.ownerType,
        ownerId: target.ownerId,
        documentType: target.documentType,
        ...(target.applicantId ? { applicantId: target.applicantId } : {}),
      },
      orderBy: { version: 'desc' },
    });
  }

  async restoreOlderVersion(
    tenantId: string,
    actorId: string,
    documentId: string,
    reason?: string,
  ) {
    const target = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId },
    });
    if (!target) throw new NotFoundException('Document version not found');

    await this.prisma.$transaction([
      this.prisma.documentRecord.updateMany({
        where: {
          tenantId,
          ownerType: target.ownerType,
          ownerId: target.ownerId,
          documentType: target.documentType,
          ...(target.applicantId ? { applicantId: target.applicantId } : {}),
        },
        data: { isCurrentVersion: false },
      }),
      this.prisma.documentRecord.update({
        where: { id: target.id },
        data: {
          isCurrentVersion: true,
          isTrashed: false,
          changeReason: reason || `Restored to version v${target.version}`,
        },
      }),
    ]);

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DOCUMENT_VERSION_RESTORED',
      entityType: 'DocumentRecord',
      entityId: target.id,
      afterJson: { restoredVersion: target.version, reason },
    });

    return this.prisma.documentRecord.findUnique({ where: { id: target.id } });
  }
}
