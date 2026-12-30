'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PermissionAction } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';
import {
  type RelationshipOptionItem,
} from '@/components/crm/CustomerRegistrationModal';
import { SlaTimerBadge } from '@/components/crm/SlaTimerBadge';
import { LeadsPipelinePanel } from '@/components/crm/LeadsPipelinePanel';
import {
  CustodyStatusBadge,
  type PassportCustodySummary,
} from '@/components/ui/custody-badge';
import { usePermissions } from '@/lib/permissions';
import {
  Archive,
  ArrowUpDown,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Edit3,
  Eye,
  Plus,
  Printer,
  QrCode,
  Search,
  Settings2,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const TERMINAL_STAGE_SET = new Set([
  'APPROVED',
  'COMPLETED',
  'DELIVERED',
  'WON',
  'CANCELLED',
  'REJECTED',
  'REFUNDED',
]);

function formatStageLabel(raw?: string | null): string {
  if (!raw) return '—';
  const trimmed = raw.trim();
  if (!trimmed) return '—';
  if (/^[A-Z0-9_]+$/.test(trimmed)) {
    return trimmed
      .toLowerCase()
      .split('_')
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(' ');
  }
  return trimmed;
}

function resolvePhotoSrc(photoUrl?: string | null): string | null {
  if (!photoUrl) return null;
  if (photoUrl.startsWith('data:') || /^https?:\/\//i.test(photoUrl)) {
    return photoUrl;
  }
  return `${API_BASE.replace(/\/api\/v1\/?$/, '')}${photoUrl}`;
}

function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

interface DashboardCustomer {
  id: string;
  customerCode: string;
  barcodeCode?: string | null;
  customerType: string;
  status: string;
  title?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  fullName: string;
  countryCode?: string | null;
  phone: string;
  whatsappSameAsMobile?: boolean;
  whatsappCountryCode?: string | null;
  whatsappNumber?: string | null;
  email?: string | null;
  country?: string | null;
  city?: string | null;
  photoUrl?: string | null;
  assignedEmployeeName?: string | null;
  branchName?: string | null;
  branchCode?: string | null;
  totalInvoiced?: number;
  totalPaid?: number;
  dueAmount?: number;
  hasRefundedInvoice?: boolean;
  latestApplicationStatus?: string | null;
  applicationCategories?: string[];
  createdAt: string;
  _count?: { serviceCases: number; applicants: number };
  serviceCases?: Array<{
    id: string;
    caseCode: string;
    orderCode?: string | null;
    applicationType: string;
    category: string;
    status: string;
    expectedCompletionAt?: string | null;
    passportCustody?: PassportCustodySummary[];
  }>;
}

interface DashboardStats {
  totalCustomers: number;
  existingCustomers: number;
  newCustomers: number;
  totalApplicants: number;
  singleApplications: number;
  multipleApplications: number;
  recentlyAddedCustomers: Array<{
    id: string;
    customerCode: string;
    fullName: string;
    phone: string;
    customerType: string;
    createdAt: string;
    _count?: { applicants: number };
  }>;
}

export default function CrmPage() {
  const router = useRouter();
  const { ctx, can } = usePermissions();
  const isStaff = ctx?.category !== 'CUSTOMER';
  const canCreate = can('crm', PermissionAction.CREATE);
  const canEdit = can('crm', PermissionAction.EDIT);
  const canAssign = can('crm', PermissionAction.ASSIGN);
  const canDelete = can('crm', PermissionAction.DELETE);
  const canDeleteLeads =
    canDelete && Boolean(ctx?.isOwnership || ctx?.category === 'SUPER_ADMIN');
  const [crmView, setCrmView] = useState<'clients' | 'leads'>('clients');
  const [initialShowAddLead, setInitialShowAddLead] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'leads' || params.get('tab') === 'leads') {
      setCrmView('leads');
      if (params.get('new') === '1') {
        setInitialShowAddLead(true);
      }
    }
  }, []);
  const canManageRel = can('organization', PermissionAction.MANAGE);

  const [items, setItems] = useState<DashboardCustomer[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [appTypeFilter, setAppTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [filterBranches, setFilterBranches] = useState<
    Array<{ id: string; code?: string; name: string; isActive?: boolean }>
  >([]);
  const [activeBranches, setActiveBranches] = useState<
    Array<{ id: string; code?: string; name: string }>
  >([]);
  const [employees, setEmployees] = useState<Array<{ id: string; fullName: string }>>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkEmpId, setBulkEmpId] = useState('');
  const [bulkBranchId, setBulkBranchId] = useState('');
  const [exportingCsv, setExportingCsv] = useState(false);
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    photo: true,
    orderId: false,
    country: false,
    categories: true,
    branch: true,
    financials: true,
    latestStatus: true,
    registered: false,
    assigned: true,
  });
  const [sortBy, setSortBy] = useState<'createdAt' | 'fullName' | 'customerCode'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [showCharts, setShowCharts] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [relationships, setRelationships] = useState<RelationshipOptionItem[]>([]);
  const [relModalOpen, setRelModalOpen] = useState(false);
  const [newRelName, setNewRelName] = useState('');

  // Quick Edit Modal
  const [editingCustomer, setEditingCustomer] = useState<DashboardCustomer | null>(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editWhatsappSame, setEditWhatsappSame] = useState(true);
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editType, setEditType] = useState('NEW');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '15',
        sortBy,
        sortOrder,
      });
      if (search.trim()) params.set('search', search.trim());
      if (typeFilter !== 'ALL') params.set('customerType', typeFilter);
      if (appTypeFilter !== 'ALL') params.set('applicationType', appTypeFilter);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (branchFilter !== 'ALL') params.set('branchId', branchFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await fetch(
        `${API_BASE}/operations/customers/dashboard?${params.toString()}`,
        { credentials: 'include' },
      );
      if (res.ok) {
        const data = await res.json();
        setItems(data.items ?? []);
        setStats(data.stats ?? null);
        setTotal(data.total ?? 0);
        setTotalPages(data.totalPages ?? 1);
        if (Array.isArray(data.availableBranches)) {
          setFilterBranches(data.availableBranches);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [
    page,
    search,
    typeFilter,
    appTypeFilter,
    statusFilter,
    branchFilter,
    dateFrom,
    dateTo,
    sortBy,
    sortOrder,
  ]);

  // Clear cross-page bulk selections when filters, search, or page change
  useEffect(() => {
    setSelectedIds([]);
  }, [page, search, typeFilter, appTypeFilter, statusFilter, branchFilter, dateFrom, dateTo, sortBy, sortOrder]);

  const loadRelationships = useCallback(async () => {
    const res = await fetch(`${API_BASE}/operations/relationships`, {
      credentials: 'include',
    });
    if (res.ok) {
      setRelationships(await res.json());
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    loadRelationships();
    Promise.all([
      fetch(`${API_BASE}/organization/branches`, { credentials: 'include' }),
      fetch(`${API_BASE}/employees/assignable`, { credentials: 'include' }),
    ])
      .then(async ([brR, empR]) => {
        if (brR.ok) {
          const bd = await brR.json();
          const rows = Array.isArray(bd) ? bd : Array.isArray(bd?.items) ? bd.items : [];
          setActiveBranches(
            rows.filter(
              (b: { isActive?: boolean; deletedAt?: string | null }) =>
                b.isActive !== false && !b.deletedAt,
            ),
          );
        }
        if (empR.ok) {
          const ed = await empR.json();
          if (Array.isArray(ed)) setEmployees(ed);
        }
      })
      .catch(() => {});
  }, [loadRelationships]);

  const exportCrmCsv = async () => {
    setExportingCsv(true);
    setActionError(null);
    try {
      const allRows: DashboardCustomer[] = [];
      let p = 1;
      let maxPages = 1;
      while (p <= maxPages && p <= 25) {
        const params = new URLSearchParams({
          page: String(p),
          limit: '200',
          sortBy,
          sortOrder,
        });
        if (search.trim()) params.set('search', search.trim());
        if (typeFilter !== 'ALL') params.set('customerType', typeFilter);
        if (appTypeFilter !== 'ALL') params.set('applicationType', appTypeFilter);
        if (statusFilter !== 'ALL') params.set('status', statusFilter);
        if (branchFilter !== 'ALL') params.set('branchId', branchFilter);
        if (dateFrom) params.set('dateFrom', dateFrom);
        if (dateTo) params.set('dateTo', dateTo);

        const res = await fetch(
          `${API_BASE}/operations/customers/dashboard?${params.toString()}`,
          { credentials: 'include' },
        );
        if (!res.ok) {
          setActionError('Failed to export clients CSV.');
          return;
        }
        const data = await res.json();
        allRows.push(...(data.items ?? []));
        maxPages = Math.max(1, Number(data.totalPages) || 1);
        p += 1;
      }

      const headers = [
        'Customer ID',
        'Customer Name',
        'Phone',
        'Country',
        'Customer Type',
        'Applications',
        'Categories',
        'Assigned Employee',
        'Branch',
        'Total Paid (BDT)',
        'Due Amount (BDT)',
        'Latest Status',
        'Registered Date',
      ];
      const rows = allRows.map((c) => [
        c.customerCode,
        c.fullName,
        `${c.countryCode ?? ''} ${c.phone.replace(/\D/g, '')}`.trim(),
        c.country ?? '',
        c.customerType,
        String(c._count?.serviceCases ?? 0),
        (c.applicationCategories ?? []).join(' | '),
        c.assignedEmployeeName ?? '',
        c.branchName ?? '',
        String(c.totalPaid ?? 0),
        String(c.dueAmount ?? 0),
        formatStageLabel(c.latestApplicationStatus),
        new Date(c.createdAt).toLocaleDateString('en-GB'),
      ]);
      const csv = [headers, ...rows]
        .map((r) => r.map((v) => sanitizeCsvCell(v)).join(','))
        .join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fly-foreign-customers-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${allRows.length} client(s) to CSV.`);
    } finally {
      setExportingCsv(false);
    }
  };

  const applyBulkAssignment = async () => {
    if (selectedIds.length === 0 || (!bulkEmpId && !bulkBranchId)) return;
    setActionError(null);
    const res = await fetch(`${API_BASE}/operations/customers/bulk-assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        customerIds: selectedIds,
        assignedEmployeeId: bulkEmpId || undefined,
        assignedBranchId: bulkBranchId || undefined,
      }),
    });
    if (res.ok) {
      setNotice(`Assigned ${selectedIds.length} customer(s) successfully.`);
      setSelectedIds([]);
      setBulkEmpId('');
      setBulkBranchId('');
      await loadDashboard();
    } else {
      const err = await res.json().catch(() => ({}));
      setActionError(
        typeof err?.message === 'string'
          ? err.message
          : 'Unable to bulk-assign selected customers.',
      );
    }
  };

  const openEdit = (c: DashboardCustomer) => {
    setEditingCustomer(c);
    setEditFirstName(c.firstName ?? c.fullName.split(' ')[0] ?? '');
    setEditLastName(c.lastName ?? c.fullName.split(' ').slice(1).join(' ') ?? '');
    setEditPhone(c.phone.replace(/\D/g, ''));
    setEditWhatsappSame(c.whatsappSameAsMobile !== false);
    setEditWhatsapp((c.whatsappNumber ?? c.phone).replace(/\D/g, ''));
    setEditEmail(c.email ?? '');
    setEditCity(c.city ?? '');
    setEditType(c.customerType);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    setActionError(null);
    const fullName = `${editFirstName.trim()} ${editLastName.trim()}`.trim();
    const cleanedPhone = editPhone.replace(/\D/g, '');
    if (!fullName || !cleanedPhone) {
      setActionError('Customer name and phone number are required.');
      return;
    }
    const res = await fetch(
      `${API_BASE}/operations/customers/${editingCustomer.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          customerType: editType,
          firstName: editFirstName.trim(),
          lastName: editLastName.trim(),
          fullName,
          phone: cleanedPhone,
          whatsappSameAsMobile: editWhatsappSame,
          whatsappNumber: editWhatsappSame
            ? cleanedPhone
            : editWhatsapp.replace(/\D/g, ''),
          email: editEmail.trim() || null,
          city: editCity.trim() || null,
        }),
      },
    );
    if (res.ok) {
      setNotice(`Updated ${fullName} (${editingCustomer.customerCode})`);
      setEditingCustomer(null);
      await loadDashboard();
    } else {
      const err = await res.json().catch(() => ({}));
      setActionError(
        typeof err?.message === 'string'
          ? err.message
          : 'Failed to update customer details.',
      );
    }
  };

  const handleDeleteCustomer = async (c: DashboardCustomer) => {
    if (
      !window.confirm(
        `Permanently delete customer ${c.fullName} (${c.customerCode})?\nThis action cannot be undone.`,
      )
    ) {
      return;
    }
    const res = await fetch(`${API_BASE}/operations/customers/${c.id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      setNotice(`Customer ${c.fullName} permanently deleted.`);
      loadDashboard();
    } else {
      const err = await res.json().catch(() => ({}));
      window.alert(
        typeof err?.message === 'string'
          ? err.message
          : 'Unable to delete this customer.',
      );
    }
  };

  const toggleArchive = async (c: DashboardCustomer) => {
    const nextStatus = c.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED';
    if (
      !window.confirm(
        `${nextStatus === 'ARCHIVED' ? 'Archive' : 'Restore'} customer ${c.fullName} (${c.customerCode})?`,
      )
    ) {
      return;
    }
    const res = await fetch(
      `${API_BASE}/operations/customers/${c.id}/archive`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status: nextStatus }),
      },
    );
    if (res.ok) {
      setNotice(`Customer ${c.customerCode} marked as ${nextStatus}.`);
      await loadDashboard();
    } else {
      const err = await res.json().catch(() => ({}));
      setActionError(
        typeof err?.message === 'string'
          ? err.message
          : 'Unable to update customer archive status.',
      );
    }
  };

  const addRelationshipOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRelName.trim()) return;
    setActionError(null);
    const res = await fetch(`${API_BASE}/operations/relationships`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ name: newRelName.trim(), isActive: true }),
    });
    if (res.ok) {
      setNewRelName('');
      await loadRelationships();
    } else {
      const err = await res.json().catch(() => ({}));
      setActionError(
        typeof err?.message === 'string'
          ? err.message
          : 'Failed to add relationship option.',
      );
    }
  };

  const toggleSort = (col: 'createdAt' | 'fullName' | 'customerCode') => {
    if (sortBy === col) {
      setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortOrder('asc');
    }
  };

  return (
    <AppShell title="Clients">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <Briefcase className="h-6 w-6 text-[#E2136E]" />
            Clients
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            disabled={exportingCsv}
            onClick={exportCrmCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingCsv ? 'Exporting...' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          {canManageRel && (
            <button
              type="button"
              onClick={() => setRelModalOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Relationships
            </button>
          )}
          {canCreate && (
            <>
              <Link
                href="/crm/new?mode=EXISTING"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:border-[#E2136E]/40 hover:text-[#E2136E]"
              >
                <UserCheck className="h-3.5 w-3.5" />
                Existing
              </Link>
              <Link
                href="/crm/new"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#c8105f]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add Client
              </Link>
            </>
          )}
        </div>
      </div>

      {notice && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {actionError && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Clients / Leads Switch */}
      <div className="mb-4 flex gap-2 print:hidden">
        <button
          type="button"
          onClick={() => setCrmView('clients')}
          className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition ${
            crmView === 'clients'
              ? 'bg-[#E2136E] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
          }`}
        >
          Clients
        </button>
        <button
          type="button"
          onClick={() => setCrmView('leads')}
          className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition ${
            crmView === 'leads'
              ? 'bg-[#E2136E] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
          }`}
        >
          Leads
        </button>
      </div>

      {crmView === 'leads' ? (
        <LeadsPipelinePanel
          canCreate={canCreate}
          canEdit={canEdit}
          canDelete={canDeleteLeads}
          initialShowAdd={initialShowAddLead}
          onNotice={setNotice}
        />
      ) : (
        <>
      {/* Clean 4-Card KPI Strip */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total Clients', value: stats?.totalCustomers ?? 0 },
          { label: 'New', value: stats?.newCustomers ?? 0 },
          { label: 'Repeat', value: stats?.existingCustomers ?? 0 },
          { label: 'Applicants', value: stats?.totalApplicants ?? 0 },
        ].map((k) => (
          <div
            key={k.label}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {k.label}
            </div>
            <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
              {k.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filters & Search Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search name, phone, ID, passport or barcode (FF-DOC-...)..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs focus:border-[#E2136E] focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowCharts((v) => !v)}
          className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
            showCharts
              ? 'border-[#E2136E] bg-pink-50 text-[#E2136E]'
              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
          }`}
        >
          {showCharts ? 'Hide Charts' : 'Charts'}
        </button>
        <select
          value={typeFilter}
          onChange={(e) => {
            setPage(1);
            setTypeFilter(e.target.value);
          }}
          className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700"
        >
          <option value="ALL">All Customer Types</option>
          <option value="NEW">New Customer</option>
          <option value="EXISTING">Existing Customer</option>
        </select>
        <select
          value={appTypeFilter}
          onChange={(e) => {
            setPage(1);
            setAppTypeFilter(e.target.value);
          }}
          className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700"
        >
          <option value="ALL">Single &amp; Multiple</option>
          <option value="SINGLE">Single-Person</option>
          <option value="MULTIPLE">Multiple-Person</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="ARCHIVED">Archived</option>
        </select>
        <select
          value={branchFilter}
          onChange={(e) => {
            setPage(1);
            setBranchFilter(e.target.value);
          }}
          className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700"
        >
          <option value="ALL">All Branches</option>
          {(filterBranches.length > 0 ? filterBranches : activeBranches).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
              {'isActive' in b && b.isActive === false ? ' (Archived)' : ''}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setPage(1);
            setDateFrom(e.target.value);
          }}
          className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs text-slate-700"
          title="Registration Date From"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setPage(1);
            setDateTo(e.target.value);
          }}
          className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs text-slate-700"
          title="Registration Date To"
        />
        <div className="relative">
          <button
            type="button"
            onClick={() => setColMenuOpen((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-white"
          >
            <Columns3 className="h-3.5 w-3.5 text-[#E2136E]" />
            Columns
          </button>
          {colMenuOpen && (
            <div className="absolute right-0 top-11 z-30 w-48 space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 text-xs shadow-xl">
              {(
                [
                  ['photo', 'Photo'],
                  ['orderId', 'Order ID'],
                  ['country', 'Country'],
                  ['categories', 'Categories'],
                  ['branch', 'Branch'],
                  ['financials', 'Paid & Due'],
                  ['latestStatus', 'Latest Status'],
                  ['assigned', 'Assigned Staff'],
                  ['registered', 'Reg. Date'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={visibleCols[key]}
                    onChange={(e) =>
                      setVisibleCols((prev) => ({ ...prev, [key]: e.target.checked }))
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Optional Donut Charts */}
      {showCharts && (
        <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <InteractiveDonutCard
            title="New vs Repeat Clients"
            totalLabel="Total Clients"
            valuePrefix=""
            size={180}
            strokeWidth={22}
            data={[
              { label: 'New', value: stats?.newCustomers ?? 0, color: '#E2136E' },
              { label: 'Repeat', value: stats?.existingCustomers ?? 0, color: '#10b981' },
            ]}
          />
          <InteractiveDonutCard
            title="Single vs Group Applications"
            totalLabel="Total"
            valuePrefix=""
            size={180}
            strokeWidth={22}
            data={[
              { label: 'Single', value: stats?.singleApplications ?? 0, color: '#2563eb' },
              { label: 'Group / Family', value: stats?.multipleApplications ?? 0, color: '#8b5cf6' },
            ]}
          />
        </div>
      )}

      {/* Bulk Assignment Action Bar */}
      {selectedIds.length > 0 && canAssign && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2136E]/30 bg-pink-50/70 px-4 py-2.5 text-xs">
          <span className="font-extrabold text-[#E2136E]">
            {selectedIds.length} customer(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkEmpId}
              onChange={(e) => setBulkEmpId(e.target.value)}
              className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
            >
              <option value="">Assign Employee...</option>
              {employees.map((em) => (
                <option key={em.id} value={em.id}>
                  {em.fullName}
                </option>
              ))}
            </select>
            <select
              value={bulkBranchId}
              onChange={(e) => setBulkBranchId(e.target.value)}
              className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
            >
              <option value="">Assign Branch...</option>
              {activeBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={applyBulkAssignment}
              className="h-8 rounded-xl bg-[#E2136E] px-3.5 font-semibold text-white hover:bg-[#c8105f]"
            >
              Assign Selected
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 font-semibold text-slate-600"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Desktop / Tablet Data Table */}
      <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11.5px]">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-2 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all customers"
                    checked={items.length > 0 && selectedIds.length === items.length}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? items.map((i) => i.id) : [])
                    }
                  />
                </th>
                {visibleCols.photo && <th className="px-2 py-2.5">Photo</th>}
                <th className="px-2 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('customerCode')}
                    className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                  >
                    Customer ID <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                {visibleCols.orderId && <th className="px-2 py-2.5 whitespace-nowrap">Order ID</th>}
                <th className="px-2 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('fullName')}
                    className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                  >
                    Customer Name <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-2 py-2.5">Phone</th>
                {visibleCols.country && <th className="px-2 py-2.5">Country</th>}
                {visibleCols.categories && <th className="px-2 py-2.5 whitespace-nowrap">Apps &amp; Sectors</th>}
                {visibleCols.financials && <th className="px-2 py-2.5 text-right whitespace-nowrap">Paid / Due</th>}
                {visibleCols.latestStatus && <th className="px-2 py-2.5">Stage</th>}
                {visibleCols.latestStatus && <th className="px-2 py-2.5 whitespace-nowrap">Deadline</th>}
                {visibleCols.branch && <th className="px-2 py-2.5">Branch</th>}
                {visibleCols.assigned && <th className="px-2 py-2.5">Assigned</th>}
                {visibleCols.registered && (
                  <th className="px-2 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleSort('createdAt')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900"
                    >
                      Registered <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                )}
                <th className="px-2 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={15} className="px-4 py-8 text-center text-slate-400">
                    Loading customers...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={15} className="px-4 py-8 text-center text-slate-400">
                    No matching customers found.
                  </td>
                </tr>
              ) : (
                items.map((c) => {
                  const latestCase = c.serviceCases?.[0];
                  const deadlineCase =
                    c.serviceCases?.find(
                      (sc) =>
                        sc.expectedCompletionAt &&
                        !TERMINAL_STAGE_SET.has(
                          String(sc.status || '')
                            .trim()
                            .toUpperCase()
                            .replace(/\s+/g, '_'),
                        ),
                    ) ?? latestCase;
                  const appCount = c._count?.serviceCases ?? 0;
                  const aplCount = c._count?.applicants ?? 0;
                  const isChecked = selectedIds.includes(c.id);
                  const photoSrc = isStaff ? resolvePhotoSrc(c.photoUrl) : null;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, c.id]
                                : prev.filter((id) => id !== c.id),
                            )
                          }
                        />
                      </td>
                      {visibleCols.photo && (
                        <td className="px-3 py-2.5">
                          {photoSrc ? (
                            <img
                              src={photoSrc}
                              alt={c.fullName}
                              crossOrigin="use-credentials"
                              className="h-8 w-8 rounded-full border border-slate-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-600">
                              {c.fullName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                        </td>
                      )}
                      <td className="px-2 py-2.5 tabular-nums text-[11px] font-bold tracking-tight text-[#E2136E]">
                        <Link
                          href={`/crm/${c.id}`}
                          prefetch={false}
                          onClick={(e) => {
                            e.preventDefault();
                            router.push(`/crm/${c.id}`);
                          }}
                          className="inline-flex items-center whitespace-nowrap py-0.5 hover:underline"
                        >
                          {c.customerCode}
                        </Link>
                        {!visibleCols.orderId && latestCase?.orderCode && (
                          <div className="whitespace-nowrap text-[10px] font-medium text-slate-500">
                            {latestCase.orderCode}
                          </div>
                        )}
                      </td>
                      {visibleCols.orderId && (
                        <td className="px-2 py-2.5 whitespace-nowrap tabular-nums text-[11px] font-semibold tracking-tight text-slate-700">
                          {latestCase?.orderCode ?? '—'}
                        </td>
                      )}
                      <td className="px-2 py-2.5">
                        <Link
                          href={`/crm/${c.id}`}
                          prefetch={false}
                          className="font-bold text-slate-900 hover:text-[#E2136E]"
                        >
                          {c.title ? `${c.title} ` : ''}
                          {c.fullName}
                        </Link>
                        <div className="text-[10.5px] text-slate-500">
                          {c.customerType} • {aplCount} Applicants
                          {!visibleCols.country && c.country ? ` • ${c.country}` : ''}
                        </div>
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap tabular-nums">
                        <div className="font-medium text-slate-800">
                          {c.countryCode} {c.phone.replace(/\D/g, '')}
                        </div>
                      </td>
                      {visibleCols.country && (
                        <td className="px-2 py-2.5 text-slate-600 max-w-[90px] truncate">
                          {c.country ?? 'Bangladesh'}
                        </td>
                      )}
                      {visibleCols.categories && (
                        <td className="px-2 py-2.5">
                          <div className="text-[11px] font-bold text-slate-800">
                            {appCount} App(s)
                          </div>
                          <div className="max-w-[115px] truncate text-[10px] text-slate-500">
                            {(c.applicationCategories ?? [])
                              .map((cat) =>
                                cat
                                  .replace(/_/g, ' ')
                                  .toLowerCase()
                                  .replace(/\b\w/g, (ch) => ch.toUpperCase()),
                              )
                              .join(', ') || '—'}
                          </div>
                        </td>
                      )}
                      {visibleCols.financials && (
                        <td className="px-2 py-2.5 whitespace-nowrap text-right tabular-nums">
                          <div className="font-bold text-emerald-700">
                            {(c.totalPaid ?? 0).toLocaleString()}
                          </div>
                          {c.hasRefundedInvoice &&
                          (c.totalPaid ?? 0) === 0 &&
                          (c.dueAmount ?? 0) === 0 ? (
                            <div className="text-[10px] font-semibold text-amber-600">
                              Refunded
                            </div>
                          ) : (
                            <div
                              className={`text-[10px] font-semibold ${
                                (c.dueAmount ?? 0) > 0 ? 'text-rose-600' : 'text-slate-400'
                              }`}
                            >
                              Due: {(c.dueAmount ?? 0).toLocaleString()}
                            </div>
                          )}
                        </td>
                      )}
                      {visibleCols.latestStatus && (
                        <td className="px-2 py-2.5">
                          <div className="flex flex-col items-start gap-1">
                            {c.latestApplicationStatus ? (
                              <span className="inline-block whitespace-nowrap rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-bold text-[#E2136E]">
                                {formatStageLabel(c.latestApplicationStatus)}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                            {latestCase && (
                              <CustodyStatusBadge
                                custody={latestCase.passportCustody?.[0]}
                                compact
                              />
                            )}
                          </div>
                        </td>
                      )}
                      {visibleCols.latestStatus && (
                        <td className="px-2 py-2.5">
                          {deadlineCase ? (
                            <SlaTimerBadge
                              deadlineIso={deadlineCase.expectedCompletionAt}
                              status={
                                deadlineCase.id === latestCase?.id
                                  ? (c.latestApplicationStatus ?? deadlineCase.status)
                                  : deadlineCase.status
                              }
                              label={`${c.fullName} (${deadlineCase.caseCode})`}
                              canEdit={canEdit}
                              onSaveDeadline={async (nextIso) => {
                                const res = await fetch(
                                  `${API_BASE}/operations/cases/${deadlineCase.id}/deadline`,
                                  {
                                    method: 'PATCH',
                                    credentials: 'include',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ expectedCompletionDate: nextIso }),
                                  },
                                );
                                if (res.ok) {
                                  await loadDashboard();
                                } else {
                                  const err = await res.json().catch(() => ({}));
                                  setActionError(
                                    typeof err?.message === 'string'
                                      ? err.message
                                      : 'Failed to save deadline.',
                                  );
                                }
                              }}
                            />
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                      )}
                      {visibleCols.branch && (
                        <td className="px-2 py-2.5 text-[11px]">
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#E2136E]/20 bg-pink-50/60 px-2 py-0.5 font-mono text-[10px] font-bold text-[#E2136E]">
                            {c.branchCode ?? 'HQ'}
                          </span>
                          <div className="mt-0.5 max-w-[125px] truncate text-[10px] font-medium text-slate-600">
                            {c.branchName ?? 'Head Office'}
                          </div>
                        </td>
                      )}
                      {visibleCols.assigned && (
                        <td className="px-2 py-2.5 text-[11px] text-slate-600 max-w-[115px] truncate">
                          <div>{c.assignedEmployeeName ?? '—'}</div>
                          {!visibleCols.branch && c.branchName && (
                            <div className="truncate text-[10px] text-slate-400">
                              {c.branchName}
                            </div>
                          )}
                        </td>
                      )}
                      {visibleCols.registered && (
                        <td className="px-2 py-2.5 whitespace-nowrap text-[11px] tabular-nums text-slate-600">
                          {new Date(c.createdAt).toLocaleDateString('en-GB')}
                        </td>
                      )}
                      <td className="px-2 py-2.5 text-right">
                        <div className="inline-flex items-center gap-0.5">
                          <Link
                            href={`/crm/${c.id}`}
                            prefetch={false}
                            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#E2136E]"
                            title="View Details"
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(c)}
                              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                              title="Edit Customer"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                          )}
                          <Link
                            href={`/crm/${c.id}?print=photo`}
                            prefetch={false}
                            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Photo-Enabled Print"
                          >
                            <Printer className="h-4 w-4" />
                          </Link>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => toggleArchive(c)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                              title="Archive / Restore"
                            >
                              <Archive className="h-4 w-4" />
                            </button>
                          )}
                          {canDeleteLeads && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomer(c)}
                              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                              title="Delete Permanently"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
            Loading customers...
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
            No matching customers found.
          </div>
        ) : (
          items.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="tabular-nums text-xs font-bold tracking-tight text-[#E2136E]">
                  {c.customerCode}
                </span>
                <div className="flex items-center gap-1.5">
                  {c.latestApplicationStatus && (
                    <span className="rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-bold text-[#E2136E]">
                      {formatStageLabel(c.latestApplicationStatus)}
                    </span>
                  )}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                    {c.status}
                  </span>
                </div>
              </div>
              <div className="mt-1 text-sm font-bold text-slate-900">
                {c.title ? `${c.title} ` : ''}
                {c.fullName}
              </div>
              <div className="text-xs text-slate-500">
                {c.countryCode} {c.phone.replace(/\D/g, '')} • {c.customerType} • {c._count?.applicants ?? 0} Applicants
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-1.5 text-[11px]">
                <span className="font-semibold text-slate-600">
                  {c.branchCode ?? 'HQ'} • {c.assignedEmployeeName ?? 'Unassigned'}
                </span>
                <span className="tabular-nums font-bold text-emerald-700">
                  Paid {(c.totalPaid ?? 0).toLocaleString()}
                  <span className={`ml-2 ${(c.dueAmount ?? 0) > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                    Due {(c.dueAmount ?? 0).toLocaleString()}
                  </span>
                </span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Link
                  href={`/crm/${c.id}`}
                  prefetch={false}
                  className="flex-1 rounded-xl bg-[#E2136E] py-2 text-center text-xs font-semibold text-white"
                >
                  View Profile
                </Link>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    Edit
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => toggleArchive(c)}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600"
                    aria-label="Archive / Restore"
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                )}
                {canDeleteLeads && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomer(c)}
                    className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                    aria-label="Delete Permanently"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <div>
          Showing page <strong>{page}</strong> of <strong>{totalPages}</strong> (
          {total} customers)
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 font-semibold disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Prev
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 font-semibold disabled:opacity-40"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Edit Modal */}
      {editingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={saveEdit}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                Edit Customer ({editingCustomer.customerCode})
              </h3>
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                value={editFirstName}
                onChange={(e) => setEditFirstName(e.target.value)}
                placeholder="First Name"
                className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
              />
              <input
                value={editLastName}
                onChange={(e) => setEditLastName(e.target.value)}
                placeholder="Last Name"
                className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
              />
              <input
                required
                type="tel"
                inputMode="numeric"
                pattern="[0-9]*"
                value={editPhone.replace(/\D/g, '')}
                onChange={(e) => setEditPhone(e.target.value.replace(/\D/g, ''))}
                placeholder="Phone"
                className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
              />
              <select
                value={editType}
                onChange={(e) => setEditType(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
              >
                <option value="NEW">NEW</option>
                <option value="EXISTING">EXISTING</option>
              </select>
              <input
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                placeholder="Email"
                className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
              />
              <input
                value={editCity}
                onChange={(e) => setEditCity(e.target.value)}
                placeholder="City / District"
                className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
              />
            </div>
            <div className="flex items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={editWhatsappSame}
                  onChange={(e) => setEditWhatsappSame(e.target.checked)}
                />
                Same WhatsApp Number
              </label>
              {!editWhatsappSame && (
                <input
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={editWhatsapp.replace(/\D/g, '')}
                  onChange={(e) => setEditWhatsapp(e.target.value.replace(/\D/g, ''))}
                  placeholder="WhatsApp Number"
                  className="h-9 flex-1 rounded-xl border border-slate-200 px-3 text-xs"
                />
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Relationship Options Modal */}
      {relModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                Manage Applicant Relationships
              </h3>
              <button
                type="button"
                onClick={() => setRelModalOpen(false)}
                className="rounded-lg p-1 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={addRelationshipOption} className="flex gap-2">
              <input
                value={newRelName}
                onChange={(e) => setNewRelName(e.target.value)}
                placeholder="e.g. Cousin, Business Partner"
                className="h-9 flex-1 rounded-xl border border-slate-200 px-3 text-xs"
              />
              <button
                type="submit"
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#E2136E] px-3 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </form>
            <div className="max-h-60 space-y-1.5 overflow-y-auto">
              {relationships.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-slate-800">{r.name}</span>
                  <span className="text-[11px] text-slate-500">
                    {r.isDefault ? 'Default' : 'Custom'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </AppShell>
  );
}
