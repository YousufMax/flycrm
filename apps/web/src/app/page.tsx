'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PermissionAction } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { EmployeeWorkspaceDashboard } from '@/components/EmployeeWorkspaceDashboard';
import { TeamPerformanceBoard } from '@/components/TeamPerformanceBoard';
import { useI18n } from '@/lib/i18n';
import { usePermissions } from '@/lib/permissions';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';
import {
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  Clock,
  Coins,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  Plane,
  Plus,
  Search,
  TrendingUp,
  UserPlus,
  Wallet,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface LiveCaseRow {
  id: string;
  caseCode: string;
  orderCode?: string | null;
  category: string;
  destination?: string | null;
  sellingPrice: string;
  supplierCost?: string;
  advancePayment?: string;
  status: string;
  createdAt: string;
  customer?: {
    id?: string;
    fullName?: string;
    customerCode?: string;
  };
  invoices?: Array<{
    totalAmount: string;
    paidAmount: string;
    status: string;
  }>;
  passportCustody?: Array<{
    deliveredDate?: string | null;
  }>;
}

interface ReportsKpiData {
  totalRevenue: number;
  totalSupplierCost: number;
  grossProfit: number;
  totalCases: number;
  confirmedCollections?: number;
  outstandingReceivables: number;
  payrollCost: number;
  commissionCost: number;
  personalCommission?: number;
  viewerCategory?: string;
  enforcedBranchId?: string | null;
  branches?: Array<{ id: string; code: string; name: string; city: string; isArchived?: boolean }>;
  countryServiceBase: Array<{
    destination: string | null;
    category: string;
    _count: { id: number };
    _sum: { sellingPrice: string | null; profitAmount: string | null };
  }>;
}

interface DashboardStatements {
  profitAndLoss: {
    totalSalesRevenue: number;
    glOtherIncome: number;
    grossRevenue?: number;
    totalSupplierCost: number;
    glOperatingExpenses?: number;
    glSalaryExpenses?: number;
    totalCommissions: number;
    totalRefunds: number;
    netRevenue?: number;
    totalCost?: number;
    netProfit: number;
  };
}

type FilterStatus = 'all' | 'paid' | 'pending';

function getPaymentStatus(c: LiveCaseRow): 'paid' | 'pending' {
  const allInvs = c.invoices ?? [];
  const activeInvs = allInvs.filter((inv) => {
    const st = (inv.status || '').trim().toUpperCase();
    return st !== 'CANCELLED' && st !== 'REFUNDED';
  });
  if (activeInvs.length > 0) {
    const totalBilled = activeInvs.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0);
    const totalPaid = activeInvs.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0);
    return totalBilled > 0 && totalPaid >= totalBilled ? 'paid' : 'pending';
  }
  if (allInvs.length > 0) {
    return 'pending';
  }
  const selling = Number(c.sellingPrice) || 0;
  const adv = Number(c.advancePayment) || 0;
  if (selling > 0 && adv >= selling) {
    return 'paid';
  }
  return 'pending';
}

function formatLabel(val: string): string {
  return val
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function ManagementDashboardPage() {
  const router = useRouter();
  const { t } = useI18n();
  const { ctx, loading: permsLoading, canAny } = usePermissions();

  useEffect(() => {
    if (!permsLoading && !ctx) {
      router.replace('/login');
    }
  }, [permsLoading, ctx, router]);

  const canViewExecMetrics =
    !permsLoading &&
    !!ctx &&
    (ctx.isOwnership || canAny(['reports', 'accounting'], PermissionAction.VIEW));
  const canAddClient =
    permsLoading || !ctx ? false : canAny(['crm', 'customers'], PermissionAction.CREATE);
  const canViewExpenses =
    permsLoading || !ctx
      ? false
      : canAny(['income_expenses', 'accounting'], PermissionAction.VIEW);
  const canViewCases =
    !permsLoading &&
    !!ctx &&
    (ctx.isOwnership || canAny(['travel_ops', 'crm', 'sales', 'customers'], PermissionAction.VIEW));
  const canViewCustomers =
    !permsLoading &&
    !!ctx &&
    (ctx.isOwnership || canAny(['crm', 'customers'], PermissionAction.VIEW));
  const [cases, setCases] = useState<LiveCaseRow[]>([]);
  const [kpis, setKpis] = useState<ReportsKpiData | null>(null);
  const [statements, setStatements] = useState<DashboardStatements | null>(null);
  const [branchOptions, setBranchOptions] = useState<
    Array<{ id: string; code: string; name: string; city: string; isArchived?: boolean }>
  >([]);
  const [customerCount, setCustomerCount] = useState<number>(0);
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [branchId, setBranchId] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const canViewReports =
    !permsLoading &&
    !!ctx &&
    (ctx.isOwnership || canAny(['reports'], PermissionAction.VIEW));
  const canViewStatements =
    !permsLoading &&
    !!ctx &&
    (ctx.isOwnership || canAny(['accounting'], PermissionAction.VIEW));

  useEffect(() => {
    if (permsLoading || !ctx) return;
    let cancelled = false;
    setLoading(true);
    const q = new URLSearchParams();
    if (branchId !== 'ALL') q.set('branchId', branchId);
    if (dateFrom) q.set('dateFrom', dateFrom);
    if (dateTo) q.set('dateTo', dateTo);
    const qs = q.toString() ? `?${q.toString()}` : '';

    Promise.all([
      canViewCases
        ? fetch(`${API_BASE}/operations/cases${qs}`, { credentials: 'include' }).then((r) =>
            r.ok ? r.json() : [],
          )
        : Promise.resolve([]),
      canViewReports
        ? fetch(`${API_BASE}/reports/kpis${qs}`, { credentials: 'include' }).then((r) =>
            r.ok ? r.json() : null,
          )
        : Promise.resolve(null),
      canViewCustomers
        ? fetch(`${API_BASE}/operations/customers${qs}`, { credentials: 'include' }).then((r) =>
            r.ok ? r.json() : [],
          )
        : Promise.resolve([]),
      canViewStatements
        ? fetch(`${API_BASE}/finance/statements${qs}`, { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([caseList, reportKpis, custList, pnl]) => {
        if (cancelled) return;
        if (Array.isArray(caseList)) setCases(caseList);
        if (reportKpis) {
          setKpis(reportKpis);
          if (Array.isArray(reportKpis.branches) && reportKpis.branches.length > 0) {
            setBranchOptions((prev) =>
              branchId === 'ALL' || prev.length === 0 ? reportKpis.branches : prev,
            );
          }
        }
        if (Array.isArray(custList)) setCustomerCount(custList.length);
        if (pnl && pnl.profitAndLoss) setStatements(pnl as DashboardStatements);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [branchId, dateFrom, dateTo, permsLoading, ctx, canViewReports, canViewStatements]);

  const pl = statements?.profitAndLoss;
  // Refunds are contra-revenue and NEVER included in operating costs.
  const totalCost = pl
    ? pl.totalCost ??
      pl.totalSupplierCost +
        (pl.glOperatingExpenses ?? 0) +
        (pl.glSalaryExpenses ?? 0) +
        pl.totalCommissions
    : (kpis?.totalSupplierCost ?? 0);
  const totalIncome = pl
    ? pl.netRevenue ??
      pl.totalSalesRevenue + pl.glOtherIncome - pl.totalRefunds
    : (kpis?.totalRevenue ?? 0);
  const profit = pl ? pl.netProfit : (kpis?.grossProfit ?? 0);
  const receivables = kpis?.outstandingReceivables ?? 0;
  const marginPct = totalIncome > 0 ? ((profit / totalIncome) * 100).toFixed(1) : '0.0';

  const financialDonut = useMemo(
    () => [
      { label: t.dash.netProfitLbl, value: Math.max(0, profit), color: '#10b981' },
      {
        label: t.dash.totalCost,
        value: Math.max(0, totalCost),
        color: '#2563eb',
      },
    ],
    [profit, totalCost, t],
  );

  const sectorDonut = useMemo(() => {
    const palette = [
      '#E2136E',
      '#10b981',
      '#f59e0b',
      '#06b6d4',
      '#2563eb',
      '#8b5cf6',
      '#ec4899',
      '#14b8a6',
      '#f97316',
      '#64748b',
    ];
    const map = new Map<string, number>();
    for (const row of kpis?.countryServiceBase ?? []) {
      const val = Number(row._sum.sellingPrice ?? 0);
      if (val <= 0) continue;
      const label = formatLabel(row.category);
      map.set(label, (map.get(label) ?? 0) + val);
    }
    const sorted = Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, 5);
    const restSum = sorted.slice(5).reduce((acc, [, v]) => acc + v, 0);
    if (restSum > 0) {
      top.push([t.dash.otherServicesLbl, restSum]);
    }
    const items = top.map(([label, value], i) => ({
      label,
      value,
      color: palette[i % palette.length],
    }));
    return items.length > 0 ? items : [{ label: t.dash.noSalesYet, value: 0, color: '#94a3b8' }];
  }, [kpis, t]);

  const orderStatusDonut = useMemo(() => {
    let completed = 0;
    let processing = 0;
    let newApp = 0;
    let cancelled = 0;
    for (const c of cases) {
      const st = (c.status || '').trim().toUpperCase().replace(/\s+/g, '_');
      const isCustodyDelivered = Boolean(c.passportCustody?.[0]?.deliveredDate);
      if (['CANCELLED', 'REJECTED', 'REFUNDED'].includes(st)) {
        cancelled++;
      } else if (
        ['APPROVED', 'COMPLETED', 'DELIVERED'].includes(st) ||
        isCustodyDelivered
      ) {
        completed++;
      } else if (['NEW_APPLICATION', 'NEW', 'DRAFT', 'PENDING'].includes(st)) {
        newApp++;
      } else {
        processing++;
      }
    }
    return [
      { label: t.dash.statusCompletedLbl, value: completed, color: '#10b981' },
      { label: t.dash.statusProcessingLbl, value: processing, color: '#2563eb' },
      { label: t.dash.statusNewLbl, value: newApp, color: '#E2136E' },
      { label: t.dash.statusCancelledLbl, value: cancelled, color: '#64748b' },
    ];
  }, [cases, t]);

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cases
      .filter((c) => {
        if (filter !== 'all' && getPaymentStatus(c) !== filter) return false;
        if (!q) return true;
        return (
          c.caseCode.toLowerCase().includes(q) ||
          (c.customer?.fullName ?? '').toLowerCase().includes(q) ||
          (c.customer?.customerCode ?? '').toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          (c.destination ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [cases, filter, search]);

  const exportCsv = () => {
    if (!kpis) return;
    const rows = [
      ['Country', 'Service Category', 'Cases', 'Revenue', 'Profit'],
      ...kpis.countryServiceBase.map((r) => [
        r.destination || 'Global',
        r.category,
        String(r._count.id),
        String(Number(r._sum.sellingPrice ?? 0)),
        String(Number(r._sum.profitAmount ?? 0)),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fly-foreign-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (permsLoading || !ctx) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-slate-50">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-[#E2136E]" />
      </div>
    );
  }

  if (!canViewExecMetrics) {
    return (
      <AppShell title="Staff Workspace">
        <EmployeeWorkspaceDashboard
          canAddClient={canAddClient}
          canViewExpenses={canViewExpenses}
        />
      </AppShell>
    );
  }

  return (
    <AppShell title="Management Dashboard">
      {/* Header & Quick Actions */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <LayoutDashboard className="h-6 w-6 text-[#E2136E]" />
            {t.dash.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/crm/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-[#E2136E]/40 hover:text-[#E2136E]"
          >
            <UserPlus className="h-3.5 w-3.5 text-[#E2136E]" />
            {t.dash.addCustomer}
          </Link>
          <Link
            href="/finance"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-[#E2136E]/40 hover:text-[#E2136E]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#E2136E]" />
            {t.dash.billingInvoices}
          </Link>
          <Link
            href="/travel-ops"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[#c8105f]"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.dash.serviceFiles}
          </Link>
        </div>
      </div>

      {/* Branch & Date Filter Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 text-xs shadow-sm">
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 lg:w-auto">
          <select
            aria-label="Filter by Branch"
            value={branchId}
            disabled={
              !ctx?.isOwnership &&
              Boolean(kpis?.enforcedBranchId) &&
              Boolean(ctx?.permissions?.some((p) => p.scope === 'BRANCH' && p.branchId))
            }
            onChange={(e) => setBranchId(e.target.value)}
            className="h-8 w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 font-semibold text-slate-700 disabled:opacity-60 sm:w-auto"
          >
            <option value="ALL">{t.dash.allBranches}</option>
            {(branchOptions.length > 0 ? branchOptions : (kpis?.branches ?? [])).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.city}){b.isArchived ? ' (Archived)' : ''}
              </option>
            ))}
          </select>
          <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:items-center">
            <label className="flex h-9 w-full min-w-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 text-[11px] font-semibold text-slate-500 sm:h-8 sm:w-auto">
              <span className="w-9 shrink-0 sm:w-auto">{t.dash.from}</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-700 outline-none sm:flex-initial"
                title="Filter From Date"
              />
            </label>
            <label className="flex h-9 w-full min-w-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 text-[11px] font-semibold text-slate-500 sm:h-8 sm:w-auto">
              <span className="w-9 shrink-0 sm:w-auto">{t.dash.to}</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-700 outline-none sm:flex-initial"
                title="Filter To Date"
              />
            </label>
          </div>
          {(branchId !== 'ALL' || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setBranchId('ALL');
                setDateFrom('');
                setDateTo('');
              }}
              className="h-8 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition hover:border-[#E2136E] hover:text-[#E2136E]"
            >
              Reset
            </button>
          )}
        </div>
        {kpis && (
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:border-[#E2136E] hover:text-[#E2136E]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        )}
      </div>

      {/* 5 Live Executive KPI Cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t.dash.totalRevenue}</span>
            <TrendingUp className="h-4 w-4 text-[#E2136E]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums text-slate-900">
            {loading ? '...' : `${totalIncome.toLocaleString()}`}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            {kpis?.totalCases ?? cases.length} {t.dash.totalServiceFilesSub}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t.dash.totalCost}</span>
            <Coins className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums text-slate-900">
            {loading ? '...' : `${totalCost.toLocaleString()}`}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            {t.dash.costSub}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t.dash.netGrossProfit}</span>
            <Wallet className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums text-emerald-600">
            {loading ? '...' : `${profit.toLocaleString()}`}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-emerald-700">
            {marginPct}% {t.dash.profitMarginSub}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t.dash.outstandingDue}</span>
            <FileSpreadsheet className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums text-slate-900">
            {loading ? '...' : `${receivables.toLocaleString()}`}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-amber-600">
            {t.dash.unpaidBalanceSub}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t.dash.registeredClients}</span>
            <Briefcase className="h-4 w-4 text-[#2563eb]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums text-slate-900">
            {loading ? '...' : customerCount.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-[#2563eb]">
            {t.dash.activeCrmProfilesSub}
          </div>
        </div>
      </div>

      {/* 3 Interactive Donut Breakdown Cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <InteractiveDonutCard
          title={t.dash.finBreakdownTitle}
          totalLabel={t.dash.totalVolLbl}
          size={185}
          strokeWidth={22}
          data={financialDonut}
        />
        <InteractiveDonutCard
          title={t.dash.salesSectorTitle}
          totalLabel={t.dash.totalSalesLbl}
          size={185}
          strokeWidth={22}
          data={sectorDonut}
        />
        <InteractiveDonutCard
          title={t.dash.orderStatusTitle}
          totalLabel={t.dash.totalOrdersLbl}
          valuePrefix=""
          size={185}
          strokeWidth={22}
          data={orderStatusDonut}
        />
      </div>

      {/* Recent Service Cases & Orders Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Plane className="h-4 w-4 text-[#E2136E]" />
            <h2 className="text-sm font-bold text-slate-900">
              {t.dash.recentFilesTitle}
            </h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600">
              {cases.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
              {(['all', 'paid', 'pending'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilter(st)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    filter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {st === 'all' ? t.dash.filterAll : st === 'paid' ? t.dash.filterPaid : t.dash.filterPending}
                </button>
              ))}
            </div>

            <div className="relative w-52">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.dash.searchCasePh}
                className="h-8 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs outline-none focus:border-[#E2136E]"
              />
            </div>

            <Link
              href="/travel-ops"
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
            >
              {t.dash.viewAll} <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">{t.dash.colCaseOrder}</th>
                <th className="px-4 py-3 font-semibold">{t.dash.colClient}</th>
                <th className="px-4 py-3 font-semibold">{t.dash.colServiceCountry}</th>
                <th className="px-4 py-3 font-semibold">{t.dash.colStage}</th>
                <th className="px-4 py-3 font-semibold">{t.dash.colPayment}</th>
                <th className="px-4 py-3 text-right font-semibold">{t.dash.colAmount}</th>
                <th className="px-4 py-3 text-right font-semibold">{t.dash.colDate}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    {loading ? t.dash.loadingRecent : t.dash.noRecentFound}
                  </td>
                </tr>
              ) : (
                filteredCases.map((c) => {
                  const paySt = getPaymentStatus(c);
                  const selling = Number(c.sellingPrice) || 0;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold tracking-tight tabular-nums text-[#E2136E]">
                        {c.caseCode}
                      </td>
                      <td className="px-4 py-3">
                        {c.customer?.id ? (
                          <Link
                            href={`/crm/${c.customer.id}`}
                            prefetch={false}
                            className="font-semibold text-slate-900 hover:text-[#E2136E]"
                          >
                            {c.customer.fullName || 'Client'}
                          </Link>
                        ) : (
                          <span className="font-semibold text-slate-900">
                            {c.customer?.fullName || 'Walk-in Client'}
                          </span>
                        )}
                        <div className="text-[10.5px] tabular-nums text-slate-400">
                          {c.customer?.customerCode}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {formatLabel(c.category)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {c.destination || 'Global'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-pink-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#E2136E]">
                          {formatLabel(c.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {paySt === 'paid' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> {t.dash.filterPaid}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                            <Clock className="h-3 w-3" /> {t.dash.filterPending}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                        {selling.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-500">
                        {new Date(c.createdAt).toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Company-Wide Live Employee Duty & Performance Leaderboard */}
      {canViewReports && <TeamPerformanceBoard />}
    </AppShell>
  );
}
