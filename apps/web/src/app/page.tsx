'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { PermissionAction } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { EmployeeWorkspaceDashboard } from '@/components/EmployeeWorkspaceDashboard';
import { TeamPerformanceBoard } from '@/components/TeamPerformanceBoard';
import { useI18n } from '@/lib/i18n';
import { usePermissions } from '@/lib/permissions';
import {
  ContourLineChart,
  type ContourDataPoint,
} from '@/components/ui/contour-line-chart';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';
import {
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  Clock,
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
  branches?: Array<{ id: string; code: string; name: string; city: string }>;
  countryServiceBase: Array<{
    destination: string | null;
    category: string;
    _count: { id: number };
    _sum: { sellingPrice: string | null; profitAmount: string | null };
  }>;
}

type FilterStatus = 'all' | 'paid' | 'pending';

function getPaymentStatus(c: LiveCaseRow): 'paid' | 'pending' {
  const selling = Number(c.sellingPrice) || 0;
  const adv = Number(c.advancePayment) || 0;
  if (
    ['COMPLETED', 'DELIVERED', 'APPROVED'].includes(c.status) ||
    (selling > 0 && adv >= selling)
  ) {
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
  const { t } = useI18n();
  const { ctx, loading: permsLoading, canAny } = usePermissions();
  const canViewExecMetrics =
    permsLoading || !ctx
      ? true
      : ctx.isOwnership || canAny(['reports', 'finance', 'accounting'], PermissionAction.VIEW);
  const canAddClient =
    permsLoading || !ctx ? true : canAny(['crm', 'customers'], PermissionAction.CREATE);
  const canViewExpenses =
    permsLoading || !ctx
      ? true
      : canAny(['income_expenses', 'accounting', 'finance'], PermissionAction.VIEW);
  const [cases, setCases] = useState<LiveCaseRow[]>([]);
  const [kpis, setKpis] = useState<ReportsKpiData | null>(null);
  const [branchOptions, setBranchOptions] = useState<
    Array<{ id: string; code: string; name: string; city: string }>
  >([]);
  const [customerCount, setCustomerCount] = useState<number>(0);
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [branchId, setBranchId] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [viewPersona, setViewPersona] = useState<'AUTO' | 'OWNER' | 'ACCOUNTANT' | 'EMPLOYEE'>('AUTO');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const canViewReports =
    !permsLoading &&
    !!ctx &&
    (ctx.isOwnership || canAny(['reports'], PermissionAction.VIEW));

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
      fetch(`${API_BASE}/operations/cases${qs}`, { credentials: 'include' }).then((r) =>
        r.ok ? r.json() : [],
      ),
      canViewReports
        ? fetch(`${API_BASE}/reports/kpis${qs}`, { credentials: 'include' }).then((r) =>
            r.ok ? r.json() : null,
          )
        : Promise.resolve(null),
      fetch(`${API_BASE}/operations/customers`, { credentials: 'include' }).then((r) =>
        r.ok ? r.json() : [],
      ),
    ])
      .then(([caseList, reportKpis, custList]) => {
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
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [branchId, dateFrom, dateTo, permsLoading, ctx, canViewReports]);

  const revenue = kpis?.totalRevenue ?? 0;
  const profit = kpis?.grossProfit ?? 0;
  const receivables = kpis?.outstandingReceivables ?? 0;
  const marginPct = revenue > 0 ? ((profit / revenue) * 100).toFixed(1) : '0.0';

  const contourPoints = useMemo<ContourDataPoint[]>(() => {
    const rows = kpis?.countryServiceBase ?? [];
    const counts = new Map<string, number>();
    for (const r of rows) {
      const k = r.destination || formatLabel(r.category);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return rows.map((r, i) => {
      const baseDest = r.destination || formatLabel(r.category);
      const catLabel = formatLabel(r.category);
      const uniqueLabel =
        (counts.get(baseDest) ?? 0) > 1
          ? `${baseDest.slice(0, 7)}·${catLabel.split(' ')[0]}`
          : baseDest;
      return {
        id: `dash-c-${i}`,
        label: uniqueLabel,
        subtitle: `${baseDest} • ${catLabel}`,
        top: Math.max(0, Number(r._sum.sellingPrice ?? 0)),
        base: Math.max(0, Number(r._sum.profitAmount ?? 0)),
        count: r._count.id,
      };
    });
  }, [kpis]);

  const financialDonut = useMemo(
    () => [
      { label: 'Gross Profit', value: Math.max(0, profit), color: '#10b981' },
      {
        label: 'Supplier Cost',
        value: Math.max(0, kpis?.totalSupplierCost ?? 0),
        color: '#2563eb',
      },
      {
        label: 'Payroll & Commission',
        value: Math.max(0, (kpis?.payrollCost ?? 0) + (kpis?.commissionCost ?? 0)),
        color: '#E2136E',
      },
      { label: 'Receivables Due', value: Math.max(0, receivables), color: '#f59e0b' },
    ],
    [kpis, profit, receivables],
  );

  const sectorDonut = useMemo(() => {
    const palette = ['#E2136E', '#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4'];
    const map = new Map<string, number>();
    for (const row of kpis?.countryServiceBase ?? []) {
      const label = formatLabel(row.category);
      map.set(label, (map.get(label) ?? 0) + Number(row._sum.sellingPrice ?? 0));
    }
    const items = Array.from(map.entries())
      .map(([label, value], i) => ({
        label,
        value,
        color: palette[i % palette.length],
      }))
      .sort((a, b) => b.value - a.value);
    return items.length > 0 ? items : [{ label: 'No Sales Yet', value: 0, color: '#94a3b8' }];
  }, [kpis]);

  const orderStatusDonut = useMemo(() => {
    let paid = 0;
    let pending = 0;
    let cancelled = 0;
    for (const c of cases) {
      if (['CANCELLED', 'REJECTED'].includes(c.status)) cancelled++;
      else if (getPaymentStatus(c) === 'paid') paid++;
      else pending++;
    }
    return [
      { label: 'Paid / Completed', value: paid, color: '#10b981' },
      { label: 'Pending / Active', value: pending, color: '#E2136E' },
      { label: 'Cancelled / Rejected', value: cancelled, color: '#64748b' },
    ];
  }, [cases]);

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

  if (!permsLoading && ctx && !canViewExecMetrics) {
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

      {/* Role Persona + Branch & Date Filter Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 text-xs shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['AUTO', 'OWNER', 'ACCOUNTANT', 'EMPLOYEE'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setViewPersona(p)}
              className={`rounded-xl px-3 py-1.5 font-semibold transition ${
                viewPersona === p
                  ? 'bg-[#E2136E] text-white'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {p === 'AUTO'
                ? t.dash.execView
                : p === 'OWNER'
                  ? t.dash.ownerOverview
                  : p === 'ACCOUNTANT'
                    ? t.dash.accCashDue
                    : t.dash.myCommFiles}
            </button>
          ))}
        </div>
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
                {b.name} ({b.city})
              </option>
            ))}
          </select>
          <label className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 text-[11px] font-semibold text-slate-500 sm:flex-initial">
            <span className="shrink-0">{t.dash.from}</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-700 outline-none sm:flex-initial"
              title="Filter From Date"
            />
          </label>
          <label className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 text-[11px] font-semibold text-slate-500 sm:flex-initial">
            <span className="shrink-0">{t.dash.to}</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-700 outline-none sm:flex-initial"
              title="Filter To Date"
            />
          </label>
        </div>
      </div>

      {viewPersona === 'ACCOUNTANT' && kpis && (
        <div className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs sm:grid-cols-3">
          <div>
            <div className="font-semibold text-emerald-700">Confirmed Collections</div>
            <div className="mt-0.5 text-xl font-extrabold tabular-nums text-emerald-900">
              ৳{(kpis.confirmedCollections ?? 0).toLocaleString()}
            </div>
          </div>
          <div>
            <div className="font-semibold text-rose-700">Total Outstanding Due</div>
            <div className="mt-0.5 text-xl font-extrabold tabular-nums text-rose-800">
              ৳{receivables.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="font-semibold text-slate-600">Payroll &amp; Commission Liabilities</div>
            <div className="mt-0.5 text-xl font-extrabold tabular-nums text-slate-900">
              ৳{((kpis.payrollCost ?? 0) + (kpis.commissionCost ?? 0)).toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {viewPersona === 'EMPLOYEE' && kpis && (
        <div className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-pink-200 bg-pink-50/50 p-4 text-xs sm:grid-cols-3">
          <div>
            <div className="font-semibold text-[#E2136E]">Personal Earned Commission</div>
            <div className="mt-0.5 text-xl font-extrabold tabular-nums text-slate-900">
              ৳{(kpis.personalCommission ?? 0).toLocaleString()}
            </div>
          </div>
          <div>
            <div className="font-semibold text-slate-600">Active Assigned Files</div>
            <div className="mt-0.5 text-xl font-extrabold tabular-nums text-slate-900">
              {cases.length} Files
            </div>
          </div>
          <div className="flex items-center justify-end">
            <Link
              href="/portals"
              className="rounded-xl bg-[#E2136E] px-4 py-2 font-semibold text-white"
            >
              Open My Portal &amp; Attendance →
            </Link>
          </div>
        </div>
      )}

      {/* 4 Live Executive KPI Cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t.dash.totalRevenue}</span>
            <TrendingUp className="h-4 w-4 text-[#E2136E]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums text-slate-900">
            {loading ? '...' : `৳${revenue.toLocaleString()}`}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            {kpis?.totalCases ?? cases.length} {t.dash.totalServiceFilesSub}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t.dash.netGrossProfit}</span>
            <Wallet className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums text-emerald-600">
            {loading ? '...' : `৳${profit.toLocaleString()}`}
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
            {loading ? '...' : `৳${receivables.toLocaleString()}`}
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

      {/* Live Multi-Strata Contour Graph */}
      {contourPoints.length > 0 && (
        <div className="mb-6">
          <ContourLineChart
            title={t.dash.contourTitle}
            subtitle={t.dash.contourSub}
            topLabel={t.dash.sellingRevenueLbl}
            baseLabel={t.dash.netProfitLbl}
            spreadLabel={t.dash.supplierCostLbl}
            data={contourPoints}
          />
        </div>
      )}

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
                            <CheckCircle2 className="h-3 w-3" /> Paid
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                            <Clock className="h-3 w-3" /> Pending
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                        ৳{selling.toLocaleString()}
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
