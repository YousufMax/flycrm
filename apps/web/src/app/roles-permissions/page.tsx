'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ALL_DATA_SCOPES,
  ALL_PERMISSION_ACTIONS,
  DataScope,
  PermissionAction,
  RBAC_MODULES,
  RoleCategory,
} from '@fly-foreign/shared';
import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  History,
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
import { PermissionGate, clearPermissionsCache, usePermissions } from '@/lib/permissions';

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
  subtitle: string;
  badgeColor: string;
  perms: Array<{ resource: string; actions: PermissionAction[]; scope: DataScope }>;
}> = [
  {
    id: 'peon',
    label: 'Office Assistant / Peon',
    subtitle: 'Add New Customer + View Expenses + Own Attendance • No Leads/Payroll',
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
    label: 'General Employee / Intern',
    subtitle: 'Add New Customer + View Expenses + Own Portal/Attendance • No Leads/Payroll',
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
    label: 'Receptionist / Front Desk',
    subtitle: 'Add Walk-in Clients, View Expenses & Leads • No Payroll/HR Admin',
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
    label: 'Sales / Visa Consultant',
    subtitle: 'Assigned Leads & Service Files + Expense View + Own Commission',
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
    label: 'Accountant / Finance',
    subtitle: 'Add Customer, Invoices, GL, Payroll & Reports • No Admin Config',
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
    subtitle: 'Add Customer, View Expenses, Employees, Attendance & Leave',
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
    subtitle: 'Full Branch CRM, Expenses, Files, Team & Leave Approval',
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
  { label: 'Admin Config', resources: ['settings', 'system_config'] },
];

const inputCls =
  'h-9 border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus-visible:ring-[#E2136E]';
const selectCls =
  'flex h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E2136E]';
const secondaryBtnCls =
  'btn-zoom inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50';
const primaryBtnCls =
  'btn-zoom inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#E2136E] px-3.5 text-xs font-semibold text-white shadow-sm shadow-[#E2136E]/25 hover:bg-[#c81061] disabled:opacity-50';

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
  const { isOwnership, refresh: refreshMyPermissions } = usePermissions();
  const [tab, setTab] = useState<'roles' | 'users' | 'custom' | 'requests' | 'audit'>('roles');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const selectedRoleIdRef = useRef<string | null>(null);
  selectedRoleIdRef.current = selectedRoleId;
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [moduleSearch, setModuleSearch] = useState('');
  const [draftPerms, setDraftPerms] = useState<RolePermissionRow[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Create Role Modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleCode, setNewRoleCode] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [createModalError, setCreateModalError] = useState<string | null>(null);

  // Edit Role Modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editRoleName, setEditRoleName] = useState('');
  const [editRoleCategory, setEditRoleCategory] = useState<string>(RoleCategory.CUSTOM);
  const [editRoleDesc, setEditRoleDesc] = useState('');
  const [editModalError, setEditModalError] = useState<string | null>(null);

  const [users, setUsers] = useState<UserWithRoles[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [assignUserId, setAssignUserId] = useState('');
  const [assignRoleId, setAssignRoleId] = useState('');
  const [assignExpiry, setAssignExpiry] = useState('');
  const [assignReason, setAssignReason] = useState('');

  const [customPerms, setCustomPerms] = useState<
    Array<{ id: string; code: string; resource: string; action: string; description?: string; isSensitive: boolean }>
  >([]);
  const [cpCode, setCpCode] = useState('');
  const [cpResource, setCpResource] = useState('reports');
  const [cpAction, setCpAction] = useState<PermissionAction>(PermissionAction.VIEW);
  const [cpDesc, setCpDesc] = useState('');
  const [cpSensitive, setCpSensitive] = useState(false);

  const [accessRequests, setAccessRequests] = useState<
    Array<{ id: string; targetUserId: string; roleId?: string; reason: string; status: string; requiresOwnershipApproval: boolean; createdAt: string }>
  >([]);
  const [assignmentHistory, setAssignmentHistory] = useState<
    Array<{ id: string; userId: string; roleId: string; action: string; reason?: string; createdAt: string }>
  >([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{ id: string; action: string; entityType: string; entityId?: string; actorId?: string; createdAt: string }>
  >([]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? null,
    [roles, selectedRoleId],
  );

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roles.filter((r) => {
      if (categoryFilter && r.category !== categoryFilter) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [roles, search, categoryFilter]);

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
      const [rolesRes, usersRes, cpRes, reqRes, histRes, auditRes] = await Promise.all([
        fetch(`${API_BASE}/rbac/roles`, { credentials: 'include' }),
        fetch(`${API_BASE}/rbac/users`, { credentials: 'include' }),
        fetch(`${API_BASE}/rbac/custom-permissions`, { credentials: 'include' }),
        fetch(`${API_BASE}/rbac/access-requests`, { credentials: 'include' }),
        fetch(`${API_BASE}/rbac/assignment-history`, { credentials: 'include' }),
        fetch(`${API_BASE}/rbac/audit-logs`, { credentials: 'include' }),
      ]);

      if (rolesRes.status === 401 || rolesRes.status === 403) {
        setAuthError('Sign in with an Administrator or Owner account to manage roles.');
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
      }
      if (usersRes.ok) setUsers(await usersRes.json());
      if (cpRes.ok) setCustomPerms(await cpRes.json());
      if (reqRes.ok) setAccessRequests(await reqRes.json());
      if (histRes.ok) setAssignmentHistory(await histRes.json());
      if (auditRes.ok) setAuditLogs(await auditRes.json());
    } catch {
      setBanner({ type: 'err', text: 'Failed to connect to RBAC API.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selectRole = (role: RoleItem) => {
    setSelectedRoleId(role.id);
    setDraftPerms(role.permissions.map((p) => ({ ...p })));
    setPreviewOpen(false);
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
    setDraftPerms((prev) => {
      const existingCount = prev.filter((p) => p.resource === resource && p.isEnabled).length;
      const others = prev.filter((p) => p.resource !== resource);
      if (existingCount === ALL_PERMISSION_ACTIONS.length) {
        return others;
      }
      return [
        ...others,
        ...ALL_PERMISSION_ACTIONS.map((action) => ({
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
      await Promise.all([loadAll(), refreshMyPermissions()]);
      return true;
    } catch {
      const errMsg = 'Network error while communicating with RBAC API.';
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
        {/* Clean Apple-Style Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#E2136E]/10 text-[#E2136E]">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                Roles &amp; Permissions
              </h1>
              <p className="text-xs text-slate-500">
                {roles.length} roles • {users.length} users
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isOwnership && (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-800">
                <Lock className="h-3.5 w-3.5" />
                Ownership
              </span>
            )}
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

        {/* Segmented Control Tabs */}
        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
          {[
            { id: 'roles', label: `Roles (${roles.length})` },
            { id: 'users', label: `Users (${users.length})` },
            { id: 'custom', label: `Custom (${customPerms.length})` },
            { id: 'requests', label: `Requests (${accessRequests.length})` },
            { id: 'audit', label: 'Audit Logs' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: ROLES & MATRIX */}
        {tab === 'roles' && (
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Sidebar Role List */}
            <div className="min-w-0 space-y-3 lg:col-span-4 xl:col-span-3">
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
                  <Search className="h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search roles..."
                    className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </div>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className={selectCls}
                >
                  <option value="">All Categories</option>
                  {Object.values(RoleCategory).map((c) => (
                    <option key={c} value={c}>
                      {c.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>

              <div className="max-h-[600px] space-y-1.5 overflow-y-auto pr-1">
                {filteredRoles.map((r) => {
                  const active = selectedRole?.id === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => selectRole(r)}
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition ${
                        active
                          ? 'border-[#E2136E] bg-[#E2136E]/[0.06] shadow-sm'
                          : 'border-slate-200/80 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`truncate text-xs font-bold ${active ? 'text-[#E2136E]' : 'text-slate-900'}`}>
                          {r.name}
                        </span>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {r._count.userAssignments}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-500">
                        <span className="truncate">{r.category.replace(/_/g, ' ')}</span>
                        {r.isOwnership && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                            Owner
                          </span>
                        )}
                        {!r.isActive && (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-700">
                            Inactive
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Matrix Panel */}
            <div className="min-w-0 lg:col-span-8 xl:col-span-9">
              {!selectedRole ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
                  Select a role from the list to configure permissions.
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                  {/* Role Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold text-slate-900">{selectedRole.name}</h2>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
                          {selectedRole.code}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {selectedRole._count.userAssignments} active user(s) • {draftPerms.length} permissions enabled
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewOpen((v) => !v)}
                        className={secondaryBtnCls}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {previewOpen ? 'Hide Preview' : 'Preview'}
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          apiCall(
                            `/rbac/roles/${selectedRole.id}/clone`,
                            'POST',
                            {
                              name: `${selectedRole.name} Copy`,
                              code: `${selectedRole.code}_COPY_${Date.now().toString().slice(-4)}`,
                            },
                            'Role cloned.',
                          )
                        }
                        className={secondaryBtnCls}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Clone
                      </button>
                      {!selectedRole.isOwnership && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            setEditRoleName(selectedRole.name);
                            setEditRoleCategory(selectedRole.category);
                            setEditRoleDesc(selectedRole.description ?? '');
                            setEditModalError(null);
                            setEditModalOpen(true);
                          }}
                          className={secondaryBtnCls}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit Info
                        </button>
                      )}
                      {!selectedRole.isSystem && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            if (!window.confirm(`Delete custom role "${selectedRole.name}"?`)) return;
                            apiCall(`/rbac/roles/${selectedRole.id}`, 'DELETE', undefined, 'Role deleted.');
                          }}
                          className="btn-zoom inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          apiCall(
                            `/rbac/roles/${selectedRole.id}`,
                            'PATCH',
                            {
                              permissions: draftPerms.map((p) => ({
                                resource: p.resource,
                                action: p.action,
                                scope: p.scope,
                                isEnabled: p.isEnabled,
                              })),
                            },
                            'Permissions saved.',
                          )
                        }
                        className={primaryBtnCls}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {saving ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </div>

                  {previewOpen && (
                    <div className="border-b border-amber-200 bg-amber-50/70 px-5 py-3 text-xs">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-amber-900">
                          Effective Role Permissions Preview ({draftPerms.filter((p) => p.isEnabled).length} active)
                        </p>
                        <button
                          type="button"
                          onClick={() => setPreviewOpen(false)}
                          className="text-[11px] font-semibold text-amber-800 hover:underline"
                        >
                          Close
                        </button>
                      </div>
                      <div className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                        {draftPerms.filter((p) => p.isEnabled).map((p) => (
                          <span
                            key={`${p.resource}-${p.action}`}
                            className="rounded-md border border-amber-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-700"
                          >
                            {p.resource.replace(/_/g, ' ')} • {p.action} ({p.scope.replace(/_/g, ' ')})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Enterprise One-Click Role Presets + Live Sidebar Access Preview */}
                  {!selectedRole.isOwnership && (
                    <div className="border-b border-slate-100 bg-slate-50/60 px-5 py-3.5 space-y-3">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            One-Click Security Presets (Least-Privilege Blueprints)
                          </span>
                          <span className="text-[10.5px] text-slate-400">
                            Click a preset, then click Save Changes
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {ROLE_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              title={preset.subtitle}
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
                                  text: `Applied "${preset.label}" blueprint (${rows.length} permissions). Click "Save Changes" to persist.`,
                                });
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition hover:brightness-95 ${preset.badgeColor}`}
                            >
                              <Shield className="h-3 w-3 shrink-0" />
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Live Sidebar & Page Visibility Preview */}
                      <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-700">
                            Live Sidebar & Module Visibility for &ldquo;{selectedRole.name}&rdquo;
                          </span>
                          <span className="text-[10px] text-slate-400">
                            My Portal & Client Tracker are always accessible
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {SIDEBAR_ACCESS_PREVIEW.map((item) => {
                            const matchedPerm = draftPerms.find(
                              (p) =>
                                p.isEnabled &&
                                p.action === PermissionAction.VIEW &&
                                item.resources.includes(p.resource),
                            );
                            const isVisible = Boolean(matchedPerm);
                            return (
                              <span
                                key={item.label}
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${
                                  isVisible
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-rose-200/80 bg-rose-50/70 text-rose-600 line-through decoration-rose-400/70'
                                }`}
                              >
                                {isVisible ? (
                                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                                ) : (
                                  <Lock className="h-3 w-3 shrink-0" />
                                )}
                                {item.label}
                                {isVisible && matchedPerm?.scope && (
                                  <span className="ml-0.5 rounded bg-emerald-100/90 px-1 text-[9px] font-bold uppercase text-emerald-800">
                                    {matchedPerm.scope.replace(/_/g, ' ')}
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Module Search Bar */}
                  <div className="border-b border-slate-100 px-5 py-2.5">
                    <div className="flex max-w-xs items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
                      <Search className="h-3.5 w-3.5 text-slate-400" />
                      <input
                        value={moduleSearch}
                        onChange={(e) => setModuleSearch(e.target.value)}
                        placeholder="Filter modules..."
                        className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  {/* Clean Matrix Table */}
                  <div className="max-h-[540px] overflow-auto">
                    <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50/95 text-[10.5px] font-semibold text-slate-600 backdrop-blur">
                        <tr>
                          <th className="px-3 py-2.5">Module</th>
                          <th className="px-1.5 py-2.5">Scope</th>
                          <th className="px-1.5 py-2.5 text-center">All</th>
                          {ALL_PERMISSION_ACTIONS.map((a) => (
                            <th key={a} className="px-1 py-2.5 text-center whitespace-nowrap">
                              {ACTION_LABELS[a]}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredModules.map((mod) => {
                          const modPerms = draftPerms.filter(
                            (p) => p.resource === mod.code && p.isEnabled,
                          );
                          const currentScope = (modPerms[0]?.scope ?? DataScope.OWN) as DataScope;
                          const allChecked = modPerms.length === ALL_PERMISSION_ACTIONS.length;
                          return (
                            <tr key={mod.code} className="hover:bg-slate-50/80">
                              <td className="px-4 py-2.5 font-medium text-slate-800 whitespace-nowrap">
                                {mod.name}
                                {mod.isOwnershipProtected && (
                                  <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                                    Owner
                                  </span>
                                )}
                              </td>
                              <td className="px-2 py-1.5">
                                <select
                                  value={currentScope}
                                  onChange={(e) => setModuleScope(mod.code, e.target.value as DataScope)}
                                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#E2136E]"
                                >
                                  {ALL_DATA_SCOPES.map((sc) => (
                                    <option key={sc} value={sc}>
                                      {sc.replace(/_/g, ' ')}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={allChecked}
                                  onChange={() => toggleAllForModule(mod.code, currentScope)}
                                  className="h-3.5 w-3.5 cursor-pointer accent-slate-800"
                                  title="Toggle all actions"
                                />
                              </td>
                              {ALL_PERMISSION_ACTIONS.map((act) => {
                                const active = modPerms.some((p) => p.action === act);
                                return (
                                  <td key={act} className="px-1.5 py-1.5 text-center">
                                    <input
                                      type="checkbox"
                                      checked={active}
                                      onChange={() => togglePermission(mod.code, act, currentScope)}
                                      className="h-3.5 w-3.5 cursor-pointer accent-[#E2136E]"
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

        {/* TAB 2: USERS & ASSIGNMENTS */}
        {tab === 'users' && (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-4">
              <h3 className="text-sm font-bold text-slate-900">Assign Role</h3>
              <select value={assignUserId} onChange={(e) => setAssignUserId(e.target.value)} className={selectCls}>
                <option value="">Select User</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.username} ({u.email})
                  </option>
                ))}
              </select>
              <select value={assignRoleId} onChange={(e) => setAssignRoleId(e.target.value)} className={selectCls}>
                <option value="">Select Role</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <div>
                <label className="text-[11px] font-medium text-slate-500">
                  Temporary Expiry (Optional)
                </label>
                <Input
                  type="datetime-local"
                  value={assignExpiry}
                  onChange={(e) => setAssignExpiry(e.target.value)}
                  className={inputCls}
                />
              </div>
              <Input
                placeholder="Reason"
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                className={inputCls}
              />
              <button
                type="button"
                disabled={saving}
                className={`${primaryBtnCls} w-full justify-center`}
                onClick={async () => {
                  if (!assignUserId || !assignRoleId) {
                    setBanner({ type: 'err', text: 'Please select both a User and a Role before assigning.' });
                    return;
                  }
                  const ok = await apiCall(
                    '/rbac/assignments',
                    'POST',
                    {
                      userId: assignUserId,
                      roleId: assignRoleId,
                      expiresAt: assignExpiry ? new Date(assignExpiry).toISOString() : null,
                      reason: assignReason.trim() || undefined,
                    },
                    'Role assigned.',
                  );
                  if (ok) {
                    setAssignUserId('');
                    setAssignRoleId('');
                    setAssignExpiry('');
                    setAssignReason('');
                  }
                }}
              >
                {saving ? 'Assigning...' : 'Assign Role'}
              </button>
            </div>

            <div className="min-w-0 space-y-2.5 lg:col-span-8">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user by username, email, or assigned role..."
                  className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
                />
              </div>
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
                <div key={u.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {u.username} <span className="text-xs font-normal text-slate-500">{u.email}</span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {u.sessions.length} active session(s) •{' '}
                        <span className={u.isActive ? 'font-semibold text-emerald-700' : 'font-semibold text-rose-600'}>
                          {u.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          if (!window.confirm(`Revoke all active sessions for ${u.username}?`)) return;
                          apiCall(`/rbac/users/${u.id}/revoke-sessions`, 'POST', {}, 'Sessions revoked.');
                        }}
                        className={secondaryBtnCls}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Revoke Sessions
                      </button>
                      {u.isActive ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            if (!window.confirm(`Suspend user "${u.username}"?`)) return;
                            apiCall(`/rbac/users/${u.id}/suspend`, 'POST', {}, 'User suspended.');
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
                            apiCall(`/rbac/users/${u.id}/activate`, 'POST', {}, 'User activated.')
                          }
                          className="btn-zoom inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Activate
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {u.roleAssignments.map((ra) => (
                      <span
                        key={ra.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {ra.role.name}
                        {ra.expiresAt && (
                          <span className="text-[10px] text-amber-700">({ra.expiresAt.slice(0, 10)})</span>
                        )}
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            if (!window.confirm(`Revoke "${ra.role.name}" from ${u.username}?`)) return;
                            apiCall(`/rbac/assignments/${ra.id}`, 'DELETE', undefined, 'Role revoked.');
                          }}
                          className="text-slate-400 hover:text-rose-600 disabled:opacity-50"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: CUSTOM PERMISSIONS */}
        {tab === 'custom' && (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
              <h3 className="text-sm font-bold text-slate-900">New Custom Permission</h3>
              <Input
                placeholder="Code (e.g. REPORTS_AUDIT_EXPORT)"
                value={cpCode}
                onChange={(e) => setCpCode(e.target.value)}
                className={inputCls}
              />
              <Input
                placeholder="Module / Resource"
                value={cpResource}
                onChange={(e) => setCpResource(e.target.value)}
                className={inputCls}
              />
              <select
                value={cpAction}
                onChange={(e) => setCpAction(e.target.value as PermissionAction)}
                className={selectCls}
              >
                {ALL_PERMISSION_ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
              <Input
                placeholder="Description"
                value={cpDesc}
                onChange={(e) => setCpDesc(e.target.value)}
                className={inputCls}
              />
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={cpSensitive}
                  onChange={(e) => setCpSensitive(e.target.checked)}
                  className="accent-[#E2136E]"
                />
                Sensitive Permission
              </label>
              <button
                type="button"
                disabled={saving}
                className={`${primaryBtnCls} w-full justify-center`}
                onClick={async () => {
                  const cleanCode = cpCode
                    .trim()
                    .toUpperCase()
                    .replace(/[^A-Z0-9_]+/g, '_')
                    .replace(/^_+|_+$/g, '');
                  const cleanRes = cpResource.trim();
                  if (!cleanCode || cleanCode.length < 2 || !cleanRes) {
                    setBanner({
                      type: 'err',
                      text: 'Permission Code (min 2 chars) and Module / Resource are required.',
                    });
                    return;
                  }
                  const ok = await apiCall(
                    '/rbac/custom-permissions',
                    'POST',
                    {
                      code: cleanCode,
                      resource: cleanRes,
                      action: cpAction,
                      description: cpDesc.trim() || undefined,
                      isSensitive: cpSensitive,
                    },
                    'Custom permission created.',
                  );
                  if (ok) {
                    setCpCode('');
                    setCpDesc('');
                    setCpSensitive(false);
                  }
                }}
              >
                {saving ? 'Creating...' : 'Create Permission'}
              </button>
            </div>
            <div className="min-w-0 space-y-2 lg:col-span-7">
              {customPerms.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                  No custom permissions created yet.
                </div>
              ) : (
                customPerms.map((cp) => (
                  <div key={cp.id} className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-sm">
                    <p className="font-bold text-slate-900">
                      {cp.code} — {cp.resource}:{cp.action}
                    </p>
                    {cp.description && <p className="mt-0.5 text-slate-500">{cp.description}</p>}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 4: ACCESS REQUESTS */}
        {tab === 'requests' && (
          <div className="space-y-2.5">
            {accessRequests.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                No access requests pending.
              </div>
            ) : (
              accessRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-sm"
                >
                  <div>
                    <p className="font-bold text-slate-900">
                      #{req.id.slice(0, 8)} • {req.status}
                      {req.requiresOwnershipApproval && (
                        <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-[10px] text-amber-800">
                          Ownership Approval
                        </span>
                      )}
                    </p>
                    <p className="text-slate-500">{req.reason}</p>
                  </div>
                  {req.status === 'PENDING' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          apiCall(`/rbac/access-requests/${req.id}`, 'PATCH', { status: 'APPROVED' }, 'Approved.')
                        }
                        className="btn-zoom rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          apiCall(`/rbac/access-requests/${req.id}`, 'PATCH', { status: 'REJECTED' }, 'Rejected.')
                        }
                        className={secondaryBtnCls}
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 5: AUDIT LOGS */}
        {tab === 'audit' && (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <History className="h-4 w-4 text-[#E2136E]" />
                Assignment History
              </h3>
              <div className="max-h-96 space-y-1.5 overflow-y-auto text-xs">
                {assignmentHistory.map((h) => (
                  <div key={h.id} className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
                    <strong>
                      {h.action.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
                    </strong>{' '}
                    • User {h.userId.slice(0, 8)} • {new Date(h.createdAt).toLocaleString('en-GB')}
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Shield className="h-4 w-4 text-[#E2136E]" />
                Security Audit Logs
              </h3>
              <div className="max-h-96 space-y-1.5 overflow-y-auto text-xs">
                {auditLogs.map((a) => (
                  <div key={a.id} className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
                    <strong>
                      {a.action.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
                    </strong>{' '}
                    • {a.entityType.replace(/_/g, ' ')} • {new Date(a.createdAt).toLocaleString('en-GB')}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* CREATE CUSTOM ROLE MODAL */}
        {createModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Create Custom Role</h3>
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
                  placeholder="Role Name (e.g. Visa Auditor)"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  className={inputCls}
                />
                <Input
                  placeholder="Role Code (optional, auto-generated from name)"
                  value={newRoleCode}
                  onChange={(e) => setNewRoleCode(e.target.value)}
                  className={inputCls}
                />
                <Input
                  placeholder="Description (optional)"
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  className={inputCls}
                />
                <div className="flex justify-end gap-2 pt-2">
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
                      const resolvedCode = (newRoleCode.trim() || resolvedName)
                        .toUpperCase()
                        .replace(/[^A-Z0-9_]+/g, '_')
                        .replace(/^_+|_+$/g, '');
                      if (resolvedName.length < 2 || resolvedCode.length < 2) {
                        setCreateModalError('Role Name must be at least 2 characters.');
                        return;
                      }
                      const ok = await apiCall(
                        '/rbac/roles',
                        'POST',
                        {
                          name: resolvedName,
                          code: resolvedCode,
                          category: RoleCategory.CUSTOM,
                          description: newRoleDesc.trim() || undefined,
                          permissions: [],
                        },
                        `Custom role "${resolvedName}" created.`,
                        (msg) => setCreateModalError(msg),
                      );
                      if (ok) {
                        setCreateModalOpen(false);
                        setNewRoleName('');
                        setNewRoleCode('');
                        setNewRoleDesc('');
                        setCreateModalError(null);
                      }
                    }}
                    className={primaryBtnCls}
                  >
                    {saving ? 'Creating...' : 'Create Role'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* EDIT ROLE METADATA MODAL */}
        {editModalOpen && selectedRole && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Edit Role Info</h3>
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
                  placeholder="Role Name"
                  value={editRoleName}
                  onChange={(e) => setEditRoleName(e.target.value)}
                  className={inputCls}
                />
                <select
                  value={editRoleCategory}
                  onChange={(e) => setEditRoleCategory(e.target.value)}
                  className={selectCls}
                >
                  {Object.values(RoleCategory)
                    .filter((c) => c !== RoleCategory.OWNERSHIP)
                    .map((c) => (
                      <option key={c} value={c}>
                        {c.replace(/_/g, ' ')}
                      </option>
                    ))}
                </select>
                <Input
                  placeholder="Description (optional)"
                  value={editRoleDesc}
                  onChange={(e) => setEditRoleDesc(e.target.value)}
                  className={inputCls}
                />
                <div className="flex justify-end gap-2 pt-2">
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
                        setEditModalError('Role Name must be at least 2 characters.');
                        return;
                      }
                      const ok = await apiCall(
                        `/rbac/roles/${selectedRole.id}`,
                        'PATCH',
                        {
                          name: resolvedName,
                          category: editRoleCategory,
                          description: editRoleDesc.trim() || undefined,
                        },
                        `Role "${resolvedName}" updated.`,
                        (msg) => setEditModalError(msg),
                      );
                      if (ok) {
                        setEditModalOpen(false);
                        setEditModalError(null);
                      }
                    }}
                    className={primaryBtnCls}
                  >
                    {saving ? 'Saving...' : 'Save Info'}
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
