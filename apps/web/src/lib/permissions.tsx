'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { expandResourceAliases, PermissionAction } from '@fly-foreign/shared';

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

let cachedRbacCtx: MyRbacContext | null = null;
let inflightRefresh: Promise<boolean> | null = null;
const RBAC_STORAGE_KEY = 'ff_rbac_ctx_v1';

async function trySilentTokenRefresh(): Promise<boolean> {
  if (inflightRefresh) return inflightRefresh;
  inflightRefresh = fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
  })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      inflightRefresh = null;
    });
  return inflightRefresh;
}

function readCachedCtx(): MyRbacContext | null {
  if (cachedRbacCtx) return cachedRbacCtx;
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(RBAC_STORAGE_KEY);
    if (raw) {
      cachedRbacCtx = JSON.parse(raw) as MyRbacContext;
      return cachedRbacCtx;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function clearPermissionsCache() {
  cachedRbacCtx = null;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(RBAC_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

export function usePermissions() {
  // Always initialize identically on SSR and first client render to prevent React hydration mismatches.
  const [ctx, setCtx] = useState<MyRbacContext | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const cached = readCachedCtx();
    if (!cached) setLoading(true);
    try {
      let res = await fetch(`${API_BASE}/rbac/me`, { credentials: 'include' });
      if (res.status === 401) {
        const renewed = await trySilentTokenRefresh();
        if (renewed) {
          res = await fetch(`${API_BASE}/rbac/me`, { credentials: 'include' });
        }
      }
      if (res.ok) {
        const fresh = (await res.json()) as MyRbacContext;
        cachedRbacCtx = fresh;
        try {
          sessionStorage.setItem(RBAC_STORAGE_KEY, JSON.stringify(fresh));
        } catch {
          // ignore
        }
        setCtx(fresh);
      } else if (res.status === 401 || res.status === 403) {
        // Only clear session state on genuine auth failure, never on transient 5xx/429
        clearPermissionsCache();
        setCtx(null);
      }
    } catch {
      // Preserve cached session context across brief network blips
      if (!cachedRbacCtx) setCtx(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = readCachedCtx();
    if (cached) {
      setCtx(cached);
    }
    refresh();
  }, [refresh]);

  const can = useCallback(
    (resource: string, action: PermissionAction): boolean => {
      if (!ctx) return false;
      if (ctx.isOwnership) return true;
      const accepted = expandResourceAliases(resource);
      return ctx.permissions.some(
        (p) => accepted.includes(p.resource) && p.action === action,
      );
    },
    [ctx],
  );

  const canAny = useCallback(
    (resources: string[], action: PermissionAction = PermissionAction.VIEW): boolean => {
      if (!ctx) return false;
      if (ctx.isOwnership) return true;
      return resources.some((r) => {
        const accepted = expandResourceAliases(r);
        return ctx.permissions.some(
          (p) => accepted.includes(p.resource) && p.action === action,
        );
      });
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
