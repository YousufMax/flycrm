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

const OWNERSHIP_PROTECTED_RESOURCES = new Set(['ownership', 'system_config']);

let cachedRbacCtx: MyRbacContext | null = null;
let hasVerifiedInMemory = false;
let inflightRefresh: Promise<boolean> | null = null;
const RBAC_STORAGE_KEY = 'ff_rbac_ctx_v1';
const RBAC_SYNC_CHANNEL = 'ff_rbac_sync_v1';
const RBAC_SYNC_STORAGE_KEY = 'ff_rbac_sync_ts';
const RBAC_POLL_INTERVAL_MS = 15_000;

export function broadcastPermissionsChanged() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(RBAC_SYNC_STORAGE_KEY, String(Date.now()));
  } catch {
    // ignore
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(RBAC_SYNC_CHANNEL);
      ch.postMessage({ type: 'RBAC_UPDATED', at: Date.now() });
      ch.close();
    }
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent('ff:rbac-updated'));
}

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
  hasVerifiedInMemory = false;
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
  const [verified, setVerified] = useState(false);

  const refresh = useCallback(async () => {
    const cached = readCachedCtx();
    if (!cached) setLoading(true);
    try {
      let res = await fetch(`${API_BASE}/rbac/me`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.status === 401) {
        const renewed = await trySilentTokenRefresh();
        if (renewed) {
          res = await fetch(`${API_BASE}/rbac/me`, {
            credentials: 'include',
            cache: 'no-store',
          });
        }
      }
      if (res.ok) {
        const fresh = (await res.json()) as MyRbacContext;
        cachedRbacCtx = fresh;
        hasVerifiedInMemory = true;
        try {
          sessionStorage.setItem(RBAC_STORAGE_KEY, JSON.stringify(fresh));
        } catch {
          // ignore
        }
        setCtx(fresh);
        setVerified(true);
      } else if (res.status === 401 || res.status === 403) {
        // Only clear session state on genuine auth failure, never on transient 5xx/429
        clearPermissionsCache();
        setCtx(null);
        setVerified(true);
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
      if (hasVerifiedInMemory) {
        setVerified(true);
        setLoading(false);
      }
    }
    refresh();

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === RBAC_SYNC_STORAGE_KEY) {
        refresh();
      }
    };
    const onCustomSync = () => refresh();

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    window.addEventListener('storage', onStorage);
    window.addEventListener('ff:rbac-updated', onCustomSync);

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(RBAC_SYNC_CHANNEL);
        bc.onmessage = () => refresh();
      }
    } catch {
      bc = null;
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    }, RBAC_POLL_INTERVAL_MS);

    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('ff:rbac-updated', onCustomSync);
      window.clearInterval(timer);
      if (bc) bc.close();
    };
  }, [refresh]);

  const can = useCallback(
    (resource: string, action: PermissionAction): boolean => {
      if (!ctx) return false;
      if (ctx.isOwnership) return true;
      if (
        ctx.category === 'SUPER_ADMIN' &&
        !OWNERSHIP_PROTECTED_RESOURCES.has(resource)
      ) {
        return true;
      }
      const accepted = OWNERSHIP_PROTECTED_RESOURCES.has(resource)
        ? [resource]
        : expandResourceAliases(resource);
      return ctx.permissions.some(
        (p) => (accepted.includes(p.resource) || p.resource === '*') && p.action === action,
      );
    },
    [ctx],
  );

  const canAny = useCallback(
    (resources: string[], action: PermissionAction = PermissionAction.VIEW): boolean => {
      if (!ctx) return false;
      if (ctx.isOwnership) return true;
      return resources.some((r) => can(r, action));
    },
    [ctx, can],
  );

  return {
    ctx,
    loading,
    verified,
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
