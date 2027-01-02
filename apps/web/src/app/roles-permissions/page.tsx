'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ALL_DATA_SCOPES,
  ALL_PERMISSION_ACTIONS,
  DataScope,
  getSupportedActionsForResource,
  PermissionAction,
  RBAC_MODULES,
  RoleCategory,
} from '@fly-foreign/shared';
import {
  Check,
  CheckCircle2,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Input } from '@/components/ui/input';
import { PermissionGate, broadcastPermissionsChanged, clearPermissionsCache, usePermissions } from '@/lib/permissions';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface RolePermissionRow {
  id?: string;
  resource: string;
  action: PermissionAction;
  scope: DataScope;
  isEnabled: boolean;
}

interface RoleItem {
  id: string;
  code: string;
  name: string;
  category: string;
  description?: string;
  isSystem: boolean;
  isActive: boolean;
  isOwnership: boolean;
  isEmergencyRecovery: boolean;
  sensitiveFieldsVisible: boolean;
  permissions: RolePermissionRow[];
  _count: { userAssignments: number };
}

interface UserWithRoles {
  id: string;
  username: string;
  email: string;
  category: string;
  isActive: boolean;
  lastLoginAt?: string;
  roleAssignments: Array<{
    id: string;
    expiresAt?: string | null;
    branchId?: string | null;
    role: { id: string; code: string; name: string; isOwnership: boolean };
  }>;
  sessions: Array<{ id: string }>;
}

const ACTION_LABELS: Record<PermissionAction, string> = {
  [PermissionAction.VIEW]: 'View',
  [PermissionAction.CREATE]: 'Create',
  [PermissionAction.EDIT]: 'Edit',
  [PermissionAction.DELETE]: 'Delete',
  [PermissionAction.APPROVE]: 'Approve',
  [PermissionAction.REJECT]: 'Reject',
  [PermissionAction.EXPORT]: 'Export',
  [PermissionAction.DOWNLOAD]: 'Download',
  [PermissionAction.PRINT]: 'Print',
  [PermissionAction.ASSIGN]: 'Assign',
  [PermissionAction.MANAGE]: 'Manage',
  [PermissionAction.CONFIGURE]: 'Config',
};

const ROLE_PRESETS: Array<{
  id: string;
  label: string;
  badgeColor: string;
  perms: Array<{ resource: string; actions: PermissionAction[]; scope: DataScope }>;
}> = [
  {
    id: 'peon',
    label: 'Office Assistant',
    badgeColor: 'border-slate-200 bg-slate-50 text-slate-700',
    perms: [
      { resource: 'customers', actions: [PermissionAction.CREATE], scope: DataScope.OWN },
      { resource: 'income_expenses', actions: [PermissionAction.VIEW], scope: DataScope.BRANCH },
      { resource: 'attendance', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.OWN },
      { resource: 'leave_management', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.OWN },
    ],
  },
  {
    id: 'employee',
    label: 'General Employee',
    badgeColor: 'border-blue-200 bg-blue-50 text-blue-700',
    perms: [
      { resource: 'dashboard', actions: [PermissionAction.VIEW], scope: DataScope.OWN },
      { resource: 'customers', actions: [PermissionAction.CREATE], scope: DataScope.OWN },
      { resource: 'income_expenses', actions: [PermissionAction.VIEW], scope: DataScope.BRANCH },
      { resource: 'attendance', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.OWN },
      { resource: 'leave_management', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.OWN },
      { resource: 'documents', actions: [PermissionAction.VIEW], scope: DataScope.OWN },
    ],
  },
  {
    id: 'receptionist',
    label: 'Receptionist',
    badgeColor: 'border-cyan-200 bg-cyan-50 text-cyan-700',
    perms: [
      { resource: 'dashboard', actions: [PermissionAction.VIEW], scope: DataScope.BRANCH },
      { resource: 'crm', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.BRANCH },
      { resource: 'leads', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.BRANCH },
      { resource: 'customers', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.BRANCH },
      { resource: 'income_expenses', actions: [PermissionAction.VIEW], scope: DataScope.BRANCH },
      { resource: 'attendance', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.OWN },
      { resource: 'leave_management', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.OWN },
    ],
  },
  {
    id: 'sales',
    label: 'Sales / Visa',
    badgeColor: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    perms: [
      { resource: 'dashboard', actions: [PermissionAction.VIEW], scope: DataScope.ASSIGNED },
      { resource: 'crm', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT], scope: DataScope.ASSIGNED },
      { resource: 'leads', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT], scope: DataScope.ASSIGNED },
      { resource: 'customers', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT], scope: DataScope.ASSIGNED },
      { resource: 'sales', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT], scope: DataScope.ASSIGNED },
      { resource: 'documents', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.DOWNLOAD], scope: DataScope.ASSIGNED },
      { resource: 'income_expenses', actions: [PermissionAction.VIEW], scope: DataScope.BRANCH },
      { resource: 'commission', actions: [PermissionAction.VIEW], scope: DataScope.OWN },
      { resource: 'attendance', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.OWN },
      { resource: 'leave_management', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.OWN },
    ],
  },
  {
    id: 'accountant',
    label: 'Accountant',
    badgeColor: 'border-amber-200 bg-amber-50 text-amber-800',
    perms: [
      { resource: 'dashboard', actions: [PermissionAction.VIEW], scope: DataScope.ALL_BRANCHES },
      { resource: 'customers', actions: [PermissionAction.CREATE], scope: DataScope.ALL_BRANCHES },
      { resource: 'finance', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT, PermissionAction.EXPORT, PermissionAction.PRINT], scope: DataScope.ALL_BRANCHES },
      { resource: 'accounts', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT], scope: DataScope.ALL_BRANCHES },
      { resource: 'accounting', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT], scope: DataScope.ALL_BRANCHES },
      { resource: 'income_expenses', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT, PermissionAction.EXPORT], scope: DataScope.ALL_BRANCHES },
      { resource: 'payroll', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT], scope: DataScope.ALL_BRANCHES },
      { resource: 'commission', actions: [PermissionAction.VIEW, PermissionAction.APPROVE], scope: DataScope.ALL_BRANCHES },
      { resource: 'reports', actions: [PermissionAction.VIEW, PermissionAction.EXPORT], scope: DataScope.ALL_BRANCHES },
      { resource: 'attendance', actions: [PermissionAction.VIEW, PermissionAction.CREATE], scope: DataScope.OWN },
    ],
  },
  {
    id: 'hr',
    label: 'HR Manager',
    badgeColor: 'border-purple-200 bg-purple-50 text-purple-700',
    perms: [
      { resource: 'dashboard', actions: [PermissionAction.VIEW], scope: DataScope.ALL_BRANCHES },
      { resource: 'customers', actions: [PermissionAction.CREATE], scope: DataScope.ALL_BRANCHES },
      { resource: 'income_expenses', actions: [PermissionAction.VIEW], scope: DataScope.ALL_BRANCHES },
      { resource: 'employees', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT, PermissionAction.EXPORT], scope: DataScope.ALL_BRANCHES },
      { resource: 'hr', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT, PermissionAction.APPROVE], scope: DataScope.ALL_BRANCHES },
      { resource: 'attendance', actions: [PermissionAction.VIEW, PermissionAction.EDIT, PermissionAction.APPROVE, PermissionAction.EXPORT], scope: DataScope.ALL_BRANCHES },
      { resource: 'leave_management', actions: [PermissionAction.VIEW, PermissionAction.APPROVE, PermissionAction.REJECT], scope: DataScope.ALL_BRANCHES },
      { resource: 'onboarding', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT], scope: DataScope.ALL_BRANCHES },
      { resource: 'payroll', actions: [PermissionAction.VIEW], scope: DataScope.ALL_BRANCHES },
    ],
  },
  {
    id: 'branch_manager',
    label: 'Branch Manager',
    badgeColor: 'border-rose-200 bg-rose-50 text-rose-700',
    perms: [
      { resource: 'dashboard', actions: [PermissionAction.VIEW], scope: DataScope.BRANCH },
      { resource: 'crm', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT, PermissionAction.ASSIGN], scope: DataScope.BRANCH },
      { resource: 'leads', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT, PermissionAction.ASSIGN], scope: DataScope.BRANCH },
      { resource: 'customers', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT], scope: DataScope.BRANCH },
      { resource: 'sales', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT, PermissionAction.APPROVE], scope: DataScope.BRANCH },
      { resource: 'documents', actions: [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.DOWNLOAD], scope: DataScope.BRANCH },
      { resource: 'income_expenses', actions: [PermissionAction.VIEW], scope: DataScope.BRANCH },
      { resource: 'reports', actions: [PermissionAction.VIEW, PermissionAction.EXPORT], scope: DataScope.BRANCH },
      { resource: 'employees', actions: [PermissionAction.VIEW], scope: DataScope.BRANCH },
      { resource: 'attendance', actions: [PermissionAction.VIEW, PermissionAction.APPROVE], scope: DataScope.BRANCH },
      { resource: 'leave_management', actions: [PermissionAction.VIEW, PermissionAction.APPROVE, PermissionAction.REJECT], scope: DataScope.BRANCH },
      { resource: 'commission', actions: [PermissionAction.VIEW], scope: DataScope.BRANCH },
    ],
  },
];

const SIDEBAR_ACCESS_PREVIEW: Array<{ label: string; resources: string[] }> = [
  { label: 'Dashboard', resources: ['dashboard'] },
  { label: 'CRM & Leads', resources: ['crm', 'leads', 'customers'] },
  { label: 'Service Files', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
  { label: 'Accounting & Invoices', resources: ['finance', 'accounts', 'accounting', 'income_expenses', 'payroll', 'commission'] },
  { label: 'BI & Analytics', resources: ['reports'] },
  { label: 'Documents', resources: ['documents'] },
  { label: 'Branch Management', resources: ['organization', 'branches'] },
  { label: 'HR Admin & Staff', resources: ['employees', 'hr'] },
  { label: 'Attendance & Leave', resources: ['attendance', 'leave_management'] },
  { label: 'Roles & Permissions', resources: ['roles_permissions'] },
  { label: 'Settings', resources: ['settings', 'system_config'] },
];

const inputCls =
  'h-9 border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus-visible:ring-[#E2136E]';
const selectCls =
  'flex h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E2136E]';
const secondaryBtnCls =
  'btn-zoom inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50';
const primaryBtnCls =
  'btn-zoom inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#E2136E] px-3.5 text-xs font-semibold text-white shadow-sm shadow-[#E2136E]/25 hover:bg-[#c81061] disabled:opacity-50';

function formatScopeLabel(scope: string): string {
  return scope
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function extractApiError(json: unknown, fallback = 'Operation failed'): string {
  if (!json || typeof json !== 'object') return fallback;
  const obj = json as Record<string, unknown>;
  if (typeof obj.message === 'string' && obj.message.trim()) return obj.message;
  if (Array.isArray(obj.message) && obj.message.length > 0) {
    return obj.message.map(String).join(', ');
  }
  const parts: string[] = [];
  if (Array.isArray(obj.formErrors) && obj.formErrors.length > 0) {
    parts.push(...obj.formErrors.map(String));
  }
  if (obj.fieldErrors && typeof obj.fieldErrors === 'object') {
    for (const [field, errs] of Object.entries(obj.fieldErrors as Record<string, unknown>)) {
      if (Array.isArray(errs) && errs.length > 0) {
        parts.push(`${field}: ${errs.map(String).join(', ')}`);
      }
    }
  }
  return parts.length > 0 ? parts.join(' | ') : fallback;
}

export default function RolesPermissionsPage() {
  const { ctx, loading: permsLoading, can, canAny, refresh: refreshMyPermissions } = usePermissions();
  const canViewRolesPage =
    !permsLoading &&
    Boolean(ctx) &&
    (ctx!.isOwnership || canAny(['roles_permissions'], PermissionAction.VIEW));
  const canEditRoles = Boolean(ctx?.isOwnership) || can('roles_permissions', PermissionAction.EDIT);
  const canDeleteRoles = Boolean(ctx?.isOwnership) || can('roles_permissions', PermissionAction.DELETE);
  const canAssignRoles = Boolean(ctx?.isOwnership) || can('roles_permissions', PermissionAction.ASSIGN);
  const isSuperOrOwner =
    Boolean(ctx?.isOwnership) ||
    ctx?.category === 'SUPER_ADMIN' ||
    Boolean(ctx?.roleCodes?.includes('SUPER_ADMIN'));
  const [tab, setTab] = useState<'roles' | 'users'>('roles');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const selectedRoleIdRef = useRef<string | null>(null);
  selectedRoleIdRef.current = selectedRoleId;
  const [search, setSearch] = useState('');
  const [moduleSearch, setModuleSearch] = useState('');
  const [draftPerms, setDraftPerms] = useState<RolePermissionRow[]>([]);

  // Create Role Modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [createModalError, setCreateModalError] = useState<string | null>(null);

  // Edit Role Modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editRoleName, setEditRoleName] = useState('');
  const [editModalError, setEditModalError] = useState<string | null>(null);

  const [users, setUsers] = useState<UserWithRoles[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [assignUserId, setAssignUserId] = useState('');
  const [assignRoleId, setAssignRoleId] = useState('');

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? null,
    [roles, selectedRoleId],
  );

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter(
      (r) => r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q),
    );
  }, [roles, search]);

  const filteredModules = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    if (!q) return RBAC_MODULES;
    return RBAC_MODULES.filter(
      (m) => m.name.toLowerCase().includes(q) || m.group.toLowerCase().includes(q),
    );
  }, [moduleSearch]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const [rolesRes, usersRes] = await Promise.all([
        fetch(`${API_BASE}/rbac/roles`, { credentials: 'include' }),
        fetch(`${API_BASE}/rbac/users`, { credentials: 'include' }),
      ]);

      if (rolesRes.status === 401 || rolesRes.status === 403) {
        setAuthError('Sign in with an Administrator or Owner account.');
        setLoading(false);
        return;
      }

      if (rolesRes.ok) {
        const list: RoleItem[] = await rolesRes.json();
        setRoles(list);
        const currentId = selectedRoleIdRef.current;
        const matched = currentId ? list.find((r) => r.id === currentId) : null;
        const target = matched ?? list[0] ?? null;
        if (target) {
          setSelectedRoleId(target.id);
          setDraftPerms(target.permissions.map((p) => ({ ...p })));
        } else {
          setSelectedRoleId(null);
          setDraftPerms([]);
        }
      } else {
        const errJson = await rolesRes.json().catch(() => ({}));
        setBanner({ type: 'err', text: extractApiError(errJson, 'Failed to load roles.') });
      }
      if (usersRes.ok) {
        setUsers(await usersRes.json());
      } else if (usersRes.status !== 401 && usersRes.status !== 403) {
        const errJson = await usersRes.json().catch(() => ({}));
        setBanner({ type: 'err', text: extractApiError(errJson, 'Failed to load user assignments.') });
      }
    } catch {
      setBanner({ type: 'err', text: 'Could not connect to server.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (permsLoading || !canViewRolesPage) {
      if (!permsLoading && !canViewRolesPage) setLoading(false);
      return;
    }
    loadAll();
  }, [loadAll, permsLoading, canViewRolesPage]);

  const selectRole = (role: RoleItem) => {
    setSelectedRoleId(role.id);
    setDraftPerms(role.permissions.map((p) => ({ ...p })));
  };

  const togglePermission = (resource: string, action: PermissionAction, scope: DataScope) => {
    setDraftPerms((prev) => {
      const idx = prev.findIndex((p) => p.resource === resource && p.action === action);
      if (idx >= 0) {
        const next = [...prev];
        if (next[idx].isEnabled) {
          next.splice(idx, 1);
        } else {
          next[idx] = { ...next[idx], isEnabled: true, scope };
        }
        return next;
      }
      return [...prev, { resource, action, scope, isEnabled: true }];
    });
  };

  const toggleAllForModule = (resource: string, scope: DataScope) => {
    const supported = getSupportedActionsForResource(resource);
    setDraftPerms((prev) => {
      const existingCount = prev.filter(
        (p) => p.resource === resource && p.isEnabled && supported.includes(p.action),
      ).length;
      const others = prev.filter((p) => p.resource !== resource);
      if (existingCount === supported.length) {
        return others;
      }
      return [
        ...others,
        ...supported.map((action) => ({
          resource,
          action,
          scope,
          isEnabled: true,
        })),
      ];
    });
  };

  const setModuleScope = (resource: string, scope: DataScope) => {
    setDraftPerms((prev) => prev.map((p) => (p.resource === resource ? { ...p, scope } : p)));
  };

  const apiCall = async (
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown,
    okMsg?: string,
    onError?: (msg: string) => void,
  ) => {
    setBanner(null);
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}${url}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = extractApiError(json);
        if (onError) onError(errMsg);
        else setBanner({ type: 'err', text: errMsg });
        return false;
      }
      if (okMsg) setBanner({ type: 'ok', text: okMsg });
      clearPermissionsCache();
      broadcastPermissionsChanged();
      await Promise.all([loadAll(), refreshMyPermissions()]);
      return true;
    } catch {
      const errMsg = 'Network error.';
      if (onError) onError(errMsg);
      else setBanner({ type: 'err', text: errMsg });
      return false;
    } finally {
      setSaving(false);
    }
  };

  if (authError) {
    return (
      <AppShell title="Roles & Permissions">
        <div className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-[#E2136E]" />
          <h2 className="mt-3 text-base font-bold text-slate-900">Sign In Required</h2>
          <p className="mt-1 text-xs text-slate-500">{authError}</p>
          <Link href="/login" className={`${primaryBtnCls} mt-5 inline-flex`}>
            Go to Login
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Roles & Permissions">
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <Shield className="h-6 w-6 text-[#E2136E]" />
            Roles &amp; Permissions
          </h1>

          <div className="flex items-center gap-2">
            <PermissionGate resource="roles_permissions" action={PermissionAction.CREATE}>
              <button
                type="button"
                onClick={() => {
                  setCreateModalError(null);
                  setCreateModalOpen(true);
                }}
                className={primaryBtnCls}
              >
                <Plus className="h-3.5 w-3.5" />
                New Role
              </button>
            </PermissionGate>
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className={secondaryBtnCls}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {banner && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
              banner.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <span className="flex items-center gap-2">
              {banner.type === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
              {banner.text}
            </span>
            <button type="button" onClick={() => setBanner(null)} className="opacity-60 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Only 2 Clean Tabs: Roles & Users */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'roles', label: `Roles (${roles.length})` },
            { id: 'users', label: `Users (${users.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as 'roles' | 'users')}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-[#E2136E] text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: ROLES */}
        {tab === 'roles' && (
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Sidebar Role List */}
            <div className="min-w-0 space-y-3 lg:col-span-4 xl:col-span-3">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search role..."
                  className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400"
                />
              </div>

              <div className="max-h-[620px] space-y-1.5 overflow-y-auto pr-1">
                {filteredRoles.map((r) => {
                  const active = selectedRole?.id === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => selectRole(r)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition ${
                        active
                          ? 'border-[#E2136E] bg-[#E2136E]/[0.06] shadow-sm'
                          : 'border-slate-200/80 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`truncate text-xs font-bold ${
                            active ? 'text-[#E2136E]' : 'text-slate-900'
                          }`}
                        >
                          {r.name}
                        </span>
                        {r.isOwnership && (
                          <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-800">
                            Owner
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {r._count.userAssignments}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Matrix Panel */}
            <div className="min-w-0 lg:col-span-8 xl:col-span-9">
              {!selectedRole ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center text-xs text-slate-400">
                  Select a role.
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  {/* Role Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-base font-bold text-slate-900">{selectedRole.name}</h2>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        {selectedRole._count.userAssignments} users
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canEditRoles && !selectedRole.isOwnership && (isSuperOrOwner || !['OWNERSHIP', 'EXECUTIVE_MANAGEMENT', 'SYSTEM_ADMINISTRATION'].includes(selectedRole.category)) && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            setEditRoleName(selectedRole.name);
                            setEditModalError(null);
                            setEditModalOpen(true);
                          }}
                          className={secondaryBtnCls}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                      )}
                      {canDeleteRoles && !selectedRole.isSystem && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            if (!window.confirm(`Delete role "${selectedRole.name}"?`)) return;
                            apiCall(`/rbac/roles/${selectedRole.id}`, 'DELETE', undefined, 'Role deleted.');
                          }}
                          className="btn-zoom inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      )}
                      {canEditRoles && (!selectedRole.isOwnership || Boolean(ctx?.isOwnership)) && (isSuperOrOwner || !['OWNERSHIP', 'EXECUTIVE_MANAGEMENT', 'SYSTEM_ADMINISTRATION'].includes(selectedRole.category)) && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            apiCall(
                              `/rbac/roles/${selectedRole.id}`,
                              'PATCH',
                              {
                                permissions: draftPerms
                                  .filter((p) => getSupportedActionsForResource(p.resource).includes(p.action))
                                  .map((p) => ({
                                    resource: p.resource,
                                    action: p.action,
                                    scope: p.scope,
                                    isEnabled: p.isEnabled,
                                  })),
                              },
                              'Saved.',
                            )
                          }
                          className={primaryBtnCls}
                        >
                          <Check className="h-3.5 w-3.5" />
                          {saving ? 'Saving...' : 'Save'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Compact Templates + Visible Pages */}
                  {!selectedRole.isOwnership && (
                    <div className="space-y-3 border-b border-slate-100 bg-slate-50/60 px-5 py-3.5">
                      {canEditRoles && (isSuperOrOwner || !['OWNERSHIP', 'EXECUTIVE_MANAGEMENT', 'SYSTEM_ADMINISTRATION'].includes(selectedRole.category)) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-[11px] font-bold text-slate-600">
                          Templates:
                        </span>
                        {ROLE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              const rows: RolePermissionRow[] = [];
                              for (const item of preset.perms) {
                                for (const action of item.actions) {
                                  rows.push({
                                    resource: item.resource,
                                    action,
                                    scope: item.scope,
                                    isEnabled: true,
                                  });
                                }
                              }
                              setDraftPerms(rows);
                              setBanner({
                                type: 'ok',
                                text: `${preset.label} applied — click Save.`,
                              });
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition hover:brightness-95 ${preset.badgeColor}`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-[11px] font-bold text-slate-600">
                          Pages:
                        </span>
                        {SIDEBAR_ACCESS_PREVIEW.map((item) => {
                          const isVisible = draftPerms.some(
                            (p) =>
                              p.isEnabled &&
                              p.action === PermissionAction.VIEW &&
                              item.resources.includes(p.resource),
                          );
                          return (
                            <span
                              key={item.label}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${
                                isVisible
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-slate-200 bg-white text-slate-400 line-through'
                              }`}
                            >
                              {isVisible ? (
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                              ) : (
                                <Lock className="h-3 w-3 shrink-0" />
                              )}
                              {item.label}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Module Filter */}
                  <div className="border-b border-slate-100 px-5 py-2.5">
                    <div className="flex max-w-xs items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
                      <Search className="h-3.5 w-3.5 text-slate-400" />
                      <input
                        value={moduleSearch}
                        onChange={(e) => setModuleSearch(e.target.value)}
                        placeholder="Search module..."
                        className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  {/* Matrix Table */}
                  <div className="max-h-[540px] overflow-x-auto overflow-y-auto">
                    <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50/95 text-[10px] font-semibold text-slate-600 backdrop-blur">
                        <tr>
                          <th className="sticky left-0 z-30 bg-slate-50/95 px-3 py-2.5 shadow-[1px_0_0_0_#e2e8f0]">Module</th>
                          <th className="px-1.5 py-2.5">Scope</th>
                          <th className="px-1 py-2.5 text-center">All</th>
                          {ALL_PERMISSION_ACTIONS.map((a) => (
                            <th key={a} className="px-1 py-2.5 text-center whitespace-nowrap">
                              {ACTION_LABELS[a]}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredModules.map((mod) => {
                          const supportedActions = getSupportedActionsForResource(mod.code);
                          const modPerms = draftPerms.filter(
                            (p) => p.resource === mod.code && p.isEnabled && supportedActions.includes(p.action),
                          );
                          const currentScope = (modPerms[0]?.scope ?? DataScope.OWN) as DataScope;
                          const allChecked =
                            supportedActions.length > 0 && modPerms.length === supportedActions.length;
                          const roleLocked =
                            !canEditRoles ||
                            (selectedRole.isOwnership && !ctx?.isOwnership) ||
                            (!isSuperOrOwner &&
                              ['OWNERSHIP', 'EXECUTIVE_MANAGEMENT', 'SYSTEM_ADMINISTRATION'].includes(
                                selectedRole.category,
                              ));
                          return (
                            <tr key={mod.code} className="group hover:bg-slate-50/80">
                              <td className="sticky left-0 z-10 max-w-[148px] truncate bg-white px-3 py-2 font-medium text-slate-800 shadow-[1px_0_0_0_#f1f5f9] group-hover:bg-slate-50" title={mod.name}>
                                {mod.name}
                              </td>
                              <td className="px-1.5 py-1.5">
                                <select
                                  value={currentScope}
                                  disabled={roleLocked}
                                  onChange={(e) => setModuleScope(mod.code, e.target.value as DataScope)}
                                  className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10.5px] text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#E2136E] disabled:opacity-50"
                                >
                                  {ALL_DATA_SCOPES.map((sc) => (
                                    <option key={sc} value={sc}>
                                      {formatScopeLabel(sc)}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-1 py-1.5 text-center">
                                <input
                                  type="checkbox"
                                  disabled={roleLocked}
                                  checked={allChecked}
                                  onChange={() => toggleAllForModule(mod.code, currentScope)}
                                  className="h-3.5 w-3.5 cursor-pointer accent-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                                />
                              </td>
                              {ALL_PERMISSION_ACTIONS.map((act) => {
                                const isSupported = supportedActions.includes(act);
                                if (!isSupported) {
                                  return (
                                    <td key={act} className="px-1 py-1.5 text-center text-slate-300 select-none" title="Not applicable to this module">
                                      —
                                    </td>
                                  );
                                }
                                const active = modPerms.some((p) => p.action === act);
                                return (
                                  <td key={act} className="px-1 py-1.5 text-center">
                                    <input
                                      type="checkbox"
                                      disabled={roleLocked}
                                      checked={active}
                                      onChange={() => togglePermission(mod.code, act, currentScope)}
                                      className="h-3.5 w-3.5 cursor-pointer accent-[#E2136E] disabled:cursor-not-allowed disabled:opacity-40"
                                    />
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: USERS */}
        {tab === 'users' && (
          <div className="space-y-4">
            {/* Clean 1-Line Assign Bar */}
            {canAssignRoles && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <select
                value={assignUserId}
                onChange={(e) => setAssignUserId(e.target.value)}
                className="h-9 min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-[#E2136E] focus:bg-white focus:outline-none"
              >
                <option value="">Select User...</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.username} ({u.email})
                  </option>
                ))}
              </select>

              <select
                value={assignRoleId}
                onChange={(e) => setAssignRoleId(e.target.value)}
                className="h-9 min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-[#E2136E] focus:bg-white focus:outline-none"
              >
                <option value="">Select Role...</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={saving}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#c8105f] disabled:opacity-50"
                onClick={async () => {
                  if (!assignUserId || !assignRoleId) {
                    setBanner({ type: 'err', text: 'Select user and role.' });
                    return;
                  }
                  const ok = await apiCall(
                    '/rbac/assignments',
                    'POST',
                    { userId: assignUserId, roleId: assignRoleId },
                    'Role assigned.',
                  );
                  if (ok) {
                    setAssignUserId('');
                    setAssignRoleId('');
                  }
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                {saving ? 'Assigning...' : 'Assign Role'}
              </button>
            </div>
            )}

            {/* Search + User List */}
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 shadow-sm">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search user..."
                className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
              />
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm divide-y divide-slate-100">
              {users
                .filter((u) => {
                  const q = userSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    u.username.toLowerCase().includes(q) ||
                    u.email.toLowerCase().includes(q) ||
                    u.roleAssignments.some((ra) => ra.role.name.toLowerCase().includes(q))
                  );
                })
                .map((u) => (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-xs font-bold text-slate-900">
                          {u.username}
                        </span>
                        <span className="truncate text-xs text-slate-500">{u.email}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            u.isActive
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-600'
                          }`}
                        >
                          {u.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {u.roleAssignments.map((ra) => (
                          <span
                            key={ra.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700"
                          >
                            {ra.role.name}
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                if (!window.confirm(`Remove "${ra.role.name}" from ${u.username}?`)) return;
                                apiCall(`/rbac/assignments/${ra.id}`, 'DELETE', undefined, 'Role removed.');
                              }}
                              className="text-slate-400 hover:text-rose-600 disabled:opacity-50"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          if (!window.confirm(`Log out ${u.username}?`)) return;
                          apiCall(`/rbac/users/${u.id}/revoke-sessions`, 'POST', {}, 'Logged out.');
                        }}
                        className={secondaryBtnCls}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Log Out
                      </button>
                      {u.isActive ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            if (!window.confirm(`Suspend "${u.username}"?`)) return;
                            apiCall(`/rbac/users/${u.id}/suspend`, 'POST', {}, 'Suspended.');
                          }}
                          className="btn-zoom inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <UserX className="h-3.5 w-3.5" />
                          Suspend
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            apiCall(`/rbac/users/${u.id}/activate`, 'POST', {}, 'Activated.')
                          }
                          className="btn-zoom inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Activate
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* CREATE ROLE MODAL */}
        {createModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">New Role</h3>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3">
                {createModalError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {createModalError}
                  </div>
                )}
                <Input
                  placeholder="Role name..."
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  className={inputCls}
                />
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(false)}
                    className={secondaryBtnCls}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      setCreateModalError(null);
                      const resolvedName = newRoleName.trim();
                      const resolvedCode = resolvedName
                        .toUpperCase()
                        .replace(/[^A-Z0-9_]+/g, '_')
                        .replace(/^_+|_+$/g, '');
                      if (resolvedName.length < 2 || resolvedCode.length < 2) {
                        setCreateModalError('Enter a valid role name.');
                        return;
                      }
                      const ok = await apiCall(
                        '/rbac/roles',
                        'POST',
                        {
                          name: resolvedName,
                          code: resolvedCode,
                          category: RoleCategory.CUSTOM,
                          permissions: [],
                        },
                        `Role "${resolvedName}" created.`,
                        (msg) => setCreateModalError(msg),
                      );
                      if (ok) {
                        setCreateModalOpen(false);
                        setNewRoleName('');
                        setCreateModalError(null);
                      }
                    }}
                    className={primaryBtnCls}
                  >
                    {saving ? 'Creating...' : 'Create'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* EDIT ROLE MODAL */}
        {editModalOpen && selectedRole && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Rename Role</h3>
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3">
                {editModalError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {editModalError}
                  </div>
                )}
                <Input
                  placeholder="Role name..."
                  value={editRoleName}
                  onChange={(e) => setEditRoleName(e.target.value)}
                  className={inputCls}
                />
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditModalOpen(false)}
                    className={secondaryBtnCls}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      setEditModalError(null);
                      const resolvedName = editRoleName.trim();
                      if (resolvedName.length < 2) {
                        setEditModalError('Enter a valid role name.');
                        return;
                      }
                      const ok = await apiCall(
                        `/rbac/roles/${selectedRole.id}`,
                        'PATCH',
                        { name: resolvedName },
                        'Role updated.',
                        (msg) => setEditModalError(msg),
                      );
                      if (ok) {
                        setEditModalOpen(false);
                        setEditModalError(null);
                      }
                    }}
                    className={primaryBtnCls}
                  >
                    {saving ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
