import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PermissionAction, UserCategory } from '@fly-foreign/shared';
import * as fs from 'fs';
import * as path from 'path';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { canViewSensitiveMedical, resolveResourceScope } from '../rbac/scope.util';

const ALLOWED_REGISTERED_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'application/octet-stream',
]);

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

  private async resolveDocumentBranchId(
    tenantId: string,
    ownerType: string,
    ownerId: string,
  ): Promise<string | null> {
    const kind = String(ownerType || '').toUpperCase();
    if (kind === 'EMPLOYEE') {
      const emp = await this.prisma.employeeProfile.findFirst({
        where: { id: ownerId, tenantId },
        select: { branchId: true },
      });
      return emp?.branchId ?? null;
    }
    if (kind === 'ONBOARDING' || kind === 'EMPLOYEE_ONBOARDING') {
      const ob = await this.prisma.employeeOnboarding.findFirst({
        where: { id: ownerId, tenantId },
        select: { branchId: true },
      });
      return ob?.branchId ?? null;
    }
    if (kind === 'CUSTOMER') {
      const cust = await this.prisma.customer.findFirst({
        where: { id: ownerId, tenantId },
        select: { assignedBranchId: true },
      });
      return cust?.assignedBranchId ?? null;
    }
    if (kind === 'CASE' || kind === 'SERVICE_CASE') {
      const sc = await this.prisma.serviceCase.findFirst({
        where: { id: ownerId, tenantId },
        select: { branchId: true },
      });
      return sc?.branchId ?? null;
    }
    if (kind === 'LEAD') {
      const lead = await this.prisma.lead.findFirst({
        where: { id: ownerId, tenantId },
        select: { branchId: true },
      });
      return lead?.branchId ?? null;
    }
    return null;
  }

  private async resolveBranchOwnerIds(
    tenantId: string,
    branchId: string,
  ): Promise<string[]> {
    const [emps, obs, custs, cases, leads] = await Promise.all([
      this.prisma.employeeProfile.findMany({
        where: { tenantId, branchId },
        select: { id: true },
      }),
      this.prisma.employeeOnboarding.findMany({
        where: { tenantId, branchId },
        select: { id: true },
      }),
      this.prisma.customer.findMany({
        where: { tenantId, assignedBranchId: branchId },
        select: { id: true },
      }),
      this.prisma.serviceCase.findMany({
        where: { tenantId, branchId },
        select: { id: true },
      }),
      this.prisma.lead.findMany({
        where: { tenantId, branchId },
        select: { id: true },
      }),
    ]);
    return [
      ...emps.map((x) => x.id),
      ...obs.map((x) => x.id),
      ...custs.map((x) => x.id),
      ...cases.map((x) => x.id),
      ...leads.map((x) => x.id),
    ];
  }

  private async assertDocumentAccess(
    tenantId: string,
    user: AuthenticatedUser | undefined,
    doc: { documentType: string; ownerType?: string; ownerId: string; uploadedById: string },
  ) {
    if (!user) return;
    if (
      doc.documentType.toUpperCase().includes('MEDICAL') &&
      !canViewSensitiveMedical(user)
    ) {
      throw new ForbiddenException(
        'Access denied: Medical records require restricted medical data clearance.',
      );
    }

    const ownProfile = await this.prisma.employeeProfile.findFirst({
      where: { tenantId, userId: user.userId },
      select: { id: true },
    });
    const isOwn =
      doc.uploadedById === user.userId ||
      (ownProfile ? doc.ownerId === ownProfile.id : false);
    if (isOwn) return;

    const isPrivileged = Boolean(user.isOwnership) || user.category === UserCategory.SUPER_ADMIN;
    const hasDocPermission =
      isPrivileged ||
      (user.permissions ?? []).some(
        (p) =>
          (p.resource === 'documents' || p.resource === '*') &&
          [PermissionAction.VIEW, PermissionAction.DOWNLOAD, PermissionAction.EDIT, PermissionAction.DELETE, PermissionAction.MANAGE].includes(p.action),
      );
    if (!hasDocPermission) {
      throw new ForbiddenException('You do not have permission to access this document');
    }

    const scope = resolveResourceScope(user, 'documents');
    if (scope.isGlobal) return;

    if (scope.enforcedBranchId) {
      const docBranchId = await this.resolveDocumentBranchId(
        tenantId,
        doc.ownerType ?? '',
        doc.ownerId,
      );
      if (docBranchId && docBranchId === scope.enforcedBranchId) {
        return;
      }
      throw new ForbiddenException(
        'Access denied: this document belongs to a different branch.',
      );
    }

    throw new ForbiddenException('You do not have permission to access this document');
  }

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
    user?: AuthenticatedUser,
  ) {
    if (user) {
      const scope = resolveResourceScope(user, 'documents');
      if (!scope.isGlobal) {
        if (scope.enforcedBranchId) {
          const docBranchId = await this.resolveDocumentBranchId(
            tenantId,
            input.ownerType,
            input.ownerId,
          );
          if (docBranchId && docBranchId !== scope.enforcedBranchId) {
            throw new ForbiddenException(
              'Access denied: cannot register documents for records in another branch.',
            );
          }
        } else if (scope.ownUserIdOnly) {
          const ownProfile = await this.prisma.employeeProfile.findFirst({
            where: { tenantId, userId: scope.ownUserIdOnly },
            select: { id: true },
          });
          if (!ownProfile || input.ownerId !== ownProfile.id) {
            throw new ForbiddenException(
              'Access denied: you can only register documents for your own records.',
            );
          }
        }
      }
    }
    const cleanKey = String(input.storageKey || '').trim().replace(/\\/g, '/');
    if (
      !cleanKey ||
      cleanKey.includes('..') ||
      path.isAbsolute(cleanKey) ||
      !cleanKey.startsWith(`${tenantId}/`)
    ) {
      throw new BadRequestException('Invalid storage key for tenant document.');
    }
    const resolvedPath = path.resolve(DOCUMENTS_UPLOAD_ROOT, cleanKey);
    if (!resolvedPath.startsWith(DOCUMENTS_UPLOAD_ROOT + path.sep)) {
      throw new BadRequestException('Storage key escapes document root.');
    }
    const rawMime = String(input.mimeType || 'application/octet-stream').trim().toLowerCase();
    const safeMime = ALLOWED_REGISTERED_MIMES.has(rawMime)
      ? rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime
      : 'application/octet-stream';

    const doc = await this.prisma.documentRecord.create({
      data: {
        tenantId,
        companyId: input.companyId,
        ownerType: input.ownerType,
        ownerId: input.ownerId,
        documentType: input.documentType,
        fileName: path.basename(input.fileName || 'document'),
        mimeType: safeMime,
        fileSizeBytes: input.fileSizeBytes,
        storageKey: cleanKey,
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

  async moveToTrash(
    tenantId: string,
    actorId: string,
    documentId: string,
    user?: AuthenticatedUser,
  ) {
    const doc = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId, isTrashed: false },
    });
    if (!doc) {
      throw new NotFoundException('Document not found');
    }
    await this.assertDocumentAccess(tenantId, user, doc);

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
    const scope = resolveResourceScope(user, 'documents');
    let scopeFilter: Record<string, unknown> = {};
    if (!scope.isGlobal) {
      const ownProfile = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: user.userId },
        select: { id: true },
      });
      if (scope.enforcedBranchId) {
        const branchOwnerIds = await this.resolveBranchOwnerIds(tenantId, scope.enforcedBranchId);
        scopeFilter = {
          OR: [
            { uploadedById: user.userId },
            ...(ownProfile ? [{ ownerId: ownProfile.id }] : []),
            ...(branchOwnerIds.length > 0 ? [{ ownerId: { in: branchOwnerIds } }] : []),
          ],
        };
      } else {
        scopeFilter = {
          OR: [
            { uploadedById: user.userId },
            ...(ownProfile ? [{ ownerId: ownProfile.id }] : []),
          ],
        };
      }
    }

    const canSeeMedical = canViewSensitiveMedical(user);

    return this.prisma.documentRecord.findMany({
      where: {
        tenantId,
        isTrashed: false,
        ...(filters?.ownerId ? { ownerId: filters.ownerId } : {}),
        ...(filters?.ownerType ? { ownerType: filters.ownerType } : {}),
        ...(filters?.documentType ? { documentType: filters.documentType } : {}),
        ...(!canSeeMedical
          ? { NOT: { documentType: { contains: 'MEDICAL', mode: 'insensitive' } } }
          : {}),
        ...scopeFilter,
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

    await this.assertDocumentAccess(tenantId, user, doc);

    const absPath = path.resolve(DOCUMENTS_UPLOAD_ROOT, doc.storageKey);
    if (!absPath.startsWith(DOCUMENTS_UPLOAD_ROOT + path.sep) || !fs.existsSync(absPath)) {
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
    const scope = user ? resolveResourceScope(user, 'documents') : { isGlobal: true };
    let scopeFilter: Record<string, unknown> = {};
    if (user && !scope.isGlobal) {
      const ownProfile = await this.prisma.employeeProfile.findFirst({
        where: { tenantId, userId: user.userId },
        select: { id: true },
      });
      if (scope.enforcedBranchId) {
        const branchOwnerIds = await this.resolveBranchOwnerIds(tenantId, scope.enforcedBranchId);
        scopeFilter = {
          OR: [
            { uploadedById: user.userId },
            ...(ownProfile ? [{ ownerId: ownProfile.id }] : []),
            ...(branchOwnerIds.length > 0 ? [{ ownerId: { in: branchOwnerIds } }] : []),
          ],
        };
      } else {
        scopeFilter = {
          OR: [
            { uploadedById: user.userId },
            ...(ownProfile ? [{ ownerId: ownProfile.id }] : []),
          ],
        };
      }
    }
    return this.prisma.documentRecord.findMany({
      where: { tenantId, isTrashed: true, ...scopeFilter },
      orderBy: { trashedAt: 'desc' },
    });
  }

  async restoreFromTrash(
    tenantId: string,
    actorId: string,
    documentId: string,
    user?: AuthenticatedUser,
  ) {
    const doc = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId, isTrashed: true },
    });
    if (!doc) {
      throw new NotFoundException('Trashed document not found');
    }
    await this.assertDocumentAccess(tenantId, user, doc);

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

  async purgeFromTrash(
    tenantId: string,
    actorId: string,
    documentId: string,
    user?: AuthenticatedUser,
  ) {
    const doc = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId, isTrashed: true },
    });
    if (!doc) {
      throw new NotFoundException('Trashed document not found');
    }
    await this.assertDocumentAccess(tenantId, user, doc);

    const absPath = path.resolve(DOCUMENTS_UPLOAD_ROOT, doc.storageKey);
    if (absPath.startsWith(DOCUMENTS_UPLOAD_ROOT + path.sep) && fs.existsSync(absPath)) {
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
    user?: AuthenticatedUser,
  ) {
    const status = (input.reviewStatus || '').trim().toUpperCase();
    if (!ALLOWED_DOC_REVIEW_STATUSES.has(status)) {
      throw new BadRequestException(`Invalid document review status: ${input.reviewStatus}`);
    }
    const existing = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId, isTrashed: false },
    });
    if (!existing) throw new NotFoundException('Document not found');
    await this.assertDocumentAccess(tenantId, user, existing);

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

  async listVersionHistory(
    tenantId: string,
    documentId: string,
    user?: AuthenticatedUser,
  ) {
    const target = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId },
    });
    if (!target) throw new NotFoundException('Document not found');
    await this.assertDocumentAccess(tenantId, user, target);

    return this.prisma.documentRecord.findMany({
      where: {
        tenantId,
        ownerType: target.ownerType,
        ownerId: target.ownerId,
        documentType: target.documentType,
        applicantId: target.applicantId ?? null,
      },
      orderBy: { version: 'desc' },
    });
  }

  async restoreOlderVersion(
    tenantId: string,
    actorId: string,
    documentId: string,
    reason?: string,
    user?: AuthenticatedUser,
  ) {
    const target = await this.prisma.documentRecord.findFirst({
      where: { id: documentId, tenantId },
    });
    if (!target) throw new NotFoundException('Document version not found');
    await this.assertDocumentAccess(tenantId, user, target);

    await this.prisma.$transaction([
      this.prisma.documentRecord.updateMany({
        where: {
          tenantId,
          ownerType: target.ownerType,
          ownerId: target.ownerId,
          documentType: target.documentType,
          applicantId: target.applicantId ?? null,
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
