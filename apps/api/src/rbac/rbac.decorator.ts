import { SetMetadata } from '@nestjs/common';
import { PermissionAction } from '@fly-foreign/shared';

export const REQUIRED_PERMISSION_KEY = 'required_permission';

export interface RequiredPermissionMetadata {
  resource: string;
  action: PermissionAction;
}

export const RequirePermission = (resource: string, action: PermissionAction) =>
  SetMetadata(REQUIRED_PERMISSION_KEY, {
    resource,
    action,
  } satisfies RequiredPermissionMetadata);
