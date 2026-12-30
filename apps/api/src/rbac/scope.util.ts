import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DataScope, expandResourceAliases, UserCategory } from '@fly-foreign/shared';
import { AuthenticatedUser } from '../auth/auth.types';

const GLOBAL_ADMIN_CATEGORIES = new Set<string>([
  UserCategory.SUPER_ADMIN,
  UserCategory.CEO,
  UserCategory.MANAGEMENT,
  UserCategory.FINANCE_ADMIN,
  UserCategory.HR_ADMIN,
]);

export interface ResolvedDataScope {
  isGlobal: boolean;
  enforcedBranchId?: string;
  ownUserIdOnly?: string;
}

export function resolveResourceScope(
  user: AuthenticatedUser | undefined,
  resource: string,
  requestedBranchId?: string,
): ResolvedDataScope {
  if (!user) {
    return {
      isGlobal: true,
      enforcedBranchId:
        requestedBranchId && requestedBranchId !== 'ALL'
          ? requestedBranchId
          : undefined,
    };
  }

  if (user.isOwnership || GLOBAL_ADMIN_CATEGORIES.has(user.category)) {
    return {
      isGlobal: true,
      enforcedBranchId:
        requestedBranchId && requestedBranchId !== 'ALL'
          ? requestedBranchId
          : undefined,
    };
  }

  const acceptedResources = expandResourceAliases(resource);
  const matching = (user.permissions ?? []).filter(
    (p) => acceptedResources.includes(p.resource) || p.resource === '*',
  );

  const hasCompanyWide = matching.some((p) =>
    [DataScope.GLOBAL, DataScope.COMPANY, DataScope.ALL_BRANCHES].includes(
      p.scope,
    ),
  );
  if (hasCompanyWide) {
    return {
      isGlobal: true,
      enforcedBranchId:
        requestedBranchId && requestedBranchId !== 'ALL'
          ? requestedBranchId
          : undefined,
    };
  }
  if (matching.length === 0) {
    return {
      isGlobal: false,
      ownUserIdOnly: user.userId,
    };
  }

  const branchPerm = matching.find(
    (p) => p.scope === DataScope.BRANCH && p.branchId,
  );
  if (branchPerm?.branchId) {
    if (
      requestedBranchId &&
      requestedBranchId !== 'ALL' &&
      requestedBranchId !== branchPerm.branchId
    ) {
      throw new ForbiddenException(
        'Access denied: you are not authorized to access records from another branch.',
      );
    }
    return {
      isGlobal: false,
      enforcedBranchId: branchPerm.branchId,
    };
  }

  const ownPerm = matching.find((p) =>
    [DataScope.OWN, DataScope.ASSIGNED].includes(p.scope),
  );
  if (ownPerm) {
    return {
      isGlobal: false,
      ownUserIdOnly: user.userId,
    };
  }

  return {
    isGlobal: false,
    ownUserIdOnly: user.userId,
  };
}

export function canViewSensitiveMedical(
  user: AuthenticatedUser | undefined,
): boolean {
  if (!user) return false;
  if (
    user.isOwnership ||
    user.sensitiveFieldsVisible ||
    [
      UserCategory.SUPER_ADMIN,
      UserCategory.CEO,
      UserCategory.MANAGEMENT,
      UserCategory.HR_ADMIN,
    ].includes(user.category)
  ) {
    return true;
  }
  return (user.permissions ?? []).some(
    (p) => p.resource === 'medical_sensitive' || p.resource === '*',
  );
}

/**
 * Validates actual binary magic bytes (file signature), extension, and MIME type.
 * Prevents spoofed extensions or browser MIME headers.
 */
export function validateBinaryFileSignature(
  buffer: Buffer,
  fileName: string,
  claimedMime: string,
  allowedFormatsCsv = 'PDF,JPG,JPEG,PNG',
): { detectedMime: string; detectedExt: string } {
  if (!buffer || buffer.length < 4) {
    throw new BadRequestException('Uploaded file is empty or corrupted.');
  }

  let detectedMime = '';
  let detectedExt = '';

  // PDF: %PDF (25 50 44 46)
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    detectedMime = 'application/pdf';
    detectedExt = 'PDF';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    detectedMime = 'image/png';
    detectedExt = 'PNG';
  }
  // JPEG: FF D8 FF
  else if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    detectedMime = 'image/jpeg';
    detectedExt = 'JPG';
  }
  // WEBP: RIFF....WEBP
  else if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    detectedMime = 'image/webp';
    detectedExt = 'WEBP';
  } else {
    throw new BadRequestException(
      'File signature check failed: actual binary content is not a valid PDF, JPG/JPEG, PNG, or WEBP document.',
    );
  }

  const allowed = allowedFormatsCsv
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  const normalizedAllowed = new Set(allowed);
  if (normalizedAllowed.has('JPG')) normalizedAllowed.add('JPEG');
  if (normalizedAllowed.has('JPEG')) normalizedAllowed.add('JPG');

  if (
    normalizedAllowed.size > 0 &&
    !normalizedAllowed.has(detectedExt) &&
    !(detectedExt === 'WEBP' && normalizedAllowed.has('PNG'))
  ) {
    throw new BadRequestException(
      `File format ${detectedExt} is not allowed for this document template (allowed: ${allowed.join(', ')}).`,
    );
  }

  const cleanMime = (claimedMime || '').toLowerCase();
  if (
    cleanMime &&
    cleanMime.includes('pdf') !== (detectedMime === 'application/pdf')
  ) {
    throw new BadRequestException(
      `File signature (${detectedMime}) does not match declared MIME type (${claimedMime}).`,
    );
  }

  const rawExt = fileName.includes('.')
    ? (fileName.split('.').pop() || '').toUpperCase()
    : '';
  if (
    rawExt &&
    rawExt === 'PDF' &&
    detectedExt !== 'PDF'
  ) {
    throw new BadRequestException(
      'File extension (.pdf) does not match actual binary image content.',
    );
  }

  return { detectedMime, detectedExt };
}
