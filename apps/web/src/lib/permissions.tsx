'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PermissionAction } from '@fly-foreign/shared';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface UserPermissionItem {
  resource: string;
  action: PermissionAction;
  scope: string;
  companyId?: string | null;
  branchId?: string | null;
  departmentId?: string | null;
}

export interface MyRbacContext {
  userId: string;
  username: string;
  fullName?: string | null;
  avatarDocId?: string | null;
  email: string;
  category: string;
  isOwnership: boolean;
  sensitiveFieldsVisible: boolean;
  roleCodes: string[];
  permissions: UserPermissionItem[];
}

export function usePermissions() {
  const [ctx, setCtx] = useState<MyRbacContext | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/rbac/me`, { credentials: 'include' });
      if (res.ok) {
        setCtx(await res.json());
      } else {
        setCtx(null);
      }
    } catch {
      setCtx(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const can = useCallback(
    (resource: string, action: PermissionAction): boolean => {
      if (!ctx) return false;
      if (ctx.isOwnership) return true;
      return ctx.permissions.some((p) => p.resource === resource && p.action === action);
    },
    [ctx],
  );

  const canAny = useCallback(
    (resources: string[], action: PermissionAction = PermissionAction.VIEW): boolean => {
      if (!ctx) return false;
      if (ctx.isOwnership) return true;
      return resources.some((r) =>
        ctx.permissions.some((p) => p.resource === r && p.action === action),
      );
    },
    [ctx],
  );

  return {
    ctx,
    loading,
    refresh,
    can,
    canAny,
    isOwnership: Boolean(ctx?.isOwnership),
    sensitiveFieldsVisible: Boolean(ctx?.sensitiveFieldsVisible),
  };
}

export function PermissionGate({
  resource,
  action,
  fallback = null,
  children,
}: {
  resource: string;
  action: PermissionAction;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { can, loading } = usePermissions();
  if (loading) return null;
  if (!can(resource, action)) return <>{fallback}</>;
  return <>{children}</>;
}
