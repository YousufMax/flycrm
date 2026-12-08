import {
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

const ADMIN_CATEGORIES = new Set<string>([
  UserCategory.SUPER_ADMIN,
  UserCategory.CEO,
  UserCategory.MANAGEMENT,
  UserCategory.HR_ADMIN,
  UserCategory.FINANCE_ADMIN,
  UserCategory.BRANCH_MANAGER,
  UserCategory.OFFICE_ADMIN,
]);

export const DOCUMENTS_UPLOAD_ROOT = path.resolve(
  process.cwd(),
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
    const isAdmin = ADMIN_CATEGORIES.has(user.category);
    let effectiveOwnerId = filters?.ownerId;

    if (!isAdmin) {
      const ownProfile = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: user.userId },
        select: { id: true },
      });
      if (!ownProfile) {
        return [];
      }
      effectiveOwnerId = ownProfile.id;
    }

    return this.prisma.documentRecord.findMany({
      where: {
        tenantId,
        isTrashed: false,
        ...(effectiveOwnerId ? { ownerId: effectiveOwnerId } : {}),
        ...(filters?.ownerType ? { ownerType: filters.ownerType } : {}),
        ...(filters?.documentType ? { documentType: filters.documentType } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getDocumentFile(
    tenantId: string,
    user: AuthenticatedUser,
    documentId: string,
  ) {
    const doc = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId, isTrashed: false },
    });
    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    const isAdmin = ADMIN_CATEGORIES.has(user.category);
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

    return { doc, absPath };
  }

  async listTrash(tenantId: string) {
    return this.prisma.documentRecord.findMany({
      where: { tenantId, isTrashed: true },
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
}
